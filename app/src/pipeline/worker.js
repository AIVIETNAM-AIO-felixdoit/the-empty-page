import * as models from './models.js';

models.onProgress((what, p) => {
  if (p.status === 'progress' && /onnx$/.test(p.file)) postMessage({ type: 'loading', what, loaded: p.loaded, total: p.total });
});
const jobs = {
  labels: async (l) => models.setLabels(l),
  people: async ({ data, w, h }) => models.findPeople(models.toImage(data, w, h)),
  cut: async ({ data, w, h, box }) => {
    const img = models.toImage(data, w, h); const b = { xmin: box[0] * w, ymin: box[1] * h, xmax: box[2] * w, ymax: box[3] * h };
    const p = await models.depiction(img, b);
    return { box, score: 1, p, g: models.labelFrom(p, Math.min(b.xmax - b.xmin, b.ymax - b.ymin)), loops: await models.cutOut(img, b) };
  },
  names: models.spotNames,
  embed: models.embed,
};
let line = Promise.resolve();
onmessage = ({ data: { id, job, arg } }) => {
  line = line.then(async () => {
    try { postMessage({ id, result: await jobs[job](arg) }); } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  });
};
