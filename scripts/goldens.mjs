// Screenshot goldens (#102): one shot per screen, dark, 360 px wide.
//   node scripts/goldens.mjs update [baseUrl]   rewrite screenshots/goldens/
//   node scripts/goldens.mjs check  [baseUrl]   report how each shot compares
// `check` is a report, never a gate: it prints a table, adds it to the run
// summary and exits 0, whether a shot differs or could not be taken. Actual and
// diff images go to goldens-out/ (CI uploads them).
// Comparison runs in the browser on a canvas, so no image dependency is added.

import { chromium } from 'playwright';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
} from 'node:fs';

const mode = process.argv[2] ?? 'check';
const base = process.argv[3] ?? 'http://localhost:4173/searoom/';
const goldenDir = 'screenshots/goldens';
const outDir = 'goldens-out';
const MAX_DIFF_FRACTION = 0.001; // 0.1% of pixels
const MAX_HEIGHT = 3000; // px; enough for every sandbox state at 360 px
const CHANNEL_TOLERANCE = 16; // per-channel delta below this is anti-aliasing noise

// one per screen; the default state of each
const states = [
  ['sandbox', '#/sandbox'],
  ['identify', '#/identify'],
  ['quiz', '#/quiz'],
  ['rules', '#/rules'],
  ['sound', '#/sound'],
  ['flashcards', '#/flashcards'],
  ['encounters', '#/encounters'],
  // the crossing played out (#96): own ship ordered to 060 at 2:00, shot at
  // 2:30 half way through her turn, the CPA opening; the fourth field is the
  // inputs to fill, in order
  [
    'encounters-helm',
    '#/encounters/crossing-starboard',
    undefined,
    [
      ['#encounter-time', '120'],
      ['#helm-course', '60'],
      ['#encounter-time', '150'],
    ],
  ],
  // taller than MAX_HEIGHT: room for every card, longest vessel last
  ['vessels', '#/vessels', 8000],
];
const [width, height] = [360, 740];

mkdirSync(mode === 'update' ? goldenDir : outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  deviceScaleFactor: 1,
  viewport: { width, height },
});
// The first-run intro (#108) would cover the page; mark it seen.
await context.addInitScript(() => {
  localStorage.setItem('searoom.introSeen', '1');
});
// the opening mesh is random (searoom#174); pin it to the hull's first variant
await context.addInitScript(() => { Math.random = () => 0; });
const page = await context.newPage();
const cmp = await context.newPage();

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

// Loads a screen and returns its shot. Past the viewport: at 360 px the first
// screen holds only the fact record, so a viewport shot never sees the vessel
// drawing or the displays. Clipped to MAX_HEIGHT so a long page (the rules
// list) stays a reviewable PNG.
async function shoot(hash, maxHeight = MAX_HEIGHT, fill = []) {
  await page.goto(base + hash, { waitUntil: 'networkidle' });
  // inputs filled in order: a run's time, then a helm order, then time
  for (const [sel, value] of fill) await page.fill(sel, value);
  await ready(page);
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  return page.screenshot({
    fullPage: true,
    clip: { x: 0, y: 0, width, height: Math.min(full, maxHeight) },
  });
}

// written line by line, so a run cut off part way still shows what it reached
const summary = mode !== 'update' && process.env.GITHUB_STEP_SUMMARY;
const say = (line) => summary && appendFileSync(summary, `${line}\n`);
say('## Goldens\n\n| shot | result |\n|---|---|');

let off = 0;
for (const [name, hash, maxHeight, fill] of states) {
  const file = `${name}-${width}.png`;
  let result;
  try {
    const shot = await shoot(hash, maxHeight, fill);
    if (mode === 'update') {
      writeFileSync(`${goldenDir}/${file}`, shot);
      console.log('wrote', file);
      continue;
    }
    writeFileSync(`${outDir}/${file}`, shot);
    if (!existsSync(`${goldenDir}/${file}`)) {
      result = 'no golden';
      off++;
    } else {
      const { fraction, diffPng } = await compare(
        readFileSync(`${goldenDir}/${file}`),
        shot,
      );
      const pct = `${(fraction * 100).toFixed(3)}%`;
      if (fraction > MAX_DIFF_FRACTION) {
        writeFileSync(`${outDir}/diff-${file}`, Buffer.from(diffPng, 'base64'));
        result = `differs, ${pct} of pixels`;
        off++;
      } else {
        result = `same, ${pct}`;
      }
    }
  } catch (error) {
    // a new screenshot that cannot be written is an error for `update`
    if (mode === 'update') throw error;
    result = `not compared: ${error.message.split('\n')[0]}`;
    off++;
  }
  console.log(`${file} ${result}`);
  say(`| ${file} | ${result.replaceAll('|', '/')} |`);
}

await browser.close();
if (mode !== 'update') {
  const head = off
    ? `${off} of ${states.length} screens differ from their goldens or were not compared. This does not fail the check; the renders are in the \`goldens-out\` artifact.`
    : `All ${states.length} screens match their goldens.`;
  say(`\n${head}`);
}
