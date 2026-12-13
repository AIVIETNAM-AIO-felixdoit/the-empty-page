// Cuts each biography into short pieces and embeds them, stored as int8.
// Usage: node embed_women.mjs women_raw.json ../app/public/data
import fs from 'node:fs'; import { env } from '../app/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
import { splitSentences } from '../app/src/pipeline/suggest.js';
import { embed } from '../app/src/pipeline/models.js';
env.cacheDir = process.env.MODEL_CACHE || './.cache';
const [src, out] = process.argv.slice(2);
const raw = JSON.parse(fs.readFileSync(src)); const women = [], texts = [];
for (const r of raw) {
  const s = splitSentences(r.text.replace(/\s*\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '')).filter((x) => x.length > 30);
  const parts = [];
  for (let i = 0; i < s.length && parts.length < 6; i += 2) parts.push(s.slice(i, i + 2).join(' ').slice(0, 520));
  if (!parts.length) continue;
  women.push({ id: r.id, name: r.name, title: r.title, desc: r.desc, b: r.b, d: r.d, links: r.links, img: r.img, chunks: [texts.length, parts.length], parts });
  texts.push(...parts);
}
console.log(women.length, 'women', texts.length, 'pieces'); const bank = new Int8Array(texts.length * 384); const N = 64;
for (let i = 0; i < texts.length; i += N) {
  (await embed(texts.slice(i, i + N))).forEach((v, k) => v.forEach((x, j) => { bank[(i + k) * 384 + j] = Math.round(x * 127 * 1); }));
  if (i % 1280 === 0) console.log(i);
}
fs.writeFileSync(`${out}/women.json`, JSON.stringify(women)); fs.writeFileSync(`${out}/women.bin`, bank);
