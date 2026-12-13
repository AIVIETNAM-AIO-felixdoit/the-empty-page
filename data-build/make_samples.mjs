// Opens each sample in Chrome, runs the real analysis and saves the result.
// Usage: node make_samples.mjs <key...>   (needs `npm run dev -- --port 5199`)
import { chromium } from '../app/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const browser = await chromium.launch({ channel: 'chrome' });
for (const k of process.argv.slice(2)) {
  const p = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  p.on('pageerror', (e) => console.log('page error:', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
  const t = Date.now(); const secs = () => `${Math.round((Date.now() - t) / 1000)}s`;
  await p.goto(`http://localhost:5199/?live&chapter=${k}`);
  const tick = setInterval(async () => { try { console.log(k, secs(), (await p.locator('#status').innerText()).trim()); } catch { /* page closing */ } }, 20000);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 1500000 }); clearInterval(tick);
  const r = await p.evaluate(() => window.__result);
  if (!r) { console.log(k, 'failed:', await p.locator('#status').innerText()); continue; }
  fs.writeFileSync(new URL(`../app/public/samples/${k}.json`, import.meta.url), JSON.stringify(r));
  console.log(k, 'saved', secs(), r.pages.flatMap((x) => x.people).map((x) => x.g + x.via[0]).join(' '));
  await p.close();
}
await browser.close();
