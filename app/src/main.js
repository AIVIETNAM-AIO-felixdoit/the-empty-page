import '@fontsource-variable/schibsted-grotesk';
import './style.css';
import { openChapter, analyse, cutByHand, womenData, whenLoading, MAX_PAGES } from './pipeline/analyse.js';
import { Sheet } from './ui/sheet.js';
import { tally, ledger } from './ui/ledger.js';
import { printReport } from './ui/report.js';
import { howItWorks } from './ui/how.js';

const $ = (id) => document.getElementById(id);
const base = import.meta.env.BASE_URL;
const SAMPLES = [
  { key: 'astronomy-galaxies', title: 'Astronomy, chapter 26: Galaxies' },
  { key: 'physics-gravitation', title: 'Physics, chapter 7: Newton’s Law of Gravitation' },
  { key: 'chemistry-nuclear', title: 'Chemistry, chapter 21: Nuclear Chemistry' },
  { key: 'astronomy-starlight', title: 'Astronomy, chapter 17: Analyzing Starlight' },
];
const S = { mode: 'print', sheets: [], result: null, title: '', open: null, people: {}, run: 0, drawing: false };
const params = new URLSearchParams(location.search);

const say = (t, part) => {
  const s = $('status'); s.hidden = !t; if (!t) return;
  s.innerHTML = '<span></span><i><b></b></i>'; s.firstChild.textContent = t;
  s.querySelector('b').style.width = `${(part || 0) * 100}%`;
};

SAMPLES.forEach((s) => $('chapter').append(new Option(s.title, s.key)));
$('chapter').onchange = (e) => { const s = SAMPLES.find((x) => x.key === e.target.value); if (s) openSample(s); };
$('file').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  let o = $('chapter').querySelector('[value=own]');
  if (!o) { o = new Option('', 'own'); $('chapter').append(o); }
  o.textContent = f.name; $('chapter').value = 'own';
  const data = await f.arrayBuffer(); e.target.value = '';
  open(data, f.name.replace(/\.pdf$/i, ''), null);
};
$('about').onclick = () => howItWorks($('how'));

async function openSample(s) {
  const run = ++S.run; say('Opening the chapter', 0.1);
  const saved = params.has('live') ? null : fetch(`${base}samples/${s.key}.json`)
    .then((r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null)).catch(() => null);
  const [pdf, done] = await Promise.all([fetch(`${base}samples/${s.key}.pdf`).then((r) => r.arrayBuffer()), saved]);
  if (run === S.run) open(pdf, s.title, done, s);
}

async function open(data, title, saved, sample) {
  const run = ++S.run; closePage(); setMode('print', true);
  $('pages').replaceChildren(); $('ledger').replaceChildren();
  Object.assign(S, { sheets: [], result: null, title, sample });
  document.body.classList.add('busy'); delete document.body.dataset.ready;
  try {
    const ch = await openChapter(data, (i, n) => run === S.run && say(`Laying out page ${i} of ${n}`, i / n));
    if (run !== S.run) return;
    ch.pages.forEach(({ canvas, page }, i) => {
      const v = page.getViewport({ scale: 1 }); const sh = new Sheet(canvas, i, v.width, v.height);
      sh.el.onclick = () => openPage(i); S.sheets.push(sh); $('pages').append(sh.el);
    });
    let res = saved;
    if (!res) {
      whenLoading(({ what, loaded, total }) => run === S.run && say(`Downloading the model for ${what}, first time only`, loaded / total));
      res = await analyse(ch, (t) => {
        if (run !== S.run) return; const part = t.done / t.steps;
        if (t.step === 'names') say(`Reading names on page ${t.page + 1}`, part);
        if (t.step === 'pictures') {
          say(`Looking at the pictures on page ${t.page + 1}`, part);
          S.sheets[t.page].el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        if (t.step === 'found') { const sh = S.sheets[t.page]; sh.setData({ people: [...(sh.data?.people || []), ...t.people], words: [] }); }
        if (t.step === 'women') say('Matching the chapter to biographies', 1);
      });
    }
    const { women } = await womenData();
    if (run !== S.run) return;
    S.people = Object.fromEntries(women.map((w) => [w.id, w]));
    S.result = res; res.pages.forEach((p, i) => S.sheets[i]?.setData(p)); pinNotes(); show();
    say([ch.total > MAX_PAGES && `Checked the first ${MAX_PAGES} of ${ch.total} pages.`, res.skipped && `${res.skipped} pictures could not be read, so they are not counted.`].filter(Boolean).join(' '), 1);
    window.__result = res;
  } catch (e) {
    if (run !== S.run) return; console.error(e);
    say(/password/i.test(e.message) ? 'This PDF has a password. Save a copy without one and open that.' : `Could not read this file: ${e.message}`, 0);
  } finally {
    if (run === S.run) { document.body.classList.remove('busy'); document.body.dataset.ready = S.result ? '1' : 'failed'; }
  }
}

function show() {
  ledger($('ledger'), {
    title: S.title, result: S.result, people: S.people, mode: S.mode, go: openPage, setMode,
    drop: (id) => { const x = S.result.ideas.find((q) => q.id === id); x.off = !x.off; pinNotes(); show(); },
    print: () => printReport($('report'), S),
  });
}

/* The three ways to look at a chapter */
$('switch').onchange = (e) => setMode(e.target.value);
function setMode(m, quiet) {
  const was = S.mode; S.mode = m; document.body.dataset.mode = m;
  const r = $('switch').querySelector(`[value=${m}]`); if (r) r.checked = true;
  if (quiet) return;
  if (m === 'print') S.sheets.forEach((s) => s.putBack());
  else if (was === 'print') {
    let n = 0;
    S.sheets.forEach((s, i) => {
      const b = s.el.getBoundingClientRect();
      const seen = (S.open != null ? i === S.open : true) && b.width && b.top < innerHeight && b.bottom > 0;
      if (seen && s.data) s.cutOut(S.open != null ? 150 : 110 * n++); else s.cutNow();
    });
  }
  if (S.result) { $('ledger').scrollTop = 0; show(); }
}
addEventListener('keydown', (e) => {
  if (e.target.matches('input,select,textarea') || document.querySelector('dialog[open]') || S.open == null) return;
  if (e.key === 'Escape') closePage();
  if (e.key === 'ArrowRight') openPage(Math.min(S.sheets.length - 1, S.open + 1));
  if (e.key === 'ArrowLeft') openPage(Math.max(0, S.open - 1));
});

/* Notes with the women who fit */
function pinNotes() {
  S.sheets.forEach((s) => s.el.querySelectorAll('.note').forEach((n) => n.remove()));
  const used = {};
  for (const x of S.result.ideas) {
    const w = S.people[x.id], s = S.sheets[x.page]; if (x.off || !w || !s) continue;
    let y = x.y ?? 120; const prev = used[x.page];
    if (prev != null && Math.abs(prev - y) < 190) y = prev + 190;
    used[x.page] = y;
    const n = document.createElement('span'); n.className = 'note'; n.style.top = `${Math.min(80, (y / s.h) * 100)}%`;
    n.innerHTML = '<b></b><small></small>';
    if (w.img) { const im = new Image(); im.alt = ''; im.onerror = () => im.remove(); im.src = w.img; n.prepend(im); }
    n.querySelector('b').textContent = w.name; n.querySelector('small').textContent = w.desc || ''; s.el.append(n);
  }
}

/* One page, large */
function openPage(i) {
  if (!S.sheets[i] || S.open === i) return;
  closePage(true); S.open = i; const s = S.sheets[i], c = $('closer');
  c.innerHTML = '<div class="tools"><button type="button" data-a="back">All pages</button><button type="button" data-a="prev">Previous</button><span></span><button type="button" data-a="next">Next</button><button type="button" data-a="draw">Mark someone we missed</button></div><div class="one"></div>';
  c.querySelector('span').textContent = `Page ${i + 1} of ${S.sheets.length}`;
  s.slot = document.createElement('i'); s.el.replaceWith(s.slot); s.el.onclick = null; s.el.classList.add('big');
  c.querySelector('.one').append(s.el);
  c.querySelector('[data-a=prev]').disabled = !i; c.querySelector('[data-a=next]').disabled = i === S.sheets.length - 1;
  c.querySelector('.tools').onclick = (e) => {
    const a = e.target.dataset.a;
    if (a === 'back') closePage(); if (a === 'prev') openPage(i - 1); if (a === 'next') openPage(i + 1);
    if (a === 'draw' && s.data) startDrawing(s, e.target);
  };
  $('pages').hidden = true; c.hidden = false; c.parentElement.scrollTop = 0;
  s.marks.onclick = (e) => { const p = e.target.closest('.who'); if (p && !S.drawing && S.result) fix(s, +p.dataset.i); };
}
function closePage(keep) {
  if (S.open == null) return;
  const i = S.open, s = S.sheets[i]; S.open = null; S.drawing = false;
  if (s) { s.marks.onclick = null; s.el.classList.remove('big', 'drawing'); s.slot?.replaceWith(s.el); s.el.onclick = () => openPage(i); }
  if (!keep) { $('closer').hidden = true; $('pages').hidden = false; s?.el.scrollIntoView({ block: 'nearest' }); }
}

/* Corrections */
const WORDS = { M: 'a man', F: 'a woman', U: 'not clear' };
function fix(s, i) {
  const p = s.data.people[i], d = $('fix');
  const why = p.via === 'caption' ? `The caption names ${p.name || 'the people here'}.`
    : p.via === 'picture' && p.g === 'U' ? 'Too small or too doubtful to judge from the picture, so nobody is counted here.'
    : p.via === 'picture' ? `Guessed from the picture alone: ${Math.round((100 * p.p.M) / (p.p.M + p.p.F || 1))}% shown as a man.` : 'Set by you.';
  d.innerHTML = '<form method="dialog"><h2></h2><p></p><div class="row"><button value="M">A man</button><button value="F">A woman</button><button value="U">Not clear</button><button value="X">Not a person</button></div><button value="" class="plain">Keep it</button></form>';
  d.querySelector('h2').textContent = `Shown as ${WORDS[p.g]}`; d.querySelector('p').textContent = why;
  d.returnValue = '';
  d.onclose = () => {
    const v = d.returnValue; if (!v) return;
    if (v === 'X') s.data.people.splice(i, 1); else Object.assign(p, { g: v, via: 'you' });
    s.refresh(); show();
  };
  d.showModal();
}
function startDrawing(s, btn) {
  S.drawing = !S.drawing; s.el.classList.toggle('drawing', S.drawing);
  btn.textContent = S.drawing ? 'Drag a box round them' : 'Mark someone we missed';
  if (!S.drawing) { s.el.onpointerdown = null; return; }
  const box = document.createElement('i'); box.className = 'lasso';
  const at = (e) => { const r = s.paper.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * s.w, ((e.clientY - r.top) / r.height) * s.h]; };
  s.el.onpointerdown = (e) => {
    const a = at(e); let b = a; s.el.setPointerCapture(e.pointerId); s.el.append(box);
    const rect = () => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
    s.el.onpointermove = (m) => {
      b = at(m); const r = rect();
      Object.assign(box.style, { left: `${(r[0] / s.w) * 100}%`, top: `${(r[1] / s.h) * 100}%`, width: `${(r[2] / s.w) * 100}%`, height: `${(r[3] / s.h) * 100}%` });
    };
    s.el.onpointerup = async () => {
      s.el.onpointermove = s.el.onpointerup = s.el.onpointerdown = null; S.drawing = false; s.el.classList.remove('drawing');
      const r = rect();
      if (r[2] > 8 && r[3] > 8) {
        btn.textContent = 'Cutting round them';
        whenLoading(({ what, loaded, total }) => say(`Downloading the model for ${what}, first time only`, loaded / total));
        try { s.data.people.push(await cutByHand(s.original, r, [s.w, s.h])); say(''); s.refresh(); show(); } catch (err) { say(`Could not mark them: ${err.message}`, 0); }
      }
      box.remove(); btn.textContent = 'Mark someone we missed';
    };
  };
}

window.__app = { S, setMode, openPage, closePage, tally };
async function moreThreads() {
  if (!import.meta.env.PROD || crossOriginIsolated || !navigator.serviceWorker || sessionStorage.threads) return;
  sessionStorage.threads = 'tried'; // one reload at most; without it everything still works, only slower
  try { await navigator.serviceWorker.register(`${base}threads.js`); await navigator.serviceWorker.ready; location.reload(); await new Promise(() => {}); } catch { /* fine */ }
}
await Promise.race([moreThreads(), new Promise((r) => setTimeout(r, 4000))]);
const first = SAMPLES.find((s) => s.key === params.get('chapter')) || SAMPLES[0];
$('chapter').value = first.key; openSample(first);
