// SVG flowcharts and mind maps. Text is measured and wrapped here so diagrams can be exported as images.
window.Draw = (() => {
  const NS = 'http://www.w3.org/2000/svg', FONT = '"Atkinson Hyperlegible", Verdana, sans-serif';
  const ctx = document.createElement('canvas').getContext('2d');
  const el = (n, a = {}, kids = []) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); for (const c of kids) e.append(c); return e; };
  function wrap(text, width, size, bold) {
    ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
    const out = []; let cur = '';
    for (let w of text.split(/\s+/)) {
      while (ctx.measureText(w).width > width && w.length > 4) { if (cur) { out.push(cur); cur = ''; } let n = w.length; while (n > 4 && ctx.measureText(w.slice(0, n)).width > width) n--; out.push(w.slice(0, n)); w = w.slice(n); }
      const next = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(next).width > width) { out.push(cur); cur = w; } else cur = next;
    }
    if (cur) out.push(cur);
    return { lines: out, w: Math.max(0, ...out.map(l => ctx.measureText(l).width)) };
  }
  const label = (lines, x, y, size, o = {}) => {
    const t = el('text', { x, y, 'font-size': size, 'font-family': FONT, 'text-anchor': o.anchor || 'middle', fill: o.fill || 'var(--ink)', 'font-weight': o.bold ? 700 : 400 });
    lines.forEach((l, i) => { const s = el('tspan', { x, dy: i ? size * 1.28 : size * .36 }); s.textContent = l; t.append(s); });
    return t;
  };
  const svg = (w, h, title) => { const s = el('svg', { viewBox: `0 0 ${Math.ceil(w)} ${Math.ceil(h)}`, width: Math.ceil(w), height: Math.ceil(h), role: 'group', 'aria-label': title }); return s; };

  /* Flowchart: a sequence stacks downwards; a branch group sits side by side and joins again if steps follow. */
  const NW = 172, GAP = 18, VG = 26, LH = 24, FS = 14.5;
  function measure(seq) {
    let w = 0, h = 0;
    seq.forEach((it, i) => {
      if (it.branches) {
        it.lab = 0;
        it.branches.forEach(b => { b.lab = wrap(b.label, NW - 16, 13, true); it.lab = Math.max(it.lab, b.lab.lines.length); measure(b.seq); });
        it.labH = it.lab * 17 + 10;
        it.w = it.branches.reduce((s, b) => s + b.seq.w, 0) + GAP * (it.branches.length - 1);
        it.h = LH + it.labH + 14 + Math.max(...it.branches.map(b => b.seq.h));
      } else {
        const t = wrap(it.text, NW - 24, FS, false);
        it.lines = t.lines; it.w = NW; it.h = t.lines.length * FS * 1.28 + 20;
      }
      it.ask = !it.branches && !!seq[i + 1]?.branches;
      w = Math.max(w, it.w); h += it.h + (i ? (it.branches ? 0 : VG) : 0);
    });
    seq.w = w; seq.h = h;
  }
  function flow(f, { onReveal } = {}) {
    measure(f.seq);
    const P = 14, s = svg(f.seq.w + P * 2, f.seq.h + P * 2, f.title), lines = el('g', { fill: 'none', stroke: 'var(--line)', 'stroke-width': 2 }), boxes = el('g');
    const path = (d, arrow) => { lines.append(el('path', { d })); if (arrow) { const [x, y] = arrow; lines.append(el('path', { d: `M${x - 5} ${y - 7}L${x} ${y - 1}L${x + 5} ${y - 7}` })); } };
    const link = (from, x, y) => { for (const [a, b] of from) { const mid = y - VG / 2; path(a === x ? `M${a} ${b}V${y - 1}` : `M${a} ${b}V${mid}H${x}V${y - 1}`, [x, y]); } };
    let first = true;
    function place(seq, cx, y, from) {
      for (const it of seq) {
        if (it.branches) {
          const src = from[0], bus = y + LH / 2; let x = cx - it.w / 2; const outs = []; let bottom = y;
          for (const p of from) if (p !== src) path(`M${p[0]} ${p[1]}V${bus}H${src[0]}`);
          for (const b of it.branches) {
            const bx = x + b.seq.w / 2, top = y + LH + it.labH + 14;
            path(`M${src[0]} ${src[1]}V${bus}H${bx}V${y + LH}`);
            path(`M${bx} ${y + LH + it.labH - 4}V${top - 1}`, [bx, top]);
            boxes.append(label(b.lab.lines, bx, y + LH + 9, 13, { bold: true, fill: 'var(--stain)' }));
            const end = place(b.seq, bx, top, null);
            outs.push(...end.outs); bottom = Math.max(bottom, end.y); x += b.seq.w + GAP;
          }
          from = outs; y = bottom;
        } else {
          if (from) { y += VG; link(from, cx, y); }
          const g = el('g', { class: 'node', 'data-first': first ? 1 : 0 }); first = false;
          const fill = it.ask ? 'var(--ask)' : 'var(--card)';
          g.append(el('rect', { x: cx - NW / 2, y, width: NW, height: it.h, rx: it.ask ? Math.min(20, it.h / 2) : 5, fill, stroke: 'var(--ink)', 'stroke-width': 1.5 }));
          const t = label(it.lines, cx, y + 10 + FS * .64, FS, { bold: it.ask }); t.classList.add('txt'); g.append(t);
          if (onReveal) {
            const q = label(['?'], cx, y + it.h / 2, 20, { bold: true, fill: 'var(--stain)' }); q.classList.add('q'); g.append(q);
            if (g.dataset.first !== '1') {
              g.classList.add('hid'); g.setAttribute('tabindex', 0); g.setAttribute('role', 'button'); g.setAttribute('aria-label', 'Hidden step, reveal'); t.setAttribute('aria-hidden', 'true');
              const show = () => { if (!g.classList.contains('hid')) return; g.classList.remove('hid'); g.removeAttribute('role'); g.removeAttribute('aria-label'); t.removeAttribute('aria-hidden'); onReveal(s.querySelectorAll('.hid').length); };
              g.addEventListener('click', show); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
            }
          }
          boxes.append(g);
          y += it.h; from = [[cx, y]];
        }
      }
      return { outs: from || [], y };
    }
    place(f.seq, f.seq.w / 2 + P, P, null);
    s.append(lines, boxes);
    return s;
  }

  /* Mind map: topic in the middle, sections either side on wide screens, all to the right on phones. */
  const TINTS = ['var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'];
  function mind(topic, { wide, open, onToggle }) {
    const secs = topic.sections.map((x, i) => {
      const o = open.has(i), head = wrap(x.title, 124, 15, true);
      const kids = o ? x.points.map(p => { const t = wrap(Core.plain(p), 236, 14, false); return { ...t, h: t.lines.length * 18 + 10 }; }) : [];
      const hh = head.lines.length * 19.2 + 18, kh = kids.reduce((s, k) => s + k.h, 0);
      return { i, o, head, hh, kids, kh, h: Math.max(hh, kh) + 16, n: x.points.length };
    });
    const sides = [[], []], hs = [0, 0];
    if (wide && secs.length > 1) { const total = secs.reduce((s, x) => s + x.h, 0); for (const x of secs) { const k = hs[0] + x.h / 2 <= total / 2 || !hs[0] ? 0 : 1; sides[k].push(x); hs[k] += x.h; } }
    else { sides[0] = secs; hs[0] = secs.reduce((s, x) => s + x.h, 0); }
    const root = wrap(topic.title, 112, 16, true), rh = root.lines.length * 20.5 + 28, H = Math.max(hs[0], hs[1], rh) + 20;
    const anyOpen = k => sides[k].some(x => x.o), arm = k => sides[k].length ? 36 + 156 + (anyOpen(k) ? 36 + 250 : 8) : 0;
    const RW = 140, W = arm(1) + RW + arm(0) + 16, rx = arm(1) + 8, s = svg(W, H, 'Mind map of ' + topic.title);
    const links = el('g', { fill: 'none', 'stroke-width': 2, stroke: 'var(--line)' }), nodes = el('g');
    [0, 1].forEach(k => {
      const dir = k ? -1 : 1, x0 = k ? rx : rx + RW, hx = x0 + dir * 36; let y = (H - hs[k]) / 2;
      for (const x of sides[k]) {
        const cy = y + x.h / 2, c = x0 + dir * 18;
        links.append(el('path', { d: `M${x0} ${H / 2}C${c} ${H / 2} ${c} ${cy} ${hx} ${cy}` }));
        const g = el('g', { class: 'sec', tabindex: 0, role: 'button', 'aria-expanded': x.o, 'aria-label': `${topic.sections[x.i].title}, ${x.n} points`, 'data-i': x.i });
        const left = k ? hx - 156 : hx;
        g.append(el('rect', { x: left, y: cy - x.hh / 2, width: 156, height: x.hh, rx: 9, fill: TINTS[x.i % 4], stroke: 'var(--ink)', 'stroke-width': 1.5 }));
        g.append(label(x.head.lines, left + 78, cy - x.hh / 2 + 9 + 9.6, 15, { bold: true }));
        const act = () => onToggle(x.i); g.addEventListener('click', act); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
        nodes.append(g);
        let ky = cy - x.kh / 2; const px = hx + dir * 156, tx = px + dir * 36;
        for (const p of x.kids) {
          const py = ky + p.h / 2, m = px + dir * 18;
          links.append(el('path', { d: `M${px} ${cy}C${m} ${cy} ${m} ${py} ${tx - dir * 6} ${py}`, 'stroke-width': 1.3 }));
          nodes.append(label(p.lines, tx, py - (p.lines.length - 1) * 9, 14, { anchor: k ? 'end' : 'start' })); ky += p.h;
        }
        y += x.h;
      }
    });
    nodes.append(el('rect', { x: rx, y: H / 2 - rh / 2, width: RW, height: rh, rx: 16, fill: 'var(--stain)' }), label(root.lines, rx + RW / 2, H / 2 - rh / 2 + 14 + 10, 16, { bold: true, fill: 'var(--onstain)' }));
    s.append(links, nodes);
    return s;
  }

  async function png(svgEl, name) {
    const c = svgEl.cloneNode(true), W = +svgEl.getAttribute('width'), H = +svgEl.getAttribute('height'), k = Math.min(2, 8000 / Math.max(W, H));
    c.querySelectorAll('.q').forEach(n => n.remove());
    const light = { '--ink': '#25143f', '--line': '#8d7ba6', '--card': '#ffffff', '--ask': '#fbd3e0', '--stain': '#4d2a86', '--onstain': '#ffffff', '--t1': '#fbd3e0', '--t2': '#ddd2f0', '--t3': '#cfe8f3', '--t4': '#fbe6a6' };
    const xml = new XMLSerializer().serializeToString(c).replace(/var\((--\w+)\)/g, (_, v) => light[v] || '#000');
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await img.decode();
    const cv = document.createElement('canvas'); cv.width = W * k; cv.height = H * k;
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    save(blob, name + '.png');
  }
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  return { flow, mind, png, save };
})();
