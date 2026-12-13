// The models, each loaded the first time it is needed. Runs in a worker in the
// browser and directly in Node for the accuracy check, so both use the same code.
import {
  pipeline, SamModel, SamProcessor, CLIPVisionModelWithProjection, CLIPImageProcessor, RawImage, Tensor,
} from '@huggingface/transformers';
import { grow, clean, outlines } from './trace.js';

const Q = { dtype: 'q8' };
const once = {};
let report = () => {};
export const onProgress = (fn) => { report = fn; };
const load = (name, make) => (once[name] ??= make((p) => report(name, p)));

const detector = () => load('finding people', async (progress_callback) => {
  const d = await pipeline('object-detection', 'Xenova/detr-resnet-50', { ...Q, progress_callback });
  d.processor.image_processor.size = { shortest_edge: 480, longest_edge: 800 }; // a third of the work, same people found
  return d;
});
const cutter = () => load('cutting outlines', async (progress_callback) => ({
  model: await SamModel.from_pretrained('Xenova/slimsam-77-uniform', { ...Q, progress_callback }),
  proc: await SamProcessor.from_pretrained('Xenova/slimsam-77-uniform'),
}));
const looker = () => load('reading pictures', async (progress_callback) => ({
  model: await CLIPVisionModelWithProjection.from_pretrained('Xenova/clip-vit-base-patch32', { ...Q, progress_callback }),
  proc: await CLIPImageProcessor.from_pretrained('Xenova/clip-vit-base-patch32'),
}));
const namer = () => load('reading names', (progress_callback) => pipeline('token-classification', 'Xenova/bert-base-NER', { ...Q, progress_callback }));
const embedder = () => load('matching biographies', (progress_callback) => pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { ...Q, progress_callback }));

let words; // label prompts, embedded ahead of time by data-build/embed.mjs
export const setLabels = (l) => { words = l; };

const iou = (a, b) => {
  const w = Math.min(a.xmax, b.xmax) - Math.max(a.xmin, b.xmin), h = Math.min(a.ymax, b.ymax) - Math.max(a.ymin, b.ymin);
  if (w <= 0 || h <= 0) return 0;
  const A = (r) => (r.xmax - r.xmin) * (r.ymax - r.ymin);
  return (w * h) / Math.min(A(a), A(b));
};

/** Outline of whatever sits in a box. Coordinates are 0..1 of the image. */
export async function cutOut(img, box) {
  const { model, proc } = await cutter();
  // A bare box makes SAM return the background of a portrait, so it gets points
  // where a body is: head, chest, middle, and both shoulders if the figure is wide.
  const bw = box.xmax - box.xmin, bh = box.ymax - box.ymin;
  const at = (x, y) => [box.xmin + bw * x, box.ymin + bh * y];
  const spine = [at(0.5, 0.3), at(0.5, 0.55), at(0.5, 0.8)];
  const area = bw * bh, pad = 3; let w, h;
  const trace = async (pts) => {
    const inputs = await proc(img, { input_points: [[pts]] });
    inputs.input_labels = new Tensor('int64', BigInt64Array.from(pts, () => 1n), [1, 1, pts.length]);
    const out = await model(inputs);
    const all = (await proc.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes))[0];
    [, , h, w] = all.dims; const m = new Uint8Array(w * h); let on = 0; // the first mask is the whole object
    for (let y = Math.max(0, Math.floor(box.ymin - pad)); y < Math.min(h, box.ymax + pad); y++) {
      for (let x = Math.max(0, Math.floor(box.xmin - pad)); x < Math.min(w, box.xmax + pad); x++) if (all.data[y * w + x]) { m[y * w + x] = 1; on++; }
    }
    return { m, part: on / area };
  };
  let got = bw / bh > 0.55 ? await trace([...spine, at(0.2, 0.88), at(0.8, 0.88)]) : await trace(spine);
  // A mask that fills the box has swallowed the background.
  if (got.part > 0.78) { const again = await trace(spine); if (again.part > 0.15 && again.part < got.part) got = again; }
  const tidy = got.part > 0.12 ? clean(got.m, w, h) : null;
  if (!tidy) return [[[box.xmin, box.ymin], [box.xmax, box.ymin], [box.xmax, box.ymax], [box.xmin, box.ymax]].map(([x, y]) => [x / w, y / h])];
  const r = Math.max(1, Math.round(Math.min(w, h) * 0.008));
  return outlines(grow(tidy, w, h, r), w, h, Math.max(1, w / 400)).map((l) => l.map(([x, y]) => [+(x / w).toFixed(4), +(y / h).toFixed(4)]));
}

/** How is this person shown? Returns probabilities, including "not a person". */
export async function depiction(img, box) {
  const { model, proc } = await looker();
  const bw = box.xmax - box.xmin, bh = box.ymax - box.ymin;
  const crop = await img.clone().crop([
    Math.max(0, Math.floor(box.xmin - bw * 0.05)), Math.max(0, Math.floor(box.ymin - bh * 0.05)),
    Math.min(img.width - 1, Math.ceil(box.xmax + bw * 0.05)), Math.min(img.height - 1, Math.ceil(box.ymax + bh * 0.05))]);
  const { image_embeds } = await model(await proc(crop));
  const v = image_embeds.data; const n = Math.hypot(...v);
  const p = { M: 0, F: 0, X: 0 }; let sum = 0;
  const e = words.map(({ as, v: t }) => { let d = 0; for (let i = 0; i < t.length; i++) d += t[i] * v[i]; return [as, Math.exp((100 * d) / n - 20)]; });
  for (const [as, x] of e) { p[as] += x; sum += x; }
  for (const k in p) p[k] = +(p[k] / sum).toFixed(3);
  return p;
}

export const LABEL_AT = 0.8; // below this the picture stays "unclear"

export function labelFrom(p, smallSide, sure = true) {
  // The two picture models can disagree on whether this is a person at all. If the
  // detector was sure, keep them, but claim nothing about how they are shown.
  if (p.X > 0.6) return sure ? 'U' : 'X';
  const m = p.M / (p.M + p.F || 1);
  if (smallSide < 48) return 'U'; // too few pixels to say anything about anyone
  return m >= LABEL_AT ? 'M' : m <= 1 - LABEL_AT ? 'F' : 'U';
}

export async function findPeople(img) {
  const det = await detector();
  const found = (await det(img, { threshold: 0.7 })).filter((d) => d.label === 'person').sort((a, b) => b.score - a.score);
  const kept = [];
  for (const d of found) if (!kept.some((k) => iou(k.box, d.box) > 0.85)) kept.push(d);
  const out = [];
  // Galaxies reach 95% as a lone "person", so one on its own has to beat that.
  // In a photo that already holds a sure person, a second one is less surprising.
  const company = kept.some((d) => d.score >= 0.97);
  for (const d of kept.slice(0, 24)) {
    const b = d.box; b.xmin = Math.max(0, b.xmin); b.ymin = Math.max(0, b.ymin); b.xmax = Math.min(img.width, b.xmax); b.ymax = Math.min(img.height, b.ymax);
    const small = Math.min(b.xmax - b.xmin, b.ymax - b.ymin);
    if (small < 10) continue;
    const p = await depiction(img, b);
    const g = labelFrom(p, small, d.score >= 0.97 || (company && d.score >= 0.9));
    if (g === 'X') continue;
    out.push({ box: [b.xmin / img.width, b.ymin / img.height, b.xmax / img.width, b.ymax / img.height].map((v) => +v.toFixed(4)), score: +d.score.toFixed(3), p, g, loops: await cutOut(img, b) });
  }
  return out;
}

/** Person spans in text, with character positions. */
export async function spotNames(text) {
  const ner = await namer(); const out = [];
  const parts = text.match(/[^.!?]{1,700}(?:[.!?]+\s*|$)|[^.!?]{700}/g) || [];
  // Only sentences with two capitalised words in a row can hold a full name.
  const maybe = /(?:^|[^.\w])[A-Z][a-z]+\s+(?:[A-Z]\.\s*)?[A-Z][a-z]+/;
  let at = 0, buf = '', from = 0;
  const flush = async () => {
    const toks = await ner(buf, { ignore_labels: ['O'] });
    let pos = 0, cur = null;
    for (const t of toks) {
      const piece = t.word.replace(/^##/, ''); const i = buf.indexOf(piece, pos);
      if (i < 0) continue; 
      if (/PER/.test(t.entity) && t.score > 0.7) {
        const joined = cur && (i - cur.end <= 2) && (t.word.startsWith('##') || !/^B/.test(t.entity) || i === cur.end);
        if (joined) cur.end = i + piece.length;
        else { if (cur) out.push(cur); cur = { start: i, end: i + piece.length, from }; }
      }
      pos = i + piece.length;
    }
    if (cur) out.push(cur);
    buf = '';
  };
  for (const s of parts) {
    if (buf && (buf.length + s.length > 900 || !maybe.test(s))) await flush();
    if (maybe.test(s)) { if (!buf) from = at; buf += s; }
    at += s.length;
  }
  if (buf) await flush();
  return out.map(({ start, end, from: f }) => ({ start: start + f, end: end + f }));
}

export async function embed(texts) {
  const run = await embedder(); const all = [];
  for (let i = 0; i < texts.length; i += 16) all.push(...(await run(texts.slice(i, i + 16), { pooling: 'mean', normalize: true })).tolist());
  return all;
}

export const toImage = (data, w, h) => new RawImage(new Uint8ClampedArray(data), w, h, 4).rgb();
