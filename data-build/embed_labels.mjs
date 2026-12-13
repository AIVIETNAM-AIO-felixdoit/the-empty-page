// Embeds the label prompts for the picture model, so the app never has to
// download the text half of CLIP.
import { CLIPTextModelWithProjection, AutoTokenizer, env } from '../app/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
import fs from 'node:fs';
env.cacheDir = process.env.MODEL_CACHE || './.cache';
const prompts = {
  M: ['a photo of a man', 'a portrait painting of a man', 'a photo of a boy', 'a black and white photo of a man', 'a drawing of a man'],
  F: ['a photo of a woman', 'a portrait painting of a woman', 'a photo of a girl', 'a black and white photo of a woman', 'a drawing of a woman'],
  X: ['a diagram', 'a galaxy', 'a medical scan of a body', 'a machine', 'an explosion cloud', 'a telescope', 'a photo of an animal', 'a table of symbols'],
};
const tok = await AutoTokenizer.from_pretrained('Xenova/clip-vit-base-patch32');
const model = await CLIPTextModelWithProjection.from_pretrained('Xenova/clip-vit-base-patch32', { dtype: 'q8' });
const out = [];
for (const [as, list] of Object.entries(prompts)) for (const t of list) {
  const v = [...(await model(await tok([t], { padding: true, truncation: true }))).text_embeds.data]; const n = Math.hypot(...v);
  out.push({ as, t, v: v.map((x) => +(x / n).toFixed(5)) });
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
console.log(out.length, 'labels');
