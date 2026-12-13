// One page lying on the cutting mat. Knows how to cut people out and put them back.
import { SCALE } from '../pipeline/analyse.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const svg = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
export const pathOf = (loops) => loops.map((l) => `M${l.map((p) => p.join(' ')).join('L')}Z`).join('');

export class Sheet {
  constructor(canvas, no, w, h) {
    this.original = canvas; this.no = no; this.w = w; this.h = h; this.cut = false; this.timers = [];
    this.el = document.createElement('button'); this.el.className = 'sheet'; this.el.type = 'button';
    this.el.setAttribute('aria-label', `Page ${no + 1}`); this.el.style.aspectRatio = `${w} / ${h}`;
    this.paper = document.createElement('canvas'); this.paper.width = canvas.width; this.paper.height = canvas.height; this.paper.className = 'paper';
    this.marks = svg('svg', { viewBox: `0 0 ${w} ${h}`, class: 'marks' });
    this.air = document.createElement('div'); this.air.className = 'air';
    this.el.append(this.paper, this.marks, this.air); this.restore();
  }
  restore() { const c = this.paper.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, this.paper.width, this.paper.height); c.drawImage(this.original, 0, 0); }
  setData(d) { this.data = d; this.draw(); }

  /** Shapes to cut: people as outlines, words as slits. */
  shapes(g) {
    const d = this.data; if (!d) return [];
    return [
      ...d.people.filter((p) => p.g === g).map((p) => ({ path: pathOf(p.loops), box: p.box, big: true })),
      ...d.words.filter((q) => q.g === g).flatMap((q) => q.boxes.map(([x, y, w, h]) => { const b = [x - 0.8, y - 1, w + 1.6, h + 3]; return { path: `M${b[0]} ${b[1]}h${b[2]}v${b[3]}h${-b[2]}Z`, box: b }; })),
    ];
  }
  draw() {
    this.marks.replaceChildren(); const d = this.data; if (!d) return;
    for (const q of d.words) if (q.g === 'F') for (const [x, y, w, h] of q.boxes) this.marks.append(svg('rect', { x: x - 1, y: y - 1, width: w + 2, height: h + 3, class: 'hi' }));
    d.people.forEach((p, i) => {
      const a = svg('path', { d: pathOf(p.loops), class: `who g-${p.g}`, 'data-i': i }); this.marks.append(a);
    });
  }
  takeOut(shape) { const c = this.paper.getContext('2d'); c.save(); c.scale(SCALE, SCALE); c.globalCompositeOperation = 'destination-out'; c.fill(new Path2D(shape.path)); c.restore(); }
  fall(shape, delay) {
    const pad = 2, [x, y, w, h] = shape.big ? bounds(shape.path) : shape.box; const c = document.createElement('canvas');
    c.width = Math.ceil((w + pad * 2) * SCALE); c.height = Math.ceil((h + pad * 2) * SCALE); const k = c.getContext('2d');
    k.scale(SCALE, SCALE); k.translate(pad - x, pad - y); k.save(); k.clip(new Path2D(shape.path)); k.drawImage(this.original, 0, 0, this.w, this.h); k.restore();
    Object.assign(c.style, { left: `${((x - pad) / this.w) * 100}%`, top: `${((y - pad) / this.h) * 100}%`, width: `${((w + pad * 2) / this.w) * 100}%` });
    this.air.append(c); const side = Math.round(x * 3 + y * 7) % 2 ? 1 : -1; const drop = shape.big ? 140 : 320;
    const turn = side * (shape.big ? 16 : 40);
    const a = c.animate([
      { transform: 'none', filter: 'drop-shadow(0 0 0 rgb(0 0 0/0))', offset: 0 },
      { transform: `translateY(-5%) rotate(${turn * -0.12}deg) scale(1.05)`, filter: 'drop-shadow(0 8px 6px rgb(0 0 0/.4))', offset: 0.32, easing: 'cubic-bezier(.5,0,.8,.4)' },
      { transform: `translate(${side * 24}%, ${drop}%) rotate(${turn}deg) scale(1)`, filter: 'drop-shadow(0 14px 10px rgb(0 0 0/.3))', opacity: 1, offset: 0.85 },
      { transform: `translate(${side * 30}%, ${drop * 1.2}%) rotate(${turn * 1.2}deg)`, opacity: 0, offset: 1 }],
    { duration: shape.big ? 1900 : 1200, delay, fill: 'backwards' });
    a.onfinish = () => c.remove();
  }
  cutOut(start = 0) {
    this.stop(); this.cut = true; this.el.classList.add('is-cut'); const list = this.shapes('M'); let t = start;
    if (still()) { list.forEach((s) => this.takeOut(s)); return; }
    list.sort((a, b) => (b.big ? 1 : 0) - (a.big ? 1 : 0));
    const gap = Math.min(90, 1600 / Math.max(1, list.length));
    for (const s of list) { const at = t; this.timers.push(setTimeout(() => { this.takeOut(s); this.fall(s, 0); }, at)); t += s.big ? 380 : gap; }
  }
  cutNow() { this.stop(); this.cut = true; this.el.classList.add('is-cut'); this.restore(); this.shapes('M').forEach((s) => this.takeOut(s)); }
  stop() { this.timers.forEach(clearTimeout); this.timers = []; this.air.replaceChildren(); }
  putBack() { this.stop(); this.cut = false; this.el.classList.remove('is-cut'); this.restore(); }
  refresh() { this.draw(); const was = this.cut; this.stop(); this.restore(); if (was) this.shapes('M').forEach((s) => this.takeOut(s)); }
}
function bounds(path) {
  const n = path.match(/-?[\d.]+/g).map(Number); let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let i = 0; i < n.length; i += 2) { a = Math.min(a, n[i]); c = Math.max(c, n[i]); b = Math.min(b, n[i + 1]); d = Math.max(d, n[i + 1]); }
  return [a, b, c - a, d - b];
}
