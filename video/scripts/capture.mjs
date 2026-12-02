// capture.mjs — real page captures for the promo (video-shotcraft stage 4).
// Adapted from video-shotcraft assets/scripts/capture-template.mjs: same three
// outputs (2x full-page textures, element cutouts, layout.json with page-space
// boxes), driven through the dashboard's scripted demo run (?demo=completed)
// so the content is the fixed, public demo data — no keys, no live data.
//
//   1. start the stack (http://localhost:8000) or `npm run dev` in frontend/
//   2. node scripts/capture.mjs [BASE]
//
// Reduced motion is emulated, so every state is captured settled (highlights
// lit, heights final) instead of mid-animation.
import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? 'http://localhost:8000';
const OUT = path.resolve(HERE, '../public/textures');
const LAYOUT = path.resolve(HERE, '../src/layout.json');
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({ headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.goto(`${BASE}/?demo=completed`, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));

// The demo-scenario picker is a developer aid, not product UI: hide it.
await page.evaluate(() => {
  for (const el of document.querySelectorAll('fieldset')) {
    if (el.querySelector('legend')?.textContent?.startsWith('Demo data')) el.style.display = 'none';
  }
});
await settle();

/** Page-space box {x,y,w,h} of the first (or every) match. */
const boxOf = (selector, all = false) =>
  page.evaluate(
    (sel, all) => {
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const els = [...document.querySelectorAll(sel)];
      return all ? els.map(box) : els[0] ? box(els[0]) : null;
    },
    selector,
    all,
  );

const pageH = () => page.evaluate(() => document.documentElement.scrollHeight);

async function shotFull(name) {
  await page.screenshot({ path: path.join(OUT, `${name}-full.png`), fullPage: true });
  console.log('full', name);
}
async function cutout(name, selector, { omitBackground = false, index = 0 } = {}) {
  const els = await page.$$(selector);
  const el = els[index];
  if (!el) throw new Error(`no element for ${name}: ${selector}`);
  await el.screenshot({ path: path.join(OUT, `${name}.png`), omitBackground });
  console.log('cut', name);
}

const layout = {};

// ---------------------------------------------------------------- 1. idle
await page.evaluate(() => scrollTo(0, 0));
await settle();
await shotFull('idle');
layout.idle = {
  pageH: await pageH(),
  hero: await boxOf('#ask'),
  textarea: await boxOf('textarea:not([aria-hidden])'),
  askButton: await boxOf('button[type=submit]'),
  example: await boxOf('#ask button[type=button]'),
  pipeline: await boxOf('#ask figure'),
  sidebar: await boxOf('aside'),
};
await cutout('pipeline-idle', '#ask figure');

// The textarea's typography, for typing the question over the empty box.
layout.textareaStyle = await page.evaluate(() => {
  const s = getComputedStyle(document.querySelector('textarea:not([aria-hidden])'));
  return { font: s.font, padding: s.padding, lineHeight: s.lineHeight, color: s.color, fontSize: s.fontSize };
});

// ---------------------------------------------------------------- 2. ask
const example = await page.$('#ask button[type=button]');
await example.click(); // reduced motion: the question is filled at once
await settle(400);
layout.question = await page.evaluate(() => document.querySelector('textarea:not([aria-hidden])').value);
await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
await settle(300);
await shotFull('typed');
layout.typed = {
  pageH: await pageH(),
  hero: await boxOf('#ask'),
  textarea: await boxOf('textarea:not([aria-hidden])'),
  askButton: await boxOf('button[type=submit]'),
};
await cutout('hero-typed', '#ask');
await page.click('button[type=submit]');

// Planning: the run header is up and the question is read (instant under reduced motion).
await page.waitForSelector('section[aria-label="Current run"] .q-seg');
await settle(900);
await page.evaluate(() => scrollTo(0, 0));
await shotFull('planning');
layout.planning = {
  pageH: await pageH(),
  runHeader: await boxOf('section[aria-label="Current run"]'),
  pipeline: await boxOf('#ask figure'),
};
await cutout('pipeline-planning', '#ask figure');

// ---------------------------------------------------------------- 3. agents working
// A quiet window of the scripted run (about 1.2 s): research has finished its three
// searches, the developer has two tools done and two running. Nothing changes until
// the C++ run finishes, so measuring and the screenshot show the same instant.
await page.waitForFunction(
  () =>
    document.querySelectorAll('#lane-research ol > li').length === 3 &&
    !document.querySelector('#lane-research ol .spinner') &&
    document.querySelectorAll('#lane-developer ol > li').length === 4,
  { timeout: 30000, polling: 50 },
);
await settle(350); // let the "current tool" line finish its change
await page.evaluate(() => scrollTo(0, 0));
layout.agents = {
  lanes: await boxOf('section[id^=lane-]', true),
  researchRows: await boxOf('#lane-research ol > li', true),
  developerRows: await boxOf('#lane-developer ol > li', true),
  pipeline: await boxOf('#ask figure'),
  stats: await boxOf('#stats'),
  pageH: await pageH(),
};
await shotFull('agents');

// ---------------------------------------------------------------- 4. done
await page.waitForSelector('#answer .answer-prose', { timeout: 60000 });
await settle(1800);
await page.evaluate(() => scrollTo(0, 0));
await shotFull('done');

const q = 'section[aria-label="Current run"]';
layout.done = {
  pageH: await pageH(),
  hero: await boxOf('#ask'),
  pipeline: await boxOf('#ask figure'),
  runHeader: await boxOf(q),
  question: await boxOf(`${q} p.q-lit`),
  legend: await boxOf(`${q} ul`),
  workflow: await boxOf('ol[aria-label="Workflow"]'),
  stats: await boxOf('#stats'),
  tiles: await boxOf('#stats dl > div', true),
  statCards: await boxOf('#stats > div:last-child > div', true),
  toolRows: await boxOf('#stats ul li', true),
  answer: await boxOf('#answer'),
  answerBody: await boxOf('#answer .answer-prose'),
  answerBlocks: await boxOf('#answer .answer-prose > *', true),
  sourcesList: await boxOf('#answer ul'),
  sources: await boxOf('#answer ul > li', true),
  lanes: await boxOf('section[id^=lane-]', true),
  researchRows: await boxOf('#lane-research ol > li', true),
  developerRows: await boxOf('#lane-developer ol > li', true),
};

// Each highlighted part of the question: its kind and the page-space rects of its line fragments.
layout.questionParts = await page.evaluate((q) => {
  return [...document.querySelectorAll(`${q} p.q-lit .q-seg`)].map((el) => ({
    kind: [...el.classList].find((c) => c.startsWith('q-') && c !== 'q-seg')?.slice(2),
    text: el.textContent,
    rects: [...el.getClientRects()].map((r) => ({ x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) })),
  }));
}, q);

// Cutouts of the done state
await cutout('question-lit', `${q} p.q-lit`);
await page.evaluate((q) => {
  const p = document.querySelector(`${q} p.q-lit`);
  p.classList.remove('q-lit');
  p.dataset.unlit = '1';
}, q);
await settle(200);
await cutout('question-unlit', `${q} p[data-unlit]`);
await page.evaluate((q) => document.querySelector(`${q} p[data-unlit]`).classList.add('q-lit'), q);
await settle(200);
await cutout('legend', `${q} ul`, { omitBackground: true });
await cutout('workflow', 'ol[aria-label="Workflow"]', { omitBackground: true });
await cutout('pipeline-done', '#ask figure');
await cutout('stats', '#stats');
for (let i = 0; i < 8; i++) await cutout(`tile${i + 1}`, '#stats dl > div', { index: i });
await cutout('card-agents', '#stats > div:last-child > div', { index: 0 });
await cutout('card-tooltime', '#stats > div:last-child > div', { index: 1 });
await cutout('answer', '#answer');
await cutout('lane-research', '#lane-research');
await cutout('lane-developer', '#lane-developer');

const researchRows = (await page.$$('#lane-research ol > li')).length;
const developerRows = (await page.$$('#lane-developer ol > li')).length;
for (let i = 0; i < researchRows; i++) await cutout(`row-research-${i + 1}`, '#lane-research ol > li', { index: i });
for (let i = 0; i < developerRows; i++) await cutout(`row-developer-${i + 1}`, '#lane-developer ol > li', { index: i });
for (let i = 0; i < layout.done.sources.length; i++) await cutout(`source-${i + 1}`, '#answer ul > li', { index: i });

// Artifacts by name (the front faces for the flip cards)
layout.artifacts = {};
const ARTIFACTS = { 'cpp-output': 'C++ program output', 'python-output': 'Python output', 'query-table': 'Query result', 'page-text': 'Page text' };
for (const [name, title] of Object.entries(ARTIFACTS)) {
  const handle = await page.evaluateHandle((title) => {
    const head = [...document.querySelectorAll('#lane-developer p[title]')].find((p) => p.getAttribute('title').startsWith(title));
    return head?.closest('div.rounded-lg') ?? null;
  }, title);
  const el = handle.asElement();
  if (!el) throw new Error(`artifact not found: ${title}`);
  await el.screenshot({ path: path.join(OUT, `artifact-${name}.png`) });
  const r = await el.boundingBox();
  layout.artifacts[name] = { w: Math.round(r.width), h: Math.round(r.height) };
  console.log('cut artifact', name);
}

// Backplates: the same panels with their rows / prose hidden (layout kept), for drop-in shots.
await page.evaluate(() => {
  for (const li of document.querySelectorAll('section[id^=lane-] ol > li')) li.style.visibility = 'hidden';
});
await settle(200);
await cutout('lane-research-empty', '#lane-research');
await cutout('lane-developer-empty', '#lane-developer');
await page.evaluate(() => {
  for (const li of document.querySelectorAll('section[id^=lane-] ol > li')) li.style.visibility = '';
  for (const el of document.querySelectorAll('#answer .answer-prose > *, #answer ul > li')) el.style.visibility = 'hidden';
});
await settle(200);
await cutout('answer-empty', '#answer');
await page.evaluate(() => {
  for (const el of document.querySelectorAll('#answer .answer-prose > *, #answer ul > li')) el.style.visibility = '';
});

// Panel-relative boxes (cutout coordinates) for overlays inside a cutout.
const rel = (inner, outer) => inner.map((b) => ({ x: b.x - outer.x, y: b.y - outer.y, w: b.w, h: b.h }));
layout.done.researchRowsRel = rel(layout.done.researchRows, layout.done.lanes[0]);
layout.done.developerRowsRel = rel(layout.done.developerRows, layout.done.lanes[1]);
layout.done.answerBlocksRel = rel(layout.done.answerBlocks, layout.done.answer);
layout.done.sourcesRel = rel(layout.done.sources, layout.done.answer);
layout.done.tilesRel = rel(layout.done.tiles, layout.done.stats);
layout.done.questionPartsRel = layout.questionParts.map((p) => ({ ...p, rects: rel(p.rects, layout.done.question) }));

fs.writeFileSync(LAYOUT, JSON.stringify(layout, null, 2));
console.log('layout ->', LAYOUT);
await browser.close();
