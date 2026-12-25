// Pure logic: note format -> topic, cards, flowchart; spaced repetition. No DOM, so it can be tested in Node.
(function (root) {
  const SUBJECTS = ['Anatomy', 'Physiology', 'Biochemistry', 'Pathology', 'Microbiology', 'Pharmacology', 'Forensic Medicine', 'PSM', 'Ophthalmology', 'ENT', 'Medicine', 'Surgery', 'Obstetrics and Gynaecology', 'Paediatrics', 'Orthopaedics', 'Dermatology', 'Psychiatry', 'Radiology', 'Anaesthesia'];
  const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
  const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'topic';
  const plain = s => s.replace(/==|\*\*/g, '');
  const BRANCH = /^(.{1,60}?)\s*(?:->|→|=>)\s*(.+)$/;

  function parseSeq(L, i, min) {
    const items = [];
    while (i < L.length && L[i].ind >= min) {
      const b = L[i].text.match(BRANCH);
      if (!b) { items.push({ text: plain(L[i].text) }); i++; continue; }
      const ind = L[i].ind, branches = [];
      let m;
      while (i < L.length && L[i].ind === ind && (m = L[i].text.match(BRANCH))) {
        const [rest, j] = parseSeq(L, i + 1, ind + 1);
        branches.push({ label: plain(m[1]), seq: [{ text: plain(m[2]) }, ...rest] });
        i = j;
      }
      items.push({ branches });
    }
    return [items, i];
  }

  // Lenient on purpose: accepts the documented format, AI replies in Markdown, or plain pasted notes.
  function parseTopic(src, fallback = {}) {
    // An AI reply may add remarks around the code block: keep only the block.
    const fence = src.match(/```[^\n]*\n([\s\S]*?)\n\s*```/);
    if (fence && /^#\s/m.test(fence[1])) src = fence[1];
    const t = { title: '', subject: '', check: '', sections: [], flows: [], qa: [] };
    let sec = null, flow = null, q = null;
    const section = title => { sec = { title: plain(title), points: [] }; t.sections.push(sec); };
    for (const raw of src.replace(/\r/g, '').replace(/\t/g, '  ').split('\n')) {
      if (/^\s*```/.test(raw) || /^\s*([-*_])\1{2,}\s*$/.test(raw)) continue;
      const line = raw.trim();
      if (!line) { q = null; continue; }
      let m;
      if (m = line.match(/^#\s+(.+)/)) { if (!t.title) t.title = plain(m[1]); else section(m[1]); flow = null; continue; }
      if (m = line.match(/^(?:#{2,6}\s*)?flow(?:chart)?\s*:\s*(.+)/i)) { flow = { title: plain(m[1]), lines: [] }; t.flows.push(flow); continue; }
      if (m = line.match(/^#{2,6}\s*(.+)/)) { section(m[1]); flow = null; continue; }
      if (m = line.match(/^subject\s*:\s*(.+)/i)) { t.subject = plain(m[1]); continue; }
      if (m = line.match(/^check\s*:\s*(.+)/i)) { t.check = plain(m[1]); flow = null; continue; }
      if (m = line.match(/^(?:[-*•]\s*)?\**Q\d*\s*[:.)]\**\s*(.+)/i)) { q = { q: plain(m[1]), a: '' }; t.qa.push(q); flow = null; continue; }
      if (q && (m = line.match(/^(?:[-*•]\s*)?\**A(?:ns(?:wer)?)?\d*\s*[:.)]\**\s*(.+)/i))) { q.a = plain(m[1]); continue; }
      if (q && q.a) { q.a += '\n' + plain(line); continue; }
      const text = line.replace(/^(?:[-*•▪●○–]|\d{1,2}[.)])\s+/, '');
      if (flow) { flow.lines.push({ ind: raw.match(/^ */)[0].length, text }); continue; }
      const bullet = text !== line;
      if (!bullet && line.length < 70 && /:\**$/.test(line)) { section(line.replace(/:\**$/, '')); continue; }
      if (!t.title && !bullet && line.length < 90 && !line.includes('==')) { t.title = plain(line); continue; }
      if (!sec) section('Key points');
      sec.points.push(text.replace(/\*\*/g, ''));
    }
    t.flows = t.flows.filter(f => f.lines.length).map(f => ({ title: f.title, seq: parseSeq(f.lines, 0, 0)[0] }));
    t.sections = t.sections.filter(s => s.points.length);
    t.qa = t.qa.filter(x => x.a);
    t.title = t.title || fallback.title || 'Untitled topic';
    const known = SUBJECTS.find(s => s.toLowerCase() === t.subject.toLowerCase());
    t.subject = known || t.subject || fallback.subject || 'My notes';
    t.id = fallback.id || slug(t.title);
    t.src = src.trim();
    t.cards = makeCards(t);
    return t;
  }

  function makeCards(t) {
    const out = [], seen = new Set();
    const add = c => { c.id = t.id + '.' + hash(c.front); if (seen.has(c.id)) return; seen.add(c.id); c.topic = t.id; c.subject = t.subject; out.push(c); };
    for (const s of t.sections) for (const p of s.points) {
      if (/==.+?==/.test(p)) add({ kind: 'cloze', section: s.title, front: p.replace(/==(.+?)==/g, '[…]'), text: p });
      else {
        const m = p.match(/^(.{2,70}?)(?::\s+|\s+[–—=→-]\s+|\s*->\s*)(.{2,})$/);
        if (m) add({ kind: 'qa', section: s.title, front: plain(m[1]), back: plain(m[2]) });
      }
    }
    for (const x of t.qa) add({ kind: 'qa', section: 'Question', front: x.q, back: x.a });
    return out;
  }

  const splitTopics = txt => txt.split(/^(?=# )/m).filter(s => s.trim());

  // Local calendar day as an integer, so "due tomorrow" follows her clock and not UTC.
  const dayNum = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const dateToDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? Math.round(Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5) : null; };

  // SM-2 style. s = {d: due day, i: interval, e: ease, n: reviews, l: lapses}; grade 0 again, 1 hard, 2 good, 3 easy.
  function schedule(s, grade, today, examDay) {
    const p = s || { i: 0, e: 2.5, n: 0, l: 0 };
    let { i, e } = p, l = p.l;
    // Credit extra days if a card was answered late and still remembered.
    const base = i > 0 ? i + Math.max(0, today - p.d) / 2 : 0;
    if (grade === 0) { if (i > 0) l++; i = 0; e -= .2; }
    else if (grade === 1) { i = i ? Math.max(i + 1, base * 1.2) : 1; e -= .15; }
    else if (grade === 2) i = i === 0 ? (l ? 1 : 2) : Math.max(i + 1, base * e);
    else { i = i === 0 ? 5 : Math.max(i + 2, base * e * 1.3); e += .1; }
    e = Math.min(3, Math.max(1.3, e));
    i = Math.min(180, Math.round(i));
    // Before the exam, never push a card past the halfway point to it: everything comes round again.
    if (i && examDay && examDay > today) i = Math.min(i, Math.max(1, Math.floor((examDay - today) / 2)));
    return { d: today + i, i, e: +e.toFixed(2), n: p.n + 1, l };
  }

  // Due cards first (most overdue first), then new ones taken in turn from each subject.
  function buildQueue(cards, state, { today, limit, newLeft, subject }) {
    const pool = subject ? cards.filter(c => c.subject === subject) : cards;
    const due = pool.filter(c => state[c.id] && state[c.id].d <= today).sort((a, b) => state[a.id].d - state[b.id].d);
    const groups = new Map();
    for (const c of pool) if (!state[c.id]) { if (!groups.has(c.subject)) groups.set(c.subject, []); groups.get(c.subject).push(c); }
    const lists = [...groups.values()], fresh = [];
    const k = lists.length ? today % lists.length : 0;
    const turn = [...lists.slice(k), ...lists.slice(0, k)];
    for (let n = 0; fresh.length < newLeft && turn.some(g => n < g.length); n++) for (const g of turn) if (n < g.length && fresh.length < newLeft) fresh.push(g[n]);
    return { due: due.length, fresh: fresh.length, queue: [...due, ...fresh].slice(0, limit) };
  }

  const api = { SUBJECTS, parseTopic, splitTopics, schedule, buildQueue, dayNum, dateToDay, plain, slug };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(typeof window === 'undefined' ? globalThis : window);
