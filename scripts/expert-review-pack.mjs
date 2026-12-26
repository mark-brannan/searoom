// Print the expert review pack (searoom #124) to one PDF: every page of the
// web pack at /searoom/review/, one entry to a sheet, as the reviewer would
// see it on screen. The web pack is the source; this is its paper copy.
//
//   npm run build && npm run preview          # or npm run dev
//   node scripts/expert-review-pack.mjs http://localhost:4173/searoom/
//
// Output (gitignored, under out/): expert-review-pack/expert-review-pack.pdf,
// and one PNG per page beside it.
//
// The 3D view is WebGL, and a browser keeps only a handful of WebGL contexts
// alive at once, so the pack cannot print as one long page: each entry is
// screenshotted on its own, and the PDF is a page of each screenshot.

import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.argv[2] ?? 'http://localhost:4173/searoom/').replace(/\/?$/, '/');
const outDir = process.argv[3] ?? resolve(root, 'out/expert-review-pack');
const only = process.env.ONLY; // a substring of the hash, to print a few pages
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  viewport: { width: 1200, height: 900 },
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${base}review/#/`, { waitUntil: 'networkidle' });
await page.waitForSelector('[data-review-ready="index"]');
let hashes = await page.$$eval('[data-review-page]', (as) =>
  as.map((a) => a.getAttribute('data-review-page')),
);
if (only) hashes = hashes.filter((h) => h.includes(only));
await page.screenshot({ path: `${outDir}/000-index.png`, fullPage: true });

const shots = ['000-index.png'];
for (const [i, hash] of hashes.entries()) {
  // one page that fails is reported at the end; the rest still print
  try {
    await page.goto(`${base}review/${hash}`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`[data-review-ready="${hash}"]`);
    // the 3D view loads its mesh after first paint
    await page
      .waitForFunction(
        () =>
          [...document.querySelectorAll('.scene-3d-stack')].every(
            (s) => s.querySelector('canvas') && !s.querySelector('.scene-3d-loading'),
          ),
        null,
        { timeout: 10000 },
      )
      .catch(() => errors.push(`${hash}: the 3D view was still loading`));
    await page.waitForTimeout(300);
    const file = `${String(i + 1).padStart(3, '0')}-${hash.slice(2).replace(/[^\w.-]+/g, '_')}.png`;
    await page.screenshot({ path: `${outDir}/${file}`, fullPage: true });
    shots.push(file);
    console.log(`${file}`);
  } catch (e) {
    errors.push(`${hash}: ${e.message}`);
  }
}

// One sheet per screenshot, scaled to fit, in a page the browser prints.
const sheets = shots
  .map((f) => {
    const data = readFileSync(`${outDir}/${f}`).toString('base64');
    return `<section><img src="data:image/png;base64,${data}" alt="${f}"></section>`;
  })
  .join('\n');
await page.setContent(
  `<!doctype html><meta charset="utf-8"><style>
    @page { size: A4; margin: 8mm; }
    body { margin: 0; }
    section { break-after: page; height: 281mm; display: flex; align-items: flex-start; justify-content: center; }
    img { max-width: 100%; max-height: 100%; object-fit: contain; }
  </style>${sheets}`,
  { waitUntil: 'load' },
);
const pdf = `${outDir}/expert-review-pack.pdf`;
await page.pdf({ path: pdf, format: 'A4', printBackground: true });
await browser.close();

writeFileSync(`${outDir}/pages.txt`, hashes.map((h) => `${base}review/${h}`).join('\n') + '\n');
console.log(`\n${hashes.length} pages -> ${pdf}`);
if (errors.length) {
  console.error(`page errors:\n${errors.join('\n')}`);
  process.exit(1);
}
