// Click-through verification of a deployed (or previewed) build — the
// fixture spot-checks from the acceptance bar, run against the real DOM.
// Usage: node scripts/verify-live.mjs [baseUrl] [resultFile]
// resultFile gets the outcome the site's footer shows (src/data/liveCheck.ts).

import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4173/searoom/';
const resultFile = process.argv[3];
let failures = 0;
let finished = false;
const checks = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  checks.push({ name, ok: Boolean(ok) });
  if (!ok) failures++;
};
// On exit, not at the end: a script that throws half way still reports.
if (resultFile)
  process.on('exit', () => {
    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
    const run = GITHUB_RUN_ID
      ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
      : base;
    const checked = new Date().toISOString();
    writeFileSync(
      resultFile,
      JSON.stringify({ checked, run, finished, checks }),
    );
  });
// A Playwright call that may time out: keep the error so the failing check
// can say why, rather than swallow it.
const attempt = (promise) =>
  promise.then(
    (value) => ({ value, error: '' }),
    (e) => ({ value: null, error: String(e?.message ?? e).split('\n')[0] }),
  );

const browser = await chromium.launch();
const context = await browser.newContext({ colorScheme: 'dark' });
// The first-run intro (#108) would cover the page; mark it seen.
await context.addInitScript(() => {
  localStorage.setItem('searoom.introSeen', '1');
});
// the opening mesh is random (searoom#174); pin it to the hull's first variant
await context.addInitScript(() => { Math.random = () => 0; });
const page = await context.newPage();
// Each mode is a chunk of its own, and an idle network does not mean it has
// drawn: wait past the hash change, then for the loading line and the flat
// stand-in for the 3D view to go. A page that never gets there fails the
// checks that read it.
const open = async (url) => {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  await attempt(
    page.waitForFunction(
      () =>
        document.querySelector('.footer') &&
        !document.querySelector('.mode-loading, .scene-3d-loading'),
      null,
      { timeout: 15000 },
    ),
  );
};

// 1. the 12 m sloop: exactly three lawful displays
await open(`${base}#/sandbox?p=sail&a=none&pos=underway&mw=1&len=12`);
const chips = page.locator('.chips [role="radio"]');
check('sloop shows 3 display chips', (await chips.count()) === 3);
check(
  'elimination names the tricolor exclusion',
  (await page
    .locator('.elim', { hasText: 'never be shown together' })
    .count()) > 0,
);

// 2. crossing 50 m changes the masthead answer
await open(`${base}#/sandbox?p=power&a=none&pos=underway&mw=1&len=49`);
const additions49 = await page
  .locator('.chip.addition', { hasText: '23(a)(ii)' })
  .count();
await open(`${base}#/sandbox?p=power&a=none&pos=underway&mw=1&len=55`);
const additions55 = await page
  .locator('.chip.addition', { hasText: '23(a)(ii)' })
  .count();
check(
  'second masthead optional at 49 m, mandatory at 55 m',
  additions49 === 1 && additions55 === 0,
);

// 3. drifting trawler: identity lights stay, sidelights/sternlight go
// (the sightline marker is drawn in circles too, and is no light)
const countLights = async () =>
  page
    .locator(
      '.arcs-panel .plan-svg g:not(.plan-sightline) > circle:nth-child(3)',
    )
    .count();
await open(`${base}#/sandbox?p=power&a=trawling&pos=underway&mw=1&len=30`);
const making = await countLights();
await open(`${base}#/sandbox?p=power&a=trawling&pos=underway&mw=0&len=30`);
const drifting = await countLights();
check(
  `trawler lights: ${making} making way -> ${drifting} drifting`,
  making === 5 && drifting === 2,
);

// 4. bearing view: tricolor shows exactly one light from port bow
await open(`${base}#/sandbox?p=sail&a=none&pos=underway&mw=1&len=12&view=model&th=300&d=1`);
const bearingLights = await page
  .locator('.scene-svg-black g > circle:nth-child(3)')
  .count();
check('tricolor from port bow shows exactly one light', bearingLights === 1);

// 5. locale switch changes strings, not the entry set (REQ-LANG-2)
const appliedIds = async () => {
  await page.locator('.drawer summary').click();
  const pre = await page.locator('.drawer pre').nth(1).textContent();
  return [...pre.matchAll(/"id": "([^"]+)"/g)].map((m) => m[1]).join(',');
};
await open(`${base}#/sandbox?p=sail&a=none&pos=underway&mw=1&len=12`);
const idsEn = await appliedIds();
const chipsEn = await chips.count();
await open(`${base}#/sandbox?p=sail&a=none&pos=underway&mw=1&len=12&loc=fi`);
const idsFi = await appliedIds();
const chipsFi = await chips.count();
const fiBanner = await page.locator('.draft-banner').count();
check(
  'locale switch: same entries, same display count',
  idsEn === idsFi && idsEn.length > 0 && chipsEn === chipsFi,
);
check('Finnish UI carries the draft banner', fiBanner === 1);

// 6. identify: white+red (order-blind) finds the fishing vessel — a
// pilot vessel never shows only these two, since some sector always
// carries a sidelight or sternlight
await open(`${base}#/identify`);
await page.locator('.color-btn').nth(0).click(); // white
await page.locator('.color-btn').nth(1).click(); // red
const candidates = await page.locator('.candidate').count();
const fishing = await page
  .locator('.candidate', { hasText: /fishing/i })
  .count();
check(
  `identify white+red: ${candidates} candidates incl. fishing vessel`,
  candidates >= 1 && fishing >= 1,
);

// 7. quiz: answer a question, get feedback with a citation
await open(`${base}#/quiz`);
await page.locator('.quiz-option').first().click();
const feedback = await page.locator('.quiz-feedback').textContent();
check('quiz feedback cites a rule', /\d/.test(feedback ?? ''));

// 8. rules deep link highlights the paragraph
await open(`${base}#/rules/${encodeURIComponent('27(a)(i)')}`);
await page
  .locator('[data-path="27(a)(i)"]')
  .first()
  .waitFor({ timeout: 5000 })
  .catch(() => {});
check(
  'rules deep link renders 27(a)(i)',
  (await page.locator('[data-path="27(a)(i)"]').count()) >= 1,
);
check(
  'known omissions panel lists gaps',
  (await page.locator('.entry .badge', { hasText: 'gap' }).count()) > 0,
);

// 9. signposts: EU CEVNI panel names its blocker
await open(`${base}#/sandbox?sp=eu-cevni`);
const cevni = await page.locator('.signpost-panel').textContent();
check(
  'EU CEVNI panel: largest delta + Q-3 by name',
  /largest delta/.test(cevni ?? '') && /Q-3/.test(cevni ?? ''),
);

// 10. the Sound mode lists signals from colregs' Part D data, each with its paragraph
await open(`${base}#/sound`);
await page
  .locator('.signal-row')
  .first()
  .waitFor({ timeout: 5000 })
  .catch(() => {});
const signalRows = await page.locator('.signal-row').count();
const signalCites = await page.locator('.signal-row .signal-cite').count();
check(
  'sound mode lists signals with their paragraphs',
  signalRows >= 1 && signalCites >= signalRows,
  `${signalRows} signals, ${signalCites} cites`,
);

// 11. anchored 6 m clear of channel: exemption shown, not silence
await open(`${base}#/sandbox?p=power&a=none&pos=anchored&len=6&nc=0`);
const exempted = await page.locator('.panel', { hasText: 'Exempted' }).count();
check('30(e) exemption is visible', exempted >= 1);

// 12. the social preview image named by og:image resolves to an image
await open(base);
const ogUrl = await page
  .locator('meta[property="og:image"]')
  .getAttribute('content');
const ogRes = ogUrl ? await context.request.get(ogUrl) : null;
check(
  'og:image resolves to an image',
  !!ogRes &&
    ogRes.ok() &&
    (ogRes.headers()['content-type'] ?? '').startsWith('image/'),
  ogUrl ?? 'no og:image tag',
);

// 13. corpus switch (REQ-LANG-2): the Finnish corpus quotes the same
// paragraph path in other words. A wait that times out fails the check
// below with its error in the detail.
const quoteOf = async (url) => {
  await open(url);
  const ruleText = page
    .locator('[data-path="27(a)(i)"] .rule-text:not(.fallback) > div')
    .first();
  const read = await attempt(
    ruleText.waitFor({ timeout: 5000 }).then(() => ruleText.textContent()),
  );
  return { text: read.value ?? '', error: read.error };
};
const rulePath = `#/rules/${encodeURIComponent('27(a)(i)')}`;
const quoteEn = await quoteOf(`${base}${rulePath}`);
const quoteFi = await quoteOf(
  `${base}${rulePath}?j=intl&cp=${encodeURIComponent('intl@1977.fi.finlex')}`,
);
check(
  'corpus switch: 27(a)(i) quoted in other words',
  quoteEn.text.length > 0 &&
    quoteFi.text.length > 0 &&
    quoteEn.text !== quoteFi.text,
  [
    quoteEn.error && `en: ${quoteEn.error}`,
    quoteFi.error && `fi: ${quoteFi.error}`,
    quoteEn.text && quoteEn.text === quoteFi.text && 'fi quote equals en',
  ]
    .filter(Boolean)
    .join('; '),
);

// 14. a preset boat: picking one from the gallery yields a verdict
await open(`${base}#/sandbox`);
const presetCards = page.locator('.preset-card');
const presetCount = await presetCards.count();
let presetPicked = false;
let presetError = '';
if (presetCount > 1) {
  const target = presetCards.nth(1);
  const clicked = await attempt(target.click({ timeout: 5000 }));
  const pressed = clicked.error
    ? clicked
    : await attempt(target.getAttribute('aria-checked'));
  presetPicked = pressed.value === 'true';
  presetError = pressed.error;
}
check(
  'preset boat: picking one selects it and a verdict (display chips) shows',
  presetPicked && (await chips.count()) >= 1,
  `${presetCount} presets, ${await chips.count()} chips${presetError ? `; ${presetError}` : ''}`,
);

// 15. the 3D view (the Sandbox default) draws a WebGL canvas
await open(`${base}#/sandbox?p=sail&a=none&pos=underway&mw=1&len=12`);
const canvas = page.locator('canvas').first();
const drawn = await attempt(
  canvas.waitFor({ timeout: 10000 }).then(() => canvas.boundingBox()),
);
const box = drawn.value;
check(
  '3D view loads a canvas',
  !!box && box.width > 100 && box.height > 100,
  box
    ? `${Math.round(box.width)}x${Math.round(box.height)}`
    : `no canvas${drawn.error ? `: ${drawn.error}` : ''}`,
);

// 16. by day the scene draws her shapes, not her lights: a trawler's two
// cones, a ball at anchor, and none of them by night
const drawnShapes = async (query) => {
  await open(`${base}#/sandbox?p=power&mw=1&len=30&${query}`);
  await page
    .locator('.arcs-panel .plan-svg')
    .waitFor({ timeout: 5000 })
    .catch(() => {});
  const shapes = await page
    .locator('.scene-main .day-shape')
    .evaluateAll((els) => els.map((el) => el.dataset.shape).sort());
  return { shapes: shapes.join(' '), lights: await countLights() };
};
const trawlDay = await drawnShapes('a=trawling&pos=underway&t=day');
const anchorDay = await drawnShapes('a=none&pos=anchored&t=day');
const trawlNight = await drawnShapes('a=trawling&pos=underway&t=night');
check(
  'day scene: a trawler shows two cones, a vessel at anchor a ball',
  trawlDay.shapes === 'shape:cone_down shape:cone_up' &&
    anchorDay.shapes === 'shape:ball',
  `${trawlDay.shapes || 'none'}; ${anchorDay.shapes || 'none'}`,
);
check(
  'day hides the lights, night hides the shapes',
  trawlDay.lights === 0 && trawlNight.lights > 0 && trawlNight.shapes === '',
  `${trawlDay.lights} lights by day, ${trawlNight.lights} by night`,
);

// 17. encounters: each preset's verdict names its Rule and both roles
for (const [preset, rule, self, other] of [
  ['crossing-starboard', '15', 'give-way', 'stand-on'],
  ['crossing-port', '15', 'stand-on', 'give-way'],
  ['overtaking', '13', 'give-way', 'stand-on'],
  ['power-sail', '18', 'give-way', 'stand-on'],
]) {
  await open(`${base}#/encounters/${preset}`);
  const verdict = page.locator('.roles-panel .verdict');
  const read = await attempt(verdict.textContent({ timeout: 5000 }));
  const seat = (who, role) =>
    page.locator(`.roles-panel dd[data-seat="${who}"] .${role}`).count();
  check(
    `encounter ${preset}: Rule ${rule}, own ship ${self}`,
    new RegExp(`Rule ${rule}\\b`).test(read.value ?? '') &&
      (await seat('self', self)) === 1 &&
      (await seat('other', other)) === 1,
    read.value ?? read.error,
  );
}

// 18. the encounter scene is drawn: the plan and the view from own ship
await open(`${base}#/encounters/crossing-starboard`);
const plan = await attempt(
  page.locator('.encounter-plan svg').first().waitFor({ timeout: 5000 }),
);
check(
  'encounter scene draws the plan and the view from own ship',
  !plan.error && (await page.locator('.encounter-bearing').count()) === 1,
  plan.error,
);

finished = true;
await browser.close();
console.log(failures === 0 ? '\nall checks passed' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
