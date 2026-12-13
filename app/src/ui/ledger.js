// The running count beside the pages.
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const link = (a, href) => Object.assign(a, { href, target: '_blank', rel: 'noopener' });

export function tally(result) {
  const pics = { M: 0, F: 0, U: 0 }, pron = { M: 0, F: 0 }, names = { M: new Map(), F: new Map(), U: new Map() };
  for (const p of result.pages) {
    p.people.forEach((q) => { pics[q.g]++; });
    for (const w of p.words) {
      if (w.kind === 'pronoun') { pron[w.g]++; continue; }
      const m = names[w.g], c = m.get(w.name) || { n: 0, id: w.id }; c.n++; m.set(w.name, c);
    }
  }
  return { pics, pron, names, named: { M: names.M.size, F: names.F.size, U: names.U.size } };
}

function row(label, m, f, note) {
  const r = el('div', 'count'); r.append(el('h3', '', label)); const top = Math.max(m, f, 1);
  for (const [k, n, w] of [['m', m, m === 1 ? 'man' : 'men'], ['f', f, f === 1 ? 'woman' : 'women']]) {
    const b = el('div', `pair ${k}`), i = el('i'); i.style.width = `${n ? Math.max(2, (n / top) * 100) : 0}%`;
    b.append(i, el('b', '', n), el('span', '', label.startsWith('He,') ? (k === 'm' ? 'he, him, his' : 'she, her, hers') : w)); r.append(b);
  }
  if (note) r.append(el('p', 'fine', note));
  return r;
}

export function ledger(root, ctx) {
  const { title, result, mode, setMode } = ctx, t = tally(result), top = root.scrollTop; root.replaceChildren();
  if (mode === 'add') { women(root, ctx); root.scrollTop = top; return; }
  root.append(el('h2', '', mode === 'cut' ? 'Who is left' : title));
  if (mode === 'cut') {
    const f = [...t.names.F].sort((a, b) => b[1].n - a[1].n);
    const faces = t.pics.F ? `${t.pics.F} ${t.pics.F > 1 ? 'women' : 'woman'} in the pictures` : 'No woman in any picture';
    root.append(el('p', 'lead', f.length ? `${faces}. ${f.length === 1 ? 'One woman is' : `${f.length} women are`} named in the text.` : `${faces}, and no woman named in the text.`));
    if (f.length) {
      const ul = el('ul', 'left');
      f.forEach(([n, c]) => { const li = el('li'); li.append(el('b', '', n), el('span', '', c.n === 1 ? 'mentioned once' : `mentioned ${c.n} times`)); ul.append(li); });
      root.append(ul);
    }
    const b = el('button', 'go', 'Show the women who fit here'); b.type = 'button'; b.onclick = () => setMode('add'); root.append(b);
  }
  root.append(
    row('In the pictures', t.pics.M, t.pics.F, t.pics.U ? `${t.pics.U} more ${t.pics.U > 1 ? 'people are' : 'person is'} too small or unclear to call.` : ''),
    row('Named people', t.named.M, t.named.F, t.named.U ? `${t.named.U} more with no record to check.` : ''),
    row('He, him, his and she, her, hers', t.pron.M, t.pron.F));
  if (t.named.M + t.named.F + t.named.U) {
    const d = el('details'), ul = el('ul', 'names'); d.append(el('summary', '', 'Everyone named'));
    ['M', 'F', 'U'].flatMap((g) => [...t.names[g]].map(([n, c]) => [g, n, c])).sort((a, b) => b[2].n - a[2].n).forEach(([g, n, c]) => {
      const li = el('li', g); li.append(c.id ? link(el('a', '', n), `https://www.wikidata.org/wiki/${c.id}`) : el('span', '', n), el('b', '', c.n)); ul.append(li);
    });
    d.append(ul); root.append(d);
  }
  root.append(el('p', 'fine', 'Open a page to correct anyone we got wrong.')); root.scrollTop = top;
}

function women(root, { result, people, go, drop, print }) {
  root.append(el('h2', '', 'Women who fit this chapter'));
  const live = result.ideas.filter((x) => people[x.id]);
  root.append(el('p', 'lead', live.length ? 'None of them is named in it. Each one is matched to the passage closest to her work.' : 'No biography matched this chapter closely enough to suggest.'));
  for (const x of live) {
    const w = people[x.id], c = el('article', `idea${x.off ? ' off' : ''}`);
    if (w.img) { const im = el('img'); im.alt = ''; im.onerror = () => im.remove(); im.src = w.img; c.append(im); }
    const h = el('div', 'who'), years = w.b ? `, ${w.b}${w.d ? `–${w.d}` : ''}` : '';
    h.append(el('h3', '', w.name), el('p', '', (w.desc || '').replace(/\s*\([^)]*\d{4}[^)]*\)/, '') + years));
    const q = el('button', 'quote'); q.type = 'button'; q.onclick = () => go(x.page);
    q.append(el('b', '', `Fits page ${x.page + 1}`), el('span', '', `“${x.text.length > 150 ? `${x.text.slice(0, 150).replace(/\s\S*$/, '')}…` : x.text}”`));
    const foot = el('div', 'foot'), b = el('button', 'plain', x.off ? 'Add her back' : 'Leave her out'); b.type = 'button'; b.onclick = () => drop(x.id);
    foot.append(link(el('a', '', 'Read on Wikipedia'), `https://en.wikipedia.org/wiki/${encodeURIComponent(w.title.replace(/ /g, '_'))}`), b);
    c.append(h, el('p', 'bio', w.parts[x.chunk]), q, foot); root.append(c);
  }
  const p = el('button', 'go', 'Print the chapter report'); p.type = 'button'; p.onclick = print; root.append(p);
}
