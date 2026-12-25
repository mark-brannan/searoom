// Screenshot goldens (#102). Dark colour scheme, 1280 and 360 px wide.
//   node scripts/goldens.mjs update [baseUrl]   rewrite screenshots/goldens/
//   node scripts/goldens.mjs check  [baseUrl]   compare; exit 1 if any shot
//                                               differs by more than 0.1% of pixels
// `check` writes actual and diff images to goldens-out/ (CI uploads them).
// Comparison runs in the browser on a canvas, so no image dependency is added.

import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

const mode = process.argv[2] ?? 'check';
const base = process.argv[3] ?? 'http://localhost:4173/searoom/';
const goldenDir = 'screenshots/goldens';
const outDir = 'goldens-out';
const MAX_DIFF_FRACTION = 0.001; // 0.1% of pixels
const MAX_HEIGHT = 3000; // px; enough for every sandbox state at 360 px
const CHANNEL_TOLERANCE = 16; // per-channel delta below this is anti-aliasing noise

const states = [
  ['sandbox', '#/sandbox'],
  ['identify', '#/identify'],
  ['quiz', '#/quiz'],
  ['quiz-reverse', '#/quiz?dir=reverse'],
  ['rules', '#/rules'],
  ['sound', '#/sound'],
  // the due deck's first card, with the jurisdiction, rule and vessel filters
  ['flashcards', '#/flashcards'],
  // a Rule 21 light definition: the arc drawn from above over its words. The
  // two lights that sort before the masthead light are put out of the queue
  // (box 5, due far off), so the masthead light is the card on top.
  [
    'flashcards-light',
    '#/flashcards',
    {
      seed: {
        'searoom.flashcards.v1': {
          'light:all_round|definition-to-term': { box: 5, due: 999999 },
          'light:flashing|definition-to-term': { box: 5, due: 999999 },
        },
      },
      select: { 'select >> nth=1': '21' },
    },
  ],
  ['sandbox-power-60m', '#/sandbox?p=power&a=none&pos=underway&mw=1&len=60'],
  ['sandbox-trawler', '#/sandbox?p=power&a=trawling&pos=underway&mw=0&len=30'],
  // a tug towing two barges over 200 m (#90): three masthead lights on her,
  // sidelights and a sternlight on each barge
  [
    'sandbox-tow',
    '#/sandbox?p=power&a=towing&pos=underway&mw=1&len=30&tow=250' +
      '&b=a.being_towed-pos.underway-len.60-rig.line' +
      '&b=a.being_towed-pos.underway-len.60-rig.line',
  ],
  // a seaplane on the water (#90): the power-driven display, and Rule 31
  // among the rules that fired
  [
    'sandbox-seaplane',
    '#/sandbox?p=power&a=none&pos=underway&mw=1&len=11&sea=1',
  ],
  // by day (#85): her day shapes on the daylight ground, her lights hidden.
  // The anchored sloop's ball, and the trawler's two cones apexes together.
  ['sandbox-day-anchored', '#/sandbox?p=sail&a=none&pos=anchored&len=12&nc=1&t=day'],
  ['sandbox-day-trawler', '#/sandbox/trawler?t=day'],
  // Encounters (#91): two ships crossing, own ship seeing the red sidelight
  // of one on her starboard bow; and two yachts on opposite tacks
  ['encounters', '#/encounters'],
  ['encounters-sail', '#/encounters/sail-opposite-tacks'],
];
// The pseudo-locale (en-XA, #114: every string accented and ~40% longer) is
// measured, not shot: at each width no page may scroll sideways or clip text,
// so a layout a longer translation would break fails here first.
const measured = [
  'sandbox',
  'identify',
  'quiz',
  'flashcards',
  'rules',
  'sound',
  'encounters',
  'vessels',
].map((m) => [`pseudo-${m}`, `#/${m}?loc=en-XA`]);
// the longer of Identify's two Arrangement options, once it is the one shown
measured.push([
  'pseudo-identify-vertical',
  '#/identify?loc=en-XA',
  { select: { 'select >> nth=1': 'vertical' } },
]);
// Vessels (#114): a card per traced mesh at its fixed pose (theta 300, tilt 12;
// no randomness), each shot as its own golden, `vessels-<id>-<width>`. The
// page is taller than MAX_HEIGHT, and a card per file keeps a new vessel from
// moving the others.
states.push(['vessels', '#/vessels', { cards: '.vessel-card' }]);
const widths = [
  [1280, 900],
  [360, 740],
];

mkdirSync(mode === 'update' ? goldenDir : outDir, { recursive: true });

const browser = await chromium.launch();
async function newContext() {
  const context = await browser.newContext({
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  });
  // The first-run intro (#108) would cover the page; mark it seen.
  await context.addInitScript(() => {
    localStorage.setItem('searoom.introSeen', '1');
  });
  // the opening mesh is random (searoom#174); pin it to the hull's first variant
  await context.addInitScript(() => {
    Math.random = () => 0;
  });
  return context;
}
const context = await newContext();
const page = await context.newPage();
const cmp = await context.newPage();
// the measured pages get a context of their own, so nothing they store or draw
// reaches a shot (searoom#287)
const chk = await (await newContext()).newPage();

// What is cut off on the page, one line each: the page itself scrolling
// sideways; a select past its panel or too narrow for the option it shows;
// text past the edge of a box that hides overflow (a line clamp included);
// SVG text outside its drawing.
function clipping() {
  const out = [];
  const over = document.documentElement.scrollWidth - window.innerWidth;
  if (over > 0) out.push(`page is ${over}px wider than the viewport`);
  const label = (el) =>
    `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} "${el.textContent.trim().slice(0, 50)}"`;
  for (const el of document.querySelectorAll('select')) {
    if (!el.getClientRects().length) continue;
    const panel = el.closest('.panel');
    if (panel) {
      const edge =
        panel.getBoundingClientRect().right -
        parseFloat(getComputedStyle(panel).paddingRight);
      const past = el.getBoundingClientRect().right - edge;
      if (past > 1) out.push(`${Math.ceil(past)}px past its panel: ${label(el)}`);
    }
    const free = el.cloneNode(true);
    free.style.cssText =
      'position:absolute;visibility:hidden;width:max-content;max-width:none';
    // only the shown option: the open list is not clipped to the select's box
    for (const o of [...free.options]) if (o.index !== el.selectedIndex) o.remove();
    el.parentNode.append(free);
    const short = free.getBoundingClientRect().width - el.getBoundingClientRect().width;
    free.remove();
    if (short > 1) out.push(`${Math.ceil(short)}px short: ${label(el.options[el.selectedIndex])}`);
  }
  for (const el of document.querySelectorAll('body *')) {
    // 1px boxes are the visually-hidden text for screen readers
    if (el.clientWidth <= 1 || !el.textContent.trim()) continue;
    const { overflowX, overflowY } = getComputedStyle(el);
    const hides = (v) => v === 'hidden' || v === 'clip';
    const x = hides(overflowX) ? el.scrollWidth - el.clientWidth : 0;
    const y = hides(overflowY) ? el.scrollHeight - el.clientHeight : 0;
    if (Math.max(x, y) > 1) out.push(`${x}px across, ${y}px down cut: ${label(el)}`);
  }
  for (const el of document.querySelectorAll('svg text')) {
    const t = el.getBoundingClientRect();
    const box = el.ownerSVGElement.getBoundingClientRect();
    if (!t.width) continue;
    const cut = Math.max(box.left - t.left, t.right - box.right);
    if (cut > 1) out.push(`${Math.ceil(cut)}px outside its svg: ${label(el)}`);
  }
  return out;
}

// Returns { fraction, diffPng (base64) } for two PNG buffers.
async function compare(goldenPng, actualPng) {
  return cmp.evaluate(
    async ([g, a, tol]) => {
      const load = (b64) =>
        new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = 'data:image/png;base64,' + b64;
        });
      const [gi, ai] = await Promise.all([load(g), load(a)]);
      const w = Math.max(gi.width, ai.width);
      const h = Math.max(gi.height, ai.height);
      const px = (im) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0);
        return x.getImageData(0, 0, w, h);
      };
      const gd = px(gi);
      const ad = px(ai);
      const out = new ImageData(w, h);
      let bad = 0;
      for (let i = 0; i < gd.data.length; i += 4) {
        const d = Math.max(
          Math.abs(gd.data[i] - ad.data[i]),
          Math.abs(gd.data[i + 1] - ad.data[i + 1]),
          Math.abs(gd.data[i + 2] - ad.data[i + 2]),
        );
        const sizeMiss = gi.width !== ai.width || gi.height !== ai.height;
        if (d > tol || sizeMiss) {
          bad++;
          out.data.set([255, 0, 64, 255], i);
        } else {
          const v = ad.data[i] * 0.3;
          out.data.set([v, ad.data[i + 1] * 0.3, ad.data[i + 2] * 0.3, 255], i);
        }
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').putImageData(out, 0, 0);
      return {
        fraction: bad / (w * h),
        diffPng: c.toDataURL('image/png').split(',')[1],
      };
    },
    [
      goldenPng.toString('base64'),
      actualPng.toString('base64'),
      CHANNEL_TOLERANCE,
    ],
  );
}

// The page is ready to shoot when its mode has loaded (no `.mode-loading`
// line), every 3D view on it has its canvas and no
// loading stand-in over it (nav-wright shows `.scene-3d-loading` until the
// mesh is in the scene), the fonts are in, and the page height has held for
// ten frames. A fixed wait shot a slow mesh half-loaded at 360 px (a run on a PR
// that touched no Vessels code); this waits a slow render out instead. A
// mesh that never loads still fails, at the timeout, not as a wrong picture.
async function ready(page) {
  await page.waitForFunction(
    () =>
      document.querySelector('.footer') &&
      !document.querySelector('.mode-loading') &&
      [...document.querySelectorAll('.scene-3d-stack')].every(
        (s) => s.querySelector('canvas') && !s.querySelector('.scene-3d-loading'),
      ),
    undefined,
    { timeout: 30000 },
  );
  // layout settled: the page's height unchanged over 10 frames in a row
  await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    let last = -1;
    for (let same = 0, n = 0; same < 10; n++) {
      if (n > 1800) throw new Error('layout never settled: page height kept changing');
      await frame();
      const h = document.documentElement.scrollHeight;
      same = h === last ? same + 1 : 0;
      last = h;
    }
  });
}

let failed = 0;
let clipped = 0;
let seeded = false;
for (const [w, h] of widths) {
  await page.setViewportSize({ width: w, height: h });
  await chk.setViewportSize({ width: w, height: h });
  for (const [name, hash, setup] of measured) {
    await chk.goto(base + hash, { waitUntil: 'networkidle' });
    for (const [sel, value] of Object.entries(setup?.select ?? {}))
      await chk.selectOption(sel, value);
    await ready(chk);
    const found = await chk.evaluate(clipping);
    for (const line of found) console.log(`CLIPPED ${name}-${w}: ${line}`);
    if (found.length) clipped++;
    else console.log(`ok   ${name}-${w} nothing clipped`);
  }
  for (const [name, hash, setup] of states) {
    const file = `${name}-${w}.png`;
    await page.goto(base + hash, { waitUntil: 'networkidle' });
    // a state may seed localStorage (then the page is loaded again to read it)
    // and pick select values; the next state starts from what was there before
    if (setup?.seed || seeded) {
      await page.evaluate((seed) => {
        for (const k of ['searoom.flashcards.v1']) localStorage.removeItem(k);
        for (const [k, v] of Object.entries(seed ?? {}))
          localStorage.setItem(k, JSON.stringify(v));
      }, setup?.seed ?? null);
      await page.reload({ waitUntil: 'networkidle' });
    }
    seeded = Boolean(setup?.seed);
    for (const [sel, value] of Object.entries(setup?.select ?? {}))
      await page.selectOption(sel, value);
    await ready(page);
    // Past the viewport: at 360 px the first screen holds only the fact
    // record, so a viewport shot never sees the vessel drawing or the
    // displays. Clipped to the viewport width and MAX_HEIGHT so a long page
    // (the rules list) stays a reviewable PNG. A `cards` state is shot one
    // element at a time instead.
    const shots = [];
    if (setup?.cards) {
      const cards = page.locator(setup.cards);
      for (let i = 0; i < (await cards.count()); i++) {
        const card = cards.nth(i);
        const id = await card.getAttribute('id');
        shots.push([`${name}-${id}-${w}.png`, await card.screenshot()]);
      }
    } else {
      const height = await page.evaluate(
        () => document.documentElement.scrollHeight,
      );
      shots.push([
        file,
        await page.screenshot({
          fullPage: true,
          clip: { x: 0, y: 0, width: w, height: Math.min(height, MAX_HEIGHT) },
        }),
      ]);
    }
    for (const [file, shot] of shots) {
      if (mode === 'update') {
        writeFileSync(`${goldenDir}/${file}`, shot);
        console.log('wrote', file);
        continue;
      }
      writeFileSync(`${outDir}/${file}`, shot);
      if (!existsSync(`${goldenDir}/${file}`)) {
        console.log('MISSING', file);
        failed++;
        continue;
      }
      const { fraction, diffPng } = await compare(
        readFileSync(`${goldenDir}/${file}`),
        shot,
      );
      const pct = (fraction * 100).toFixed(3);
      if (fraction > MAX_DIFF_FRACTION) {
        writeFileSync(`${outDir}/diff-${file}`, Buffer.from(diffPng, 'base64'));
        console.log(`FAIL ${file} ${pct}% differs`);
        failed++;
      } else {
        console.log(`ok   ${file} ${pct}%`);
      }
    }
  }
}

await browser.close();
if (failed || clipped) {
  console.error(
    `${failed} golden(s) over ${MAX_DIFF_FRACTION * 100}%, ${clipped} pseudo page(s) with clipped content`,
  );
  process.exit(1);
}
