// Runs the same picture code the app uses over a folder of figure crops.
import fs from 'node:fs'; import path from 'node:path';
import { env, RawImage } from '../app/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
env.cacheDir = process.env.MODEL_CACHE || './.cache';
const m = await import('../app/src/pipeline/models.js');
m.setLabels(JSON.parse(fs.readFileSync(new URL('../app/public/data/labels.json', import.meta.url))));
const [dir, only, out] = process.argv.slice(2); const all = {};
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.png') && new RegExp(only || '.').test(f))) {
  const img = (await RawImage.read(path.join(dir, f))).rgb(); const r = await m.findPeople(img); all[f] = r;
  for (const x of r) console.log(f, x.g, x.score, JSON.stringify(x.p), x.loops.length + ' loops', x.loops.flat().length + ' pts');
}
if (out) fs.writeFileSync(out, JSON.stringify(all));
