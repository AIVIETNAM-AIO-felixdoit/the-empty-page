// Ties the steps together for one chapter. Everything runs on this machine.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { openPdf, readText, findFigures, renderPage, boxesFor, snapToGaps } from './pdf.js';
import { buildIndex, analyseChapterText, sameName } from './text.js';
import { passages, suggest, focus } from './suggest.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const base = import.meta.env.BASE_URL;
export const SCALE = 1.6;
export const MAX_PAGES = 80;

let worker, seq = 0; const waiting = new Map(); let onLoading = () => {};
export const whenLoading = (fn) => { onLoading = fn; };
function ask(job, arg, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'loading') return onLoading(data);
      const w = waiting.get(data.id); waiting.delete(data.id);
      if (data.error) w[1](new Error(data.error)); else w[0](data.result);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w[1](new Error(e.message || 'The analysis stopped.')); waiting.clear(); };
  }
  return new Promise((res, rej) => { const id = ++seq; waiting.set(id, [res, rej]); worker.postMessage({ id, job, arg }, transfer); });
}
async function ready() { // labels must reach the worker before any picture does
  if (ready.done) return; ready.done = true;
  const l = await (await fetch(`${base}data/labels.json`)).json(); await ask('labels', l);
}

let idx, women, bank;
export const peopleIndex = async () => (idx ??= buildIndex(await (await fetch(`${base}data/people.json`)).json()));
export async function womenData() {
  if (!women) {
    [women, bank] = await Promise.all([
      fetch(`${base}data/women.json`).then((r) => r.json()),
      fetch(`${base}data/women.bin`).then((r) => r.arrayBuffer()).then((b) => new Int8Array(b))]);
  }
  return { women, bank };
}

/** Open a PDF and draw its pages. */
export async function openChapter(data, onPage = () => {}) {
  const doc = await openPdf(data); const n = Math.min(doc.numPages, MAX_PAGES); const pages = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    pages.push({ page, canvas: await renderPage(page, SCALE) }); onPage(i, n);
  }
  return { pages, total: doc.numPages };
}

const pixels = (canvas, [x, y, w, h]) => {
  const sx = Math.round(x * SCALE), sy = Math.round(y * SCALE), sw = Math.max(1, Math.round(w * SCALE)), sh = Math.max(1, Math.round(h * SCALE));
  const d = canvas.getContext('2d').getImageData(sx, sy, sw, sh); return { data: d.data.buffer, w: sw, h: sh };
};
const toPage = (r, [x, y, w, h]) => ({
  g: r.g, p: r.p, score: r.score, via: 'picture',
  box: [x + r.box[0] * w, y + r.box[1] * h, (r.box[2] - r.box[0]) * w, (r.box[3] - r.box[1]) * h].map((v) => +v.toFixed(1)),
  loops: r.loops.map((l) => l.map(([a, b]) => [+(x + a * w).toFixed(1), +(y + b * h).toFixed(1)])),
});

/**
 * If the caption opens with the person's name, trust the record over the look.
 * Only its first line counts: further down, names are often people the figure
 * is about, not people in it.
 */
function readCaption(people, fig, words, runs) {
  if (!people.length) return;
  const [x, y, w, h] = fig;
  const near = ([bx, by, bw]) => by > y + h - 4 && by < y + h + 34 && bx + bw > x - 160 && bx < x + w + 160;
  const top = Math.min(...runs.filter((r) => r.str.trim().length > 3 && near([r.x, r.y, r.w])).map((r) => r.y));
  const under = words.filter((q) => q.kind === 'name' && q.id && q.boxes.some((b) => near(b) && b[1] < top + 7));
  const who = new Map(under.map((q) => [q.id, q])), all = [...who.values()];
  if (!all.length || all.some((q) => q.g !== all[0].g)) return;
  if (people.length === 1) Object.assign(people[0], { g: all[0].g, via: 'caption', name: all.length === 1 ? all[0].name : undefined });
  else if (all.length === people.length) {
    for (const p of people) Object.assign(p, { g: all[0].g, via: 'caption' });
  }
}

export async function analyse(chapter, tell = () => {}) {
  await ready(); const index = await peopleIndex(); const { women: W, bank: B } = await womenData();
  const texts = [];
  for (const { page } of chapter.pages) texts.push(await readText(page));
  const figures = []; for (const { page } of chapter.pages) figures.push(await findFigures(page));
  const nFig = figures.flat().length; const steps = nFig + chapter.pages.length; let done = 0, skipped = 0;

  const spotted = [];
  for (let i = 0; i < texts.length; i++) {
    tell({ step: 'names', page: i, done: done++, steps });
    spotted.push(/[a-z]{4}/.test(texts[i].text) ? await ask('names', texts[i].text) : []);
  }
  const hits = analyseChapterText(texts.map((t) => t.text), index, spotted);
  const pages = texts.map((t, i) => ({
    w: t.width, h: t.height, people: [],
    words: hits[i].map((q) => ({ g: q.g, kind: q.kind, text: q.text, name: q.name, id: q.id, why: q.why, boxes: boxesFor(t.runs, q.start, q.end).map((b) => snapToGaps(chapter.pages[i].canvas, b, SCALE).map((v) => +v.toFixed(1))) })),
  }));
  for (let i = 0; i < figures.length; i++) {
    let list = figures[i];
    if (!list.length && texts[i].text.length < 40) list = [[0, 0, texts[i].width, texts[i].height]];
    for (const fig of list) {
      tell({ step: 'pictures', page: i, done: done++, steps, fig });
      const look = () => { const px = pixels(chapter.pages[i].canvas, fig); return ask('people', px, [px.data]); };
      let seen;
      try { seen = await look(); } catch { // usually out of memory: start the worker afresh, then try once more
        worker.terminate(); worker = null; ready.done = false; await ready();
        try { seen = await look(); } catch { seen = []; skipped++; }
      }
      const found = seen.map((r) => toPage(r, fig));
      readCaption(found, fig, pages[i].words, texts[i].runs); pages[i].people.push(...found);
      tell({ step: 'found', page: i, done, steps, people: found });
    }
  }
  tell({ step: 'women', done: steps, steps });
  const pass = passages(texts.map((t) => t.text));
  const vecs = pass.length ? await ask('embed', pass.map((p) => p.text)) : [];
  const already = new Set(pages.flatMap((p) => p.words.map((q) => q.id)).filter(Boolean));
  const loose = [...new Set(pages.flatMap((p) => p.words.filter((q) => q.kind === 'name' && !q.id).map((q) => q.name)))];
  for (const w of W) if (loose.some((n) => sameName(n, w.name))) already.add(w.id);
  const ideas = suggest(pass, vecs, W, B, already, 6).map(({ id, score, page, text: passage, chunk }) => {
    const text = focus(passage, W.find((w) => w.id === id).parts[chunk]);
    // Where the passage starts on the page, so the note can point at it.
    const at = texts[page].text.indexOf(text.slice(0, 40)); const b = at < 0 ? null : boxesFor(texts[page].runs, at, at + 40)[0];
    return { id, score: +score.toFixed(3), page, text, chunk, y: b ? +b[1].toFixed(1) : null };
  });
  return { version: 1, pages, ideas, skipped };
}

/** Someone drew a box round a person we missed. */
export async function cutByHand(canvas, box, pageSize) {
  await ready();
  const pad = 0.6; const x = Math.max(0, box[0] - box[2] * pad), y = Math.max(0, box[1] - box[3] * pad);
  const w = Math.min(pageSize[0] - x, box[2] * (1 + 2 * pad)), h = Math.min(pageSize[1] - y, box[3] * (1 + 2 * pad));
  const fig = [x, y, w, h]; const px = pixels(canvas, fig);
  const r = await ask('cut', { ...px, box: [(box[0] - x) / w, (box[1] - y) / h, (box[0] + box[2] - x) / w, (box[1] + box[3] - y) / h] }, [px.data]);
  return { ...toPage({ ...r, g: r.g === 'X' ? 'U' : r.g }, fig), via: 'you drew it' };
}
