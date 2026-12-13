// Reads a PDF: the text with positions, and where the pictures sit.
import * as pdfjs from 'pdfjs-dist';

const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

export async function openPdf(data) {
  return pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
}

/** Text of a page as one string, plus a lookup from character range to boxes (page units, y down). */
export async function readText(page) {
  const vp = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  let text = ''; const runs = []; let last = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    if (it.str) {
      const m = mul(vp.transform, it.transform);
      const size = Math.hypot(m[2], m[3]) || it.height;
      const x = m[4], y = m[5] - size * 0.8;
      if (last && !/\s$/.test(text)) {
        const gap = x - (last.x + last.w);
        const sameLine = Math.abs(y - last.y) < size * 0.5;
        if (!sameLine || gap > size * 0.18) text += ' ';
      }
      // A word hyphenated over a line end reads as one word.
      const run = { start: text.length, x, y, w: it.width, h: size, str: it.str };
      text += it.str; runs.push(run); last = run;
    }
    if (it.hasEOL && !/\s$/.test(text)) text += ' ';
  }
  return { text, runs, width: vp.width, height: vp.height };
}

let meter;
function widths(str, upto) {
  if (!meter) { const c = new OffscreenCanvas(8, 8); meter = c.getContext('2d'); meter.font = '20px sans-serif'; }
  const all = meter.measureText(str).width || 1;
  return meter.measureText(str.slice(0, upto)).width / all;
}

export function boxesFor(runs, start, end) {
  const out = [];
  for (const r of runs) {
    const a = Math.max(start, r.start), b = Math.min(end, r.start + r.str.length);
    if (a >= b) continue;
    const x0 = widths(r.str, a - r.start), x1 = widths(r.str, b - r.start);
    out.push([r.x + r.w * x0, r.y, r.w * (x1 - x0), r.h]);
  }
  return out;
}

/**
 * Letter widths are only estimated, so move each edge of a word box to the
 * nearest gap between words that is really there on the drawn page.
 */
export function snapToGaps(canvas, [x, y, w, h], scale) {
  const reach = Math.max(4, h * 0.75), x0 = Math.max(0, Math.round((x - reach) * scale)), x1 = Math.min(canvas.width, Math.round((x + w + reach) * scale));
  const y0 = Math.max(0, Math.round(y * scale)), H = Math.max(2, Math.round(h * scale)), W = x1 - x0; if (W < 4) return [x, y, w, h];
  const d = canvas.getContext('2d').getImageData(x0, y0, W, H).data; const empty = new Uint8Array(W);
  for (let i = 0; i < W; i++) {
    let lo = 255, hi = 0;
    for (let j = 0; j < H; j++) { const k = (j * W + i) * 4, v = d[k] * 0.3 + d[k + 1] * 0.6 + d[k + 2] * 0.1; if (v < lo) lo = v; if (v > hi) hi = v; }
    empty[i] = hi - lo < 46 ? 1 : 0;
  }
  const gaps = []; const min = Math.max(2, h * 0.13 * scale);
  for (let i = 0; i < W; i++) if (empty[i]) { let j = i; while (j < W && empty[j]) j++; if (j - i >= min || i === 0 || j === W) gaps.push([i, j]); i = j; }
  const near = (t) => { let g = null, best = 1e9; for (const q of gaps) { const c = Math.max(q[0] - t, t - q[1], 0); if (c < best) { best = c; g = q; } } return best <= reach * scale ? g : null; };
  const a = near((x * scale) - x0), b = near(((x + w) * scale) - x0);
  if (!a || !b || a === b) return [x, y, w, h];
  const left = (x0 + a[1]) / scale - 0.5, right = (x0 + b[0]) / scale + 0.5;
  return right - left > w * 0.5 ? [left, y, right - left, h] : [x, y, w, h];
}

/** Boxes of the pictures on a page, in page units with y down. */
export async function findFigures(page) {
  const vp = page.getViewport({ scale: 1 });
  const { fnArray, argsArray } = await page.getOperatorList();
  const O = pdfjs.OPS; let ctm = vp.transform; const stack = [], out = [];
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i], a = argsArray[i];
    if (f === O.save) stack.push(ctm);
    else if (f === O.restore) ctm = stack.pop() || ctm;
    else if (f === O.transform) ctm = mul(ctm, a);
    else if (f === O.paintFormXObjectBegin) { stack.push(ctm); if (a[0]) ctm = mul(ctm, a[0]); }
    else if (f === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) {
      const xs = [ctm[4], ctm[4] + ctm[0], ctm[4] + ctm[2], ctm[4] + ctm[0] + ctm[2]];
      const ys = [ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]];
      const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(vp.width, Math.max(...xs));
      const y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(vp.height, Math.max(...ys));
      if (x1 - x0 > 45 && y1 - y0 > 45) out.push([x0, y0, x1 - x0, y1 - y0]);
    }
  }
  // A scanned page is one picture: everything on it is a candidate.
  return out;
}

export async function renderPage(page, scale) {
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvas: c, canvasContext: c.getContext('2d', { willReadFrequently: true }), viewport: vp }).promise;
  return c;
}
