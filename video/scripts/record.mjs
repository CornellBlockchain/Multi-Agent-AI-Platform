// record.mjs — frame-exact footage of the live dashboard (not a screen
// recording). The page runs on a virtual clock: setTimeout/setInterval,
// requestAnimationFrame, performance.now and Date are replaced before any page
// script loads, Motion is pushed onto its JS (rAF) path by removing
// Element.prototype.animate, and CSS animations/transitions are paused and
// seeked to the virtual time. Each video frame advances the clock by exactly
// 1/FPS s and takes a 2x screenshot of one page region, so motion is smooth
// and identical on every run, however slow the capture is.
//
// The scripted take mirrors the film: idle → click the example (the product
// types it) → Ask → the demo run plays to the answer. Events are logged in
// frames to out/clips/<name>.json so shots can line up with them.
//
// With --track <selector>, x,y are offsets from that element's top-left, measured
// every frame, so the footage stays locked on it while the page reflows above it.
//
//   node scripts/record.mjs <name> <x,y,w,h page CSS px> [BASE] [--seconds N] [--track <selector>] [--scale 2|3]
import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args.splice(i, 2)[1] : d; };
const SECONDS = Number(opt('seconds', '30'));
const TRACK = opt('track', null);
const SCALE = Number(opt('scale', '2')); // device pixel ratio of the footage
const FPS = 30;
const [NAME, REGION, BASE = 'http://localhost:4173'] = args;
if (!NAME || !REGION) throw new Error('usage: node scripts/record.mjs <name> <x,y,w,h> [BASE] [--seconds N]');
const [rx, ry, rw, rh] = REGION.split(',').map(Number);
const FRAMES_DIR = path.resolve(HERE, `../out/clips/${NAME}-frames`);
const OUT_MP4 = path.resolve(HERE, `../public/clips/${NAME}.mp4`);
const OUT_LOG = path.resolve(HERE, `../public/clips/${NAME}.json`);
fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
fs.mkdirSync(FRAMES_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });

// Runs in the page before any of its scripts.
const CLOCK = () => {
  const realSetTimeout = window.setTimeout.bind(window);
  const RealDate = Date;
  const base = RealDate.now();
  let now = 0;
  let seq = 1;
  const timers = new Map();
  const rafs = new Map();
  delete Element.prototype.animate; // Motion: use the rAF path, which this clock drives
  window.setTimeout = (cb, ms = 0, ...a) => { const id = seq++; timers.set(id, { due: now + Math.max(0, Number(ms) || 0), cb, a, every: 0 }); return id; };
  window.setInterval = (cb, ms = 0, ...a) => { const id = seq++; const every = Math.max(1, Number(ms) || 0); timers.set(id, { due: now + every, cb, a, every }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (cb) => { const id = seq++; rafs.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  performance.now = () => now;
  class VDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(base + now); else super(...a); }
    static now() { return base + now; }
  }
  window.Date = VDate;
  const flush = () => new Promise((r) => realSetTimeout(r, 0));
  window.__vt = {
    now: () => now,
    async advance(ms) {
      const target = now + ms;
      for (let guard = 0; guard < 500; guard++) {
        let next = null;
        for (const [id, t] of timers) if (t.due <= target && (!next || t.due < next[1].due)) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        now = Math.max(now, t.due);
        if (t.every) t.due += t.every; else timers.delete(id);
        try { t.cb(...t.a); } catch (e) { console.error(e); }
        await flush(); // let promise chains and React commits catch up at this instant
      }
      now = target;
      const due = [...rafs.values()];
      rafs.clear();
      for (const cb of due) { try { cb(now); } catch (e) { console.error(e); } }
      await flush();
      await flush();
      for (const a of document.getAnimations()) {
        if (a.__vt0 === undefined) { a.__vt0 = now - (a.currentTime ?? 0); a.pause(); }
        a.currentTime = now - a.__vt0;
      }
    },
  };
};

const browser = await puppeteer.launch({ headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: SCALE });
await page.evaluateOnNewDocument(CLOCK);
await page.goto(`${BASE}/?demo=completed`, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => {
  for (const el of document.querySelectorAll('fieldset')) {
    if (el.querySelector('legend')?.textContent?.startsWith('Demo data')) el.style.display = 'none';
  }
});

const log = { fps: FPS, scale: SCALE, region: { x: rx, y: ry, w: rw, h: rh }, track: TRACK, anchors: [], events: {} };
const mark = (k, f) => { if (log.events[k] === undefined) { log.events[k] = f; console.log(`  ${k} @ ${f}`); } };
const total = Math.round(SECONDS * FPS);
let typedAt = null;
for (let f = 0; f < total; f++) {
  if (f === 15) { await page.click('#ask button[type=button]'); mark('exampleClick', f); }
  if (f > 15 && typedAt === null) {
    const done = await page.evaluate(() => {
      const ta = document.querySelector('textarea:not([aria-hidden])');
      return !!ta && ta.value.length > 200 && ta.value.trim().endsWith('README.');
    });
    if (done) { typedAt = f; mark('typed', f); }
  }
  if (typedAt !== null && f === typedAt + 20) {
    await page.click('button[type=submit]');
    await page.mouse.move(4, 4);
    mark('ask', f);
  }
  if (log.events.ask !== undefined) {
    const st = await page.evaluate(() => ({
      header: !!document.querySelector('section[aria-label="Current run"]'),
      rows: document.querySelectorAll('section[id^=lane-] ol > li').length,
      answer: !!document.querySelector('#answer .answer-prose'),
    }));
    if (st.header) mark('runHeader', f);
    if (st.rows > 0) mark('firstRow', f);
    if (st.answer) mark('answer', f);
  }
  let ax = 0, ay = 0;
  if (TRACK) {
    const a = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY, h: r.height };
    }, TRACK);
    if (a) { ax = a.x; ay = a.y; }
    log.anchors.push([Math.round(ax), Math.round(ay), Math.round(a?.h ?? 0)]); // x, y, live height of the tracked element
  }
  await page.screenshot({ path: path.join(FRAMES_DIR, `${String(f).padStart(5, '0')}.png`), clip: { x: ax + rx, y: ay + ry, width: rw, height: rh }, captureBeyondViewport: true });
  await page.evaluate((ms) => window.__vt.advance(ms), 1000 / FPS);
  if (f % 60 === 0) process.stdout.write(`frame ${f}/${total}\r`);
}
await browser.close();
log.frames = total;
fs.writeFileSync(OUT_LOG, JSON.stringify(log, null, 1) + '\n');

const enc = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(FRAMES_DIR, '%05d.png'),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-movflags', '+faststart', OUT_MP4], { stdio: 'inherit' });
if (enc.status !== 0) throw new Error('ffmpeg failed');
console.log(`\n${path.relative(process.cwd(), OUT_MP4)}: ${total} frames, events ${JSON.stringify(log.events)}`);
