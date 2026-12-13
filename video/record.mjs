// Records the real app one frame at a time: timers and animations are stepped by
// hand, so the footage is smooth however busy the machine is.
// node video/record.mjs   (needs `npm run dev -- --port 5199` in app/)
import { chromium } from '../app/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const B = new URL('./build/', import.meta.url); fs.mkdirSync(B, { recursive: true });
const W = 1680, H = 1050, FPS = 30, DT = 1000 / FPS;
const browser = await chromium.launch({ channel: 'chrome' });
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=2100:1312:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '15', '-preset', 'veryfast', '-g', '15', new URL('demo.mp4', B).pathname.slice(1).replace(/%20/g, ' ')], { stdio: ['pipe', 'inherit', 'inherit'] });
let frame = 0; const marks = {}; const mark = (k) => { marks[k] = +(frame / FPS).toFixed(2); console.log(k, marks[k]); };

async function session(chapter) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.25 });
  await page.goto(`http://localhost:5199/?chapter=${chapter}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 120000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const c = document.createElement('div'); c.id = 'cur'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;width:30px;height:30px';
    c.innerHTML = '<svg width="30" height="30" viewBox="0 0 22 22"><path d="M3 2l15 8-6.500 1.600L8.600 18z" fill="#14211d" stroke="#fff" stroke-width="1.600" stroke-linejoin="round"/></svg>';
    c.popover = 'manual'; c.style.border = 0; c.style.background = 'none'; c.style.margin = 0; c.style.padding = 0; document.body.append(c); c.showPopover();
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 3}px)`; }, true);
    window.__step = (dt) => { for (const a of document.getAnimations()) {
      if (a.__t == null) { a.pause(); a.__t = Number(a.currentTime) || 0; }
      a.__t += dt; const end = a.effect.getComputedTiming().endTime; if (a.__t >= end) a.finish(); else a.currentTime = a.__t;
    } };
  });
  await page.clock.install();
  const s = { page, x: 900, y: 560 };
  s.tick = async (n = 1) => { for (let i = 0; i < n; i++) {
    await page.clock.runFor(DT); await page.evaluate((d) => window.__step(d), DT);
    const buf = await page.screenshot({ type: 'jpeg', quality: 93, animations: 'allow', caret: 'initial' });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); frame++;
  } };
  s.hold = (sec) => s.tick(Math.round(sec * FPS));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  s.move = async (x, y, sec = 0.8) => { const n = Math.round(sec * FPS), a = s.x, b = s.y; for (let i = 1; i <= n; i++) { const e = ease(i / n); await page.mouse.move(a + (x - a) * e, b + (y - b) * e); await s.tick(); } s.x = x; s.y = y; };
  s.to = async (loc, sec, fx = 0.5, fy = 0.5) => { const b = await loc.boundingBox(); await s.move(b.x + b.width * fx, b.y + b.height * fy, sec); };
  s.click = async () => { await page.mouse.down(); await s.tick(2); await page.mouse.up(); await s.tick(); };
  s.press = async (loc, sec, fx, fy) => { await s.to(loc, sec, fx, fy); await s.tick(3); await s.click(); };
  s.scroll = async (sel, to, sec) => { const from = await page.evaluate((q) => document.querySelector(q).scrollTop, sel); const n = Math.round(sec * FPS); for (let i = 1; i <= n; i++) { await page.evaluate(([q, v]) => { document.querySelector(q).scrollTop = v; }, [sel, from + (to - from) * ease(i / n)]); await s.tick(); } };
  await page.mouse.move(s.x, s.y); return s;
}

// The Galaxies chapter
let s = await session('astronomy-galaxies'); let p = s.page;
mark('start'); await s.hold(0.4); await s.to(p.locator('#chapter'), 0.9); await s.hold(0.4); await s.to(p.locator('.open'), 0.9); await s.hold(0.6);
await s.to(p.locator('.sheet').nth(3), 0.9, 0.5, 0.3); await s.hold(0.3); await s.click();
mark('open'); await s.hold(0.6); await s.press(p.locator('.big .who.g-M').first(), 0.9, 0.6, 0.6); await s.hold(2.6); await s.press(p.locator('#fix .plain'), 0.8); await s.hold(0.4);
mark('cut'); await s.press(p.locator('#switch label').nth(1), 0.8); await s.move(1230, 420, 0.8); await s.hold(3.4);
mark('add'); await s.press(p.locator('[data-a=back]'), 0.7); await s.press(p.locator('#switch label').nth(2), 0.8); await s.hold(0.8);
await s.to(p.locator('.idea').first(), 0.9, 0.5, 0.55); await s.hold(2.2); await s.press(p.locator('.idea .quote').first(), 0.8); await s.hold(0.5); await s.scroll('.mat', 220, 1.2); await s.hold(1.2);
await p.close();

// The Nuclear Chemistry chapter
s = await session('chemistry-nuclear'); p = s.page;
await p.evaluate(() => { window.__app.setMode('add', false); document.querySelector('.mat').scrollTop = 0; }); await p.clock.runFor(4000); await p.evaluate(() => window.__step(9000));
mark('chem'); await s.hold(0.4);
const y = await p.evaluate(() => document.querySelectorAll('.sheet')[25].offsetTop - 160);
await s.scroll('.mat', y, 1.8); await s.press(p.locator('.sheet').nth(25), 0.8, 0.4, 0.5); await s.hold(0.4);
const ny = await p.evaluate(() => { const n = document.querySelector('.big .note'), m = document.querySelector('.mat'); return Math.max(0, n.getBoundingClientRect().top - m.getBoundingClientRect().top - 260); });
await s.scroll('.mat', ny, 1.0); await s.to(p.locator('.big .note').first(), 0.8, 0.2, 0.8); await s.hold(2.4);
mark('quote'); const ly = await p.evaluate(() => { const a = [...document.querySelectorAll('.idea')].find((q) => /Noddack/.test(q.textContent)), l = document.querySelector('.ledger'); return a.getBoundingClientRect().top - l.getBoundingClientRect().top - 60; });
await s.scroll('.ledger', ly, 1.4); const card = p.locator('.idea', { hasText: 'Ida Noddack' });
await s.to(card.locator('.bio'), 0.7); await s.hold(0.8); await s.to(card.locator('.quote'), 0.6); await s.hold(0.8);
await s.press(card.locator('.foot button'), 0.6); await s.hold(0.7); await s.press(card.locator('.foot button'), 0.2); await s.hold(0.3);
await s.scroll('.ledger', 99999, 0.8); await s.to(p.locator('.go'), 0.6); await s.hold(1.0);
await p.evaluate(() => { window.__app.openPage(23); window.__app.setMode('cut', false); }); await p.clock.runFor(4000); await p.evaluate(() => window.__step(9000));
const fy = await p.evaluate(() => { const n = document.querySelector('.big .who.g-U'), m = document.querySelector('.mat'); return Math.max(0, n.getBoundingClientRect().top - m.getBoundingClientRect().top - 330); });
await p.evaluate((v) => { document.querySelector('.mat').scrollTop = v; }, fy);
mark('fix'); await s.hold(0.4); await s.press(p.locator('.big .who.g-U').first(), 0.9, 0.5, 0.6); await s.hold(1.1); await s.press(p.locator('#fix button[value=F]'), 0.8); await s.move(s.x + 260, s.y + 40, 0.7); await s.hold(1.8);
mark('end'); await p.close(); await browser.close();
ff.stdin.end(); await new Promise((r) => ff.on('close', r));
fs.writeFileSync(new URL('demo-marks.json', B), JSON.stringify(marks)); console.log('frames', frame);
