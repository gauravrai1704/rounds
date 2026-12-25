{
const { SUBJECTS, parseTopic, splitTopics, schedule, buildQueue, dayNum, dateToDay, plain } = Core;
const $ = (s, r = document) => r.querySelector(s), main = $('#main');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- saved data (this browser only) ---------- */
const KEY = 'rounds:v1';
const blank = () => ({ cards: {}, topics: {}, log: {}, exam: '', newPerDay: 20, size: 20 });
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function clean(d) { // used for both localStorage and imported backups
  const o = blank(); if (!isObj(d)) return o;
  if (isObj(d.cards)) for (const [k, s] of Object.entries(d.cards)) if (isObj(s) && ['d', 'i', 'e', 'n', 'l'].every(x => Number.isFinite(s[x]))) o.cards[k] = { d: s.d, i: s.i, e: s.e, n: s.n, l: s.l };
  if (isObj(d.topics)) for (const [k, s] of Object.entries(d.topics)) if (typeof s === 'string') o.topics[k] = s;
  if (isObj(d.log)) for (const [k, s] of Object.entries(d.log)) if (/^\d+$/.test(k) && isObj(s)) o.log[k] = { n: +s.n || 0, r: +s.r || 0 };
  if (dateToDay(d.exam)) o.exam = d.exam;
  if ([5, 10, 20, 40, 80].includes(+d.newPerDay)) o.newPerDay = +d.newPerDay;
  if ([10, 20, 50, 9999].includes(+d.size)) o.size = +d.size;
  return o;
}
let db = blank(); try { db = clean(JSON.parse(localStorage.getItem(KEY))); } catch { }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { toast('Could not save: browser storage is full or blocked. Export a backup from Settings.'); return false; } };
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { db = clean(JSON.parse(e.newValue)); rebuild(); } catch { } } });

let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3500); }

/* ---------- topics ---------- */
let builtin = [], topics = [], byId = new Map(), cards = [], cardById = new Map();
function rebuild() {
  topics = builtin.map(t => db.topics[t.id] ? { ...parseTopic(db.topics[t.id], { id: t.id, subject: t.subject }), mine: true, edited: true } : t);
  for (const id in db.topics) if (!builtin.some(t => t.id === id)) topics.push({ ...parseTopic(db.topics[id], { id }), mine: true });
  byId = new Map(topics.map(t => [t.id, t])); cards = topics.flatMap(t => t.cards); cardById = new Map(cards.map(c => [c.id, c]));
}
const subjectsNow = () => [...SUBJECTS, ...new Set(topics.map(t => t.subject).filter(s => !SUBJECTS.includes(s)))];
const learned = list => list.filter(c => db.cards[c.id]?.i > 0).length;
const today = () => dayNum(), logToday = () => db.log[today()] || { n: 0, r: 0 };
const newLeft = () => Math.max(0, db.newPerDay - logToday().n);
const mark = (s, cls = '') => esc(s).replace(/==(.+?)==/g, (_, x) => `<mark${cls}>${x}</mark>`);

/* ---------- review ---------- */
let session = null, subjectPick = '';
function start(opts = {}) {
  let queue, due = 0, fresh = 0;
  if (opts.topic) queue = [...opts.topic.cards].sort((a, b) => (db.cards[a.id]?.d ?? 1e9) - (db.cards[b.id]?.d ?? 1e9));
  else ({ queue, due, fresh } = buildQueue(cards, db.cards, { today: today(), limit: db.size, newLeft: opts.more ? 10 : newLeft(), subject: subjectPick }));
  session = { queue: queue.map(c => c.id), done: 0, shown: false, undo: null, topic: opts.topic?.id || '', due, fresh, day: today() };
}
const total = s => s.done + s.queue.length;
const ivl = d => d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 30 ? `${d} days` : `${Math.round(d / 30)} mo`;

function reviewView(topic) {
  if (!session || session.topic !== (topic?.id || '') || session.day !== today()) start({ topic });
  session.queue = session.queue.filter(id => cardById.has(id));
  const s = session, ex = dateToDay(db.exam), left = ex ? ex - today() : null, L = logToday();
  document.title = 'Review · Rounds';
  main.innerHTML = `<section class="hero band">${CELLS}
    <div class="wrap">
      <div class="top"><h1>${topic ? esc(topic.title) : 'Today’s round'}</h1>
      <p>${topic ? `<a href="#/t/${encodeURIComponent(topic.id)}">Back to notes</a>` : left === null ? '<a href="#/settings">Set your exam date</a>' : left > 0 ? `<b>${plural(left, 'day')}</b> to the exam` : left === 0 ? '<b>Exam today. All the best!</b>' : '<a href="#/settings">Update your exam date</a>'}</p></div>
      ${topic ? '' : `<div class="opts"><label>Subject <select id="pick"><option value="">All, mixed</option>${subjectsNow().filter(x => topics.some(t => t.subject === x)).map(x => `<option${x === subjectPick ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      <label>Cards <select id="size">${[[10, '10, quick'], [20, '20'], [50, '50'], [9999, 'All due']].map(([v, l]) => `<option value="${v}"${v === db.size ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>`}
      <div id="card"></div>
    </div></section>
    ${topic ? '' : `<section class="band"><div class="wrap"><h2>Your 19 subjects</h2><p class="sub">${learned(cards)} of ${cards.length} cards learned. ${plural(L.r, 'review')} done today.</p>
    <div class="subs">${subjectsNow().map(x => { const c = cards.filter(k => k.subject === x), n = learned(c), pc = c.length ? Math.round(n / c.length * 100) : 0; return `<a href="#/topics/${encodeURIComponent(x)}"><span>${esc(x)}</span><i><b style="width:${pc}%"></b></i><small>${n} / ${c.length}</small></a>`; }).join('')}</div></div></section>`}`;
  $('#pick')?.addEventListener('change', e => { subjectPick = e.target.value; session = null; reviewView(); });
  $('#size')?.addEventListener('change', e => { db.size = +e.target.value; persist(); session = null; reviewView(); });
  drawCard();
}
function drawCard(focus) {
  const box = $('#card'), s = session; if (!box) return;
  if (!s.queue.length) {
    const canMore = !s.topic && cards.some(c => !db.cards[c.id] && (!subjectPick || c.subject === subjectPick));
    box.innerHTML = `<div class="flash done"><h2>${s.done ? 'Round complete' : 'Nothing due right now'}</h2><p>${s.done ? `${plural(s.done, 'answer')} in this round.` : 'Your earlier cards are resting until they are due.'}</p>
      <div class="row">${s.topic ? '<button class="pri" id="again">Go through them again</button>' : `<button class="pri" id="next">Check for more due</button>${canMore ? '<button id="more">Learn 10 new cards</button>' : ''}`}</div></div>`;
    $('#again')?.addEventListener('click', () => { start({ topic: byId.get(s.topic) }); drawCard(true); });
    $('#next')?.addEventListener('click', () => { start(); if (!session.queue.length) toast('All caught up for today'); drawCard(true); });
    $('#more')?.addEventListener('click', () => { start({ more: true }); drawCard(true); });
    return;
  }
  const c = cardById.get(s.queue[0]), t = byId.get(c.topic), st = db.cards[c.id], ex = dateToDay(db.exam);
  const front = c.kind === 'cloze' ? mark(c.text, s.shown ? '' : ' class="hide" aria-label="hidden answer"').replace(/(<mark class="hide"[^>]*>).*?<\/mark>/g, '$1?</mark>') : esc(c.front);
  box.innerHTML = `<div class="flash"><div class="meta"><span>${esc(t.subject)} · <a href="#/t/${encodeURIComponent(t.id)}">${esc(t.title)}</a></span><span>${s.done + 1} of ${total(s)}${st ? '' : ' · new'}</span></div>
    <p class="secname">${esc(c.section)}</p><p class="q" id="q" tabindex="-1">${front}</p>
    ${c.kind === 'qa' && s.shown ? `<p class="a">${esc(c.back)}</p>` : ''}
    <div class="grades">${s.shown ? ['Again', 'Hard', 'Good', 'Easy'].map((g, i) => `<button data-g="${i}" class="g${i}"><b>${g}</b><small>${ivl(schedule(st, i, today(), ex).i)}</small></button>`).join('') : '<button class="pri" id="show">Show answer</button>'}</div>
    </div><p class="keys">${s.undo ? '<button class="link" id="undo">Undo last answer</button>' : ''}<span class="kbd">Space shows the answer, 1 to 4 grades it</span></p>`;
  $('#show')?.addEventListener('click', reveal);
  box.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => grade(+b.dataset.g)));
  $('#undo')?.addEventListener('click', undo);
  if (focus) $('#q').focus({ preventScroll: true });
}
function reveal() { session.shown = true; drawCard(true); }
function grade(g) {
  const s = session, id = s.queue[0], prev = db.cards[id], d = today(), L = db.log[d] || { n: 0, r: 0 };
  s.undo = { id, prev, queue: [...s.queue], done: s.done, log: db.log[d] ? { ...db.log[d] } : null, day: d };
  db.cards[id] = schedule(prev, g, d, dateToDay(db.exam)); db.log[d] = { n: L.n + (prev ? 0 : 1), r: L.r + 1 }; persist();
  s.queue.shift(); if (g === 0) s.queue.splice(Math.min(4, s.queue.length), 0, id);
  s.done++; s.shown = false; drawCard(true);
}
function undo() {
  const u = session.undo; if (!u) return;
  if (u.prev) db.cards[u.id] = u.prev; else delete db.cards[u.id];
  if (u.log) db.log[u.day] = u.log; else delete db.log[u.day];
  persist(); Object.assign(session, { queue: u.queue, done: u.done, shown: true, undo: null }); drawCard(true);
}
addEventListener('keydown', e => {
  if (!$('#card') || !session?.queue.length || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /INPUT|SELECT|TEXTAREA|BUTTON|^A$/.test(e.target.tagName) && !/^[1-4]$/.test(e.key) || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === ' ' && !session.shown) { e.preventDefault(); reveal(); }
  else if (/^[1-4]$/.test(e.key) && session.shown) grade(e.key - 1);
});

/* ---------- topics list ---------- */
let query = '';
function topicsView(subject) {
  document.title = 'Topics · Rounds';
  main.innerHTML = `<section class="band"><div class="wrap"><h1>${subject ? esc(subject) : 'Topics'}</h1>${subject ? '<p><a href="#/topics">All subjects</a></p>' : ''}
    <label class="find">Search every note <input id="find" type="search" placeholder="e.g. magnesium, Froment, cherry red" value="${esc(query)}" autocomplete="off"></label><div id="list"></div></div></section>`;
  const draw = () => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), pool = topics.filter(t => !subject || t.subject === subject);
    const hits = !words.length ? pool.map(t => ({ t })) : pool.flatMap(t => {
      const lines = [...t.sections.flatMap(s => s.points.map(plain)), ...t.qa.map(x => `${x.q} ${x.a}`)], has = s => words.every(w => s.toLowerCase().includes(w));
      const found = lines.filter(has).slice(0, 4); return has(t.title) || has(t.subject) || found.length ? [{ t, found }] : has(t.src) ? [{ t }] : [];
    });
    const bySub = subjectsNow().map(s => [s, hits.filter(h => h.t.subject === s)]).filter(x => x[1].length);
    $('#list').innerHTML = bySub.map(([s, hs]) => `<section class="grp">${subject ? '' : `<h2>${esc(s)}</h2>`}<ul>${hs.map(({ t, found }) => `<li><a href="#/t/${encodeURIComponent(t.id)}">${esc(t.title)}</a><small>${plural(t.cards.length, 'card')}${t.flows.length ? ', flowchart' : ''}, ${learned(t.cards)} learned${t.edited ? ', edited by you' : t.mine ? ', yours' : ''}</small>${found?.length ? `<div class="found">${found.map(f => `<p>${esc(f)}</p>`).join('')}</div>` : ''}</li>`).join('')}</ul></section>`).join('')
      || `<p class="empty">${words.length ? 'No notes mention that yet.' : 'No topics here yet.'} <a href="#/create">Create a topic</a></p>`;
  };
  $('#find').addEventListener('input', e => { query = e.target.value; draw(); }); draw();
}

/* ---------- one topic ---------- */
const wideNow = () => main.clientWidth >= 1000;
function mountMap(host, t, open) {
  const draw = f => { host.replaceChildren(Draw.mind(t, { wide: wideNow(), open, onToggle: i => { open.has(i) ? open.delete(i) : open.add(i); draw(i); } })); if (f !== undefined) $(`[data-i="${f}"]`, host)?.focus({ preventScroll: true }); };
  draw(); return draw;
}
function notesHtml(t) {
  return t.sections.map(s => `<section class="note"><h3>${esc(s.title)}</h3><ul>${s.points.map(p => `<li>${mark(p)}</li>`).join('')}</ul></section>`).join('')
    + (t.qa.length ? `<section class="note"><h3>Questions</h3><ul>${t.qa.map(x => `<li>${esc(x.q)} <mark>${esc(x.a)}</mark></li>`).join('')}</ul></section>` : '');
}
let redrawMap = null;
function topicView(id) {
  const t = byId.get(id); if (!t) { main.innerHTML = '<section class="band"><h1>Topic not found</h1><p><a href="#/topics">See all topics</a></p></section>'; return; }
  document.title = t.title + ' · Rounds';
  main.innerHTML = `<section class="band"><div class="wrap"><p class="crumb"><a href="#/topics/${encodeURIComponent(t.subject)}">${esc(t.subject)}</a></p><h1>${esc(t.title)}</h1>
    <div class="row noprint">${t.cards.length ? `<a class="btn pri" href="#/r/${encodeURIComponent(t.id)}">Study ${plural(t.cards.length, 'card')}</a>` : ''}<button id="hide" aria-pressed="false">Hide key words</button><button id="print">Print or save PDF</button><a class="btn" href="#/edit/${encodeURIComponent(t.id)}">Edit</a></div>
    ${t.check ? `<p class="check"><b>Can change:</b> ${esc(t.check)}</p>` : ''}<div class="notes" id="notes">${notesHtml(t)}</div></div></section>
    ${t.flows.map((f, i) => `<section class="band dia"><div class="wrap"><div class="head"><h2>${esc(f.title)}</h2><div class="row noprint"><button data-test="${i}" aria-pressed="false">Test me</button><button data-png="${i}">Save image</button></div></div><p class="hint noprint" id="hint${i}" aria-live="polite"></p><div class="scroll" id="flow${i}" tabindex="0" role="region" aria-label="Flowchart, scrolls sideways"></div></div></section>`).join('')}
    ${t.sections.length ? `<section class="band"><div class="wrap"><div class="head"><h2>Mind map</h2><div class="row noprint"><button id="all">Open all</button><button id="mapPng">Save image</button></div></div><p class="hint noprint">Recall a branch first, then tap it to check.</p><div class="scroll" id="map" tabindex="0" role="region" aria-label="Mind map, scrolls sideways"></div></div></section>` : ''}`;
  const notes = $('#notes');
  $('#hide').addEventListener('click', e => { const on = notes.classList.toggle('hiding'); e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Show key words' : 'Hide key words'; notes.querySelectorAll('mark').forEach(m => { m.classList.remove('seen'); if (on) { m.tabIndex = 0; m.setAttribute('role', 'button'); m.setAttribute('aria-label', 'Hidden, reveal'); } else for (const a of ['tabindex', 'role', 'aria-label']) m.removeAttribute(a); }); });
  const see = m => { m.classList.add('seen'); m.removeAttribute('aria-label'); };
  notes.addEventListener('click', e => { const m = e.target.closest('mark'); if (m && notes.classList.contains('hiding')) see(m); });
  notes.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('mark')) { e.preventDefault(); see(e.target); } });
  t.flows.forEach((f, i) => {
    const host = $('#flow' + i), hint = $('#hint' + i), btn = $(`[data-test="${i}"]`);
    const centre = () => { host.scrollLeft = (host.scrollWidth - host.clientWidth) / 2; };
    const draw = test => { host.replaceChildren(Draw.flow(f, test ? { onReveal: n => hint.textContent = n ? `${n} still hidden` : 'All revealed' } : {})); hint.textContent = test ? 'Say the next step, then tap a box to check.' : ''; };
    draw(false); centre(); if (host.scrollWidth > host.clientWidth + 4) hint.textContent = 'Swipe sideways to see every branch.';
    btn.addEventListener('click', () => { const on = btn.getAttribute('aria-pressed') !== 'true'; btn.setAttribute('aria-pressed', on); btn.textContent = on ? 'Show all' : 'Test me'; draw(on); });
    $(`[data-png="${i}"]`).addEventListener('click', () => Draw.png(Draw.flow(f), t.id + '-flowchart').catch(() => toast('This browser could not make the image. Try Print instead.')));
  });
  if ($('#map')) {
    const open = new Set(wideNow() ? t.sections.map((_, i) => i) : [0]), draw = mountMap($('#map'), t, open); redrawMap = draw;
    const lab = () => $('#all').textContent = open.size === t.sections.length ? 'Close all' : 'Open all'; lab();
    $('#map').addEventListener('click', lab); $('#map').addEventListener('keyup', lab);
    $('#all').addEventListener('click', () => { if (open.size === t.sections.length) open.clear(); else t.sections.forEach((_, i) => open.add(i)); draw(); lab(); });
    $('#mapPng').addEventListener('click', () => Draw.png(Draw.mind(t, { wide: true, open: new Set(t.sections.map((_, i) => i)), onToggle() { } }), t.id + '-mindmap').catch(() => toast('This browser could not make the image. Try Print instead.')));
  }
  $('#print').addEventListener('click', () => print());
}

/* ---------- create and edit ---------- */
const PROMPT = (what, subject) => `You are helping an Indian MBBS graduate revise for NEET PG. Make high-yield revision notes on: ${what}

If I have attached or pasted notes, use only facts from them and do not add your own. If something is unclear or looks wrong, leave it out and list it after the notes.

Reply with one code block in exactly this format and nothing else inside it:

# Topic title
subject: ${subject || '(one of: ' + SUBJECTS.join(', ') + ')'}
## Section heading
- Clue or question: ==the answer to remember==
- Another short point with the ==key words== marked
## Another section
- Clue: ==answer==
flow: Title of the flowchart
First step
Decision question?
  Yes -> What to do
    Next step on this branch
  No -> What to do instead
Step after both branches join

Rules:
- 3 to 5 sections, 4 to 8 points each, one fact per point, under 20 words.
- Put == around only the part I should recall. Every point needs one, and the rest of the line must work as the question.
- Include one flowchart for the diagnosis, management or classification. Indent each branch with 2 spaces. At most 4 branches at a decision, under 12 words per step.
- Use Indian national guidelines where they exist. Add a last line "check: ..." naming anything that changes between guideline editions.`;
const SAMPLE = `# Acute appendicitis
subject: Surgery
## Signs
- Commonest position of the appendix: ==retrocaecal==
- Rovsing sign: pressing the left iliac fossa causes ==pain in the right iliac fossa==
- Psoas sign suggests a ==retrocaecal== appendix
flow: Right iliac fossa pain
Alvarado score
  1 to 4 -> Discharge with advice
  5 to 6 -> Observe or image
  7 to 10 -> Appendicectomy`;
const DRAFT = 'rounds:draft';
function editView(id) {
  const t = id && byId.get(id); if (id && !t) return topicView(id);
  document.title = (t ? 'Edit' : 'Create') + ' · Rounds';
  let draft = ''; try { draft = t ? '' : localStorage.getItem(DRAFT) || ''; } catch { }
  main.innerHTML = `<section class="band"><div class="wrap"><h1>${t ? 'Edit ' + esc(t.title) : 'Turn anything into a topic'}</h1>
    ${t ? '' : `<div class="ai"><h2>Let an AI app write it</h2><p>Name a topic, or attach photos or a PDF of your notes in the AI app. Copy this prompt, send it there, then paste the reply in the box below.</p>
    <div class="row grow"><label>Topic <input id="what" placeholder="e.g. Hypothyroidism, or: my attached notes"></label><label>Subject <select id="sub"><option value="">Let it choose</option>${SUBJECTS.map(s => `<option>${s}</option>`).join('')}</select></label><button class="pri" id="copy">Copy prompt</button></div>
    <p class="apps">Then open <a href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a>, <a href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini</a> or <a href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a>. AI makes mistakes in medicine, so read the result once before you memorise it.</p><textarea id="fallback" readonly hidden rows="6" aria-label="Prompt to copy"></textarea></div>`}
    <div class="two"><div><label for="src"><b>${t ? 'Notes' : 'Paste the reply, or your own notes'}</b></label><textarea id="src" rows="18" spellcheck="false" placeholder="${esc(SAMPLE)}">${esc(t ? t.src : draft)}</textarea>
      <details><summary>How the format works</summary><ul><li><code># Title</code> and <code>## Section</code> name things.</li><li>Text inside <code>==double equals==</code> is hidden on the flashcard.</li><li>A line like <code>Term: meaning</code> also becomes a card.</li><li><code>flow: Title</code> starts a flowchart. Each line is a step. An indented <code>Yes -&gt; step</code> is a branch.</li></ul></details>
      <div class="row"><button class="pri" id="save">${t ? 'Save changes' : 'Save topic'}</button>${t ? '' : '<button id="sample">Try an example</button>'}${t?.mine ? `<button class="danger" id="del">${t.edited ? 'Restore original' : 'Delete topic'}</button>` : ''}</div></div>
      <div id="prev" aria-label="Preview"></div></div></div></section>`;
  const src = $('#src');
  const preview = () => {
    if (!t) try { localStorage.setItem(DRAFT, src.value); } catch { }
    if (!src.value.trim()) { $('#prev').innerHTML = '<p class="empty">Your notes, cards and diagrams will show here as you type.</p>'; return; }
    const p = parseTopic(src.value, t ? { id: t.id, subject: t.subject } : {});
    $('#prev').innerHTML = `<p class="crumb">${esc(p.subject)}</p><h2>${esc(p.title)}</h2><p class="sub">${plural(p.cards.length, 'card')}, ${plural(p.flows.length, 'flowchart')}, ${plural(p.sections.length, 'section')}</p>${p.cards.length ? '' : '<p class="check">No flashcards yet. Put == around the words to remember, or write lines as Term: meaning.</p>'}${notesHtml(p)}<div class="scroll" id="pf"></div>`;
    p.flows.forEach(f => $('#pf').append(Draw.flow(f)));
  };
  let tm; src.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => src.isConnected && preview(), 250); }); preview();
  $('#sample')?.addEventListener('click', () => { if (src.value.trim() && !confirm('Replace what is in the box with the example?')) return; src.value = SAMPLE; preview(); });
  $('#copy')?.addEventListener('click', async () => { const p = PROMPT($('#what').value.trim() || 'the notes I have attached', $('#sub').value), f = $('#fallback'); try { await navigator.clipboard.writeText(p); f.hidden = true; toast('Prompt copied. Paste it in your AI app.'); } catch { f.value = p; f.hidden = false; f.select(); toast('Copy the selected prompt'); } });
  $('#save').addEventListener('click', () => {
    if (!src.value.trim()) { toast('Paste or type some notes first'); src.focus(); return; }
    const p = parseTopic(src.value, t ? { id: t.id, subject: t.subject } : {}); let nid = p.id;
    if (!p.sections.length && !p.qa.length && !p.flows.length) { toast('Add at least one point under the title'); return; }
    if (!t) for (let n = 2; byId.has(nid); n++) nid = `${p.id}-${n}`;
    const old = db.topics[nid]; db.topics[nid] = src.value; if (!persist()) { if (old === undefined) delete db.topics[nid]; else db.topics[nid] = old; return; }
    if (!t) try { localStorage.removeItem(DRAFT); } catch { }
    session = null; rebuild(); toast('Saved'); location.hash = '#/t/' + encodeURIComponent(nid);
  });
  $('#del')?.addEventListener('click', () => { if (!confirm(t.edited ? 'Discard your changes and restore the original notes?' : `Delete "${t.title}"? This cannot be undone.`)) return; delete db.topics[t.id]; persist(); session = null; rebuild(); toast(t.edited ? 'Original restored' : 'Deleted'); location.hash = t.edited ? '#/t/' + encodeURIComponent(t.id) : '#/topics'; });
}

/* ---------- settings ---------- */
function settingsView() {
  document.title = 'Settings · Rounds';
  const mine = Object.keys(db.topics).length;
  main.innerHTML = `<section class="band"><div class="wrap set"><h1>Settings</h1>
    <label>Exam date <input type="date" id="exam" value="${esc(db.exam)}"></label><p class="sub">Card gaps shrink as the exam nears, so everything comes round again before it. Check the official date at <a href="https://natboard.edu.in/" target="_blank" rel="noopener">natboard.edu.in</a>.</p>
    <label>New cards a day <select id="npd">${[5, 10, 20, 40, 80].map(n => `<option${n === db.newPerDay ? ' selected' : ''}>${n}</option>`).join('')}</select></label><p class="sub">At this pace the ${cards.filter(c => !db.cards[c.id]).length} unseen cards take about ${plural(Math.ceil(cards.filter(c => !db.cards[c.id]).length / db.newPerDay), 'day')}. Drop it on heavy duty weeks.</p>
    <h2>Backup and moving to another device</h2><p>Progress and your own topics (${mine}) are saved only in this browser. Export a file now and then, and import it on your other phone or laptop.</p>
    <div class="row"><button class="pri" id="exp">Export backup</button><label class="btn">Import backup<input type="file" id="imp" accept=".json,application/json"></label></div>
    <h2>Use it like an app</h2><p>In your phone browser’s menu choose “Add to Home screen”. After the first visit it also works without internet.</p>
    <h2>Start over</h2><p>Clears card progress. Your topics stay.</p><button class="danger" id="reset">Reset progress</button></div></section>`;
  $('#exam').addEventListener('change', e => { db.exam = e.target.value; persist(); session = null; toast(db.exam ? 'Exam date saved' : 'Exam date cleared'); });
  $('#npd').addEventListener('change', e => { db.newPerDay = +e.target.value; persist(); session = null; settingsView(); $('#npd').focus(); });
  $('#exp').addEventListener('click', () => { const d = new Date(); Draw.save(new Blob([JSON.stringify({ app: 'rounds', ...db })], { type: 'application/json' }), `rounds-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`); });
  $('#imp').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.app !== 'rounds') throw 0; if (confirm('Replace the progress and topics in this browser with the backup?')) { const old = db; db = clean(d); if (!persist()) db = old; else toast('Backup imported'); session = null; rebuild(); settingsView(); } } catch { toast('That file is not a Rounds backup'); } e.target.value = ''; });
  $('#reset').addEventListener('click', () => { if (confirm('Clear all card progress? This cannot be undone.')) { db.cards = {}; db.log = {}; persist(); session = null; toast('Progress cleared'); settingsView(); } });
}

/* ---------- stained tissue behind the card ---------- */
const CELLS = `<svg class="cells" viewBox="0 0 1200 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${[[60, 90, 150], [265, 30, 120], [130, 330, 170], [40, 570, 140], [1010, 60, 150], [1170, 220, 140], [960, 330, 120], [1120, 470, 170], [880, 580, 130], [760, 60, 100], [640, 665, 120]].map(([x, y, r], i) => { const p = [...Array(7)].map((_, k) => { const a = k / 7 * 6.283 + i, q = r * (.52 + .09 * Math.sin(k * 2.3 + i * 1.7)); return [x + q * Math.cos(a) * 1.15, y + q * Math.sin(a)]; }), m = (a, b) => `${((a[0] + b[0]) / 2).toFixed(0)} ${((a[1] + b[1]) / 2).toFixed(0)}`; const nr = r * .17; return `<path class="cy" d="M${m(p[6], p[0])}${p.map((v, k) => `Q${v[0].toFixed(0)} ${v[1].toFixed(0)} ${m(v, p[(k + 1) % 7])}`).join('')}Z"/><ellipse class="nu" cx="${x + 8}" cy="${y - 6}" rx="${nr * 1.2}" ry="${nr}" transform="rotate(${i * 37} ${x} ${y})"/><circle class="no" cx="${x + 4}" cy="${y - 9}" r="${nr * .28}"/>`; }).join('')}</svg>`;

/* ---------- routing ---------- */
function route(ev) {
  let [, a = '', b = ''] = location.hash.split('/'); try { b = decodeURIComponent(b); } catch { }
  redrawMap = null;
  if (a === 'topics') topicsView(b); else if (a === 't') topicView(b); else if (a === 'r' && byId.has(b)) reviewView(byId.get(b)); else if (a === 'create') editView(); else if (a === 'edit') editView(b); else if (a === 'settings') settingsView(); else reviewView();
  const cur = { '': '#/', r: '#/', topics: '#/topics', t: '#/topics', edit: '#/topics' }[a] || '#/' + a;
  document.querySelectorAll('nav a').forEach(n => n.getAttribute('href') === cur ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'));
  if (ev) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}
let lastWide; addEventListener('resize', () => { const w = wideNow(); if (w !== lastWide) { lastWide = w; redrawMap?.(); } });
addEventListener('hashchange', route);

(async () => {
  try {
    const files = await Promise.all(['pre', 'para', 'clinical', 'short'].map(async f => { const r = await fetch(`content/${f}.txt`); if (!r.ok) throw Error(r.status); return r.text(); }));
    builtin = files.flatMap(splitTopics).map(s => parseTopic(s));
    await Promise.race([Promise.all([document.fonts.load('400 14px "Atkinson Hyperlegible"'), document.fonts.load('700 14px "Atkinson Hyperlegible"')]).catch(() => { }), new Promise(r => setTimeout(r, 1500))]);
    rebuild(); lastWide = wideNow(); route();
    navigator.storage?.persist?.().catch(() => { });
  } catch { main.innerHTML = '<section class="band"><h1>Notes did not load</h1><p>Check your connection, then <a href="">reload the page</a>.</p></section>'; }
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => { });
})();
}
