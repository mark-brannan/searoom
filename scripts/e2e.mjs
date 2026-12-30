// CI end-to-end, a gate: the default Sandbox draws a dim 3D vessel; at 360
// and 1280 px every mode opens from the header nav and four interactions
// (length slider across 50 m, a display chip, an identify light, a quiz
// answer) each change the page; a fresh visitor's first minute meets the
// intro and each mode's empty state; under the long-text pseudo-locale no mode
// cuts off text (clipping.mjs). Chromium only, software WebGL so the 3D
// canvas draws headless; colorScheme is set to dark explicitly (the night
// theme is the app's identity).
// Usage: node scripts/e2e.mjs [baseUrl]   (serve the built dist first)

import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { canvasLight, MIN_SEEN_FRACTION, MAX_BRIGHT_FRACTION } from './canvas-light.mjs';
import { MEASURED, clipping } from './clipping.mjs';

const base = process.argv[2] ?? 'http://localhost:4173/searoom/';
let failures = 0;
const check = (name, ok) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) failures++;
};

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const context = await browser.newContext({ colorScheme: 'dark' });
// The first-run intro (#108) would cover the page; mark it seen.
await context.addInitScript(() => {
  localStorage.setItem('searoom.introSeen', '1');
});
// the opening mesh is random (searoom#174); pin it to the hull's first variant
await context.addInitScript(() => { Math.random = () => 0; });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(base, { waitUntil: 'networkidle' });
const tab = (name) => page.locator('.mode-nav .mode-tab', { hasText: name });

// The 3D vessel is the Sandbox's primary view, dim by default (refs #218):
// the default page draws a WebGL canvas whose vessel is seen and not bright.
// Seen and bright, and the bar they pass, are defined in canvas-light.mjs.
await page.goto(`${base}#/sandbox`, { waitUntil: 'networkidle' });
const sceneCanvas = page.locator('.scene-main canvas').first();
const hasCanvas = await sceneCanvas.waitFor({ timeout: 10000 }).then(() => true, () => false);
let light = { seen: 0, bright: 0 };
if (hasCanvas) {
  // the mesh streams in after the canvas mounts; give it a few frames
  for (let i = 0; i < 10 && light.seen <= MIN_SEEN_FRACTION; i++) {
    await page.waitForTimeout(500);
    light = await canvasLight(page, await sceneCanvas.screenshot());
  }
}
const pct = (f) => `${(f * 100).toFixed(2)}%`;
check(
  `Sandbox draws a dim 3D vessel (${hasCanvas ? `${pct(light.seen)} seen, need > ${pct(MIN_SEEN_FRACTION)}; ${pct(light.bright)} bright, need <= ${pct(MAX_BRIGHT_FRACTION)}` : 'no canvas'})`,
  hasCanvas && light.seen > MIN_SEEN_FRACTION && light.bright <= MAX_BRIGHT_FRACTION,
);

// At phone and desktop width: every mode renders from its tab, then the four
// interactions each change the page. Loose on purpose: a check asks that
// something rendered or moved, never which value or which pixels (#116).
const MODES = [
  ['Sandbox', '#/sandbox', '.sandbox-grid'],
  ['Identify', '#/identify', '.color-btn'],
  ['Quiz', '#/quiz', '.quiz-option'],
  ['Flashcards', '#/flashcards', '.flashcard'],
  ['Rules', '#/rules', '[id^="rule-"]'],
  ['Sound', '#/sound', '.panel'],
  ['Encounters', '#/encounters', '.encounters-grid'],
];
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.innerText ?? '', sel);
// reads fn() once it holds still for half a second, so a lazy chunk landing
// after networkidle is not mistaken for the interaction's effect
const settled = async (fn) => {
  let prev = await fn();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    const cur = await fn();
    if (cur === prev) return cur;
    prev = cur;
  }
  return prev;
};
// waits for fn() to differ from before; true once it does. A null read is an
// error (failed screenshot), never a change.
const changes = async (fn, before) => {
  for (let i = 0; i < 20; i++) {
    const now = await fn();
    if (now !== null && now !== before) return true;
    await page.waitForTimeout(250);
  }
  return false;
};
for (const width of [360, 1280]) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`${base}#/sandbox`, { waitUntil: 'networkidle' });
  for (const [name, hash, probe] of MODES) {
    await tab(name).first().click();
    await page.waitForFunction((h) => location.hash.startsWith(h), hash);
    await page.locator(probe).first().waitFor({ timeout: 5000 }).catch(() => {});
    if (width === 1280) {
      const axe = await new AxeBuilder({ page }).analyze();
      const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      check(`${name} axe: zero serious or critical violations`, serious.length === 0);
    }
    check(
      `${width}px ${name} mode renders`,
      (await page.locator(probe).count()) > 0 &&
        (await tab(name).first().getAttribute('class')).includes('active'),
    );
  }

  // on a phone every mode is one thumb away (#104): the tabs sit along the
  // bottom of the screen, each whole and a 44 px target, none scrolled away
  if (width === 360) {
    const bar = await page.evaluate(() =>
      [...document.querySelectorAll('.mode-nav .mode-tab')].map((t) => {
        const r = t.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
      }),
    );
    const vh = page.viewportSize().height;
    check(
      `360px mode bar: ${bar.length} tabs along the bottom, each whole and 44 px`,
      bar.length > 0 &&
        bar.every((b) => b.left >= 0 && b.right <= 360 + 0.5 && b.bottom <= vh + 0.5 && b.top >= vh * 0.85 && b.w >= 43.5 && b.h >= 43.5),
    );
    // a vertical swipe on the θ dial scrolls the page rather than fight it
    await page.goto(`${base}#/sandbox`, { waitUntil: 'networkidle' });
    const dialTouch = await page.locator('.theta-dial').first().evaluate((el) => getComputedStyle(el).touchAction).catch(() => null);
    check(`360px theta dial lets a vertical swipe scroll (touch-action ${dialTouch})`, dialTouch === 'pan-y');
  }

  // the length slider across 50 m changes the lawful displays shown
  await page.goto(`${base}#/sandbox?p=power&a=none&pos=underway&mw=1&len=49`, { waitUntil: 'networkidle' });
  // the chips panel renders in every Sandbox layout
  await page.locator('.chips').first().waitFor({ timeout: 5000 }).catch(() => {});
  const displays = () => text('.chips');
  const beforeLen = await settled(displays);
  await page.locator('#length').fill('55');
  check(`${width}px length slider across 50 m changes the displays`, beforeLen !== '' && (await changes(displays, beforeLen)));

  // picking another display chip changes what the 3D scene draws
  await page.goto(`${base}#/sandbox?p=sail&a=none&pos=underway&len=10`, { waitUntil: 'networkidle' });
  const chip = page.locator('.chips [role=radio][aria-checked=false]').first();
  const hasChip = await chip.waitFor({ timeout: 5000 }).then(() => true, () => false);
  const scene = page.locator('.scene-main canvas').first();
  const pixels = () => scene.screenshot().then((b) => b.toString('base64'), () => null);
  const beforeChip = await settled(pixels);
  if (hasChip) await chip.click();
  check(`${width}px display chip changes the scene`, hasChip && beforeChip !== null && (await changes(pixels, beforeChip)));

  // adding a seen light in Identify changes the page
  await page.goto(`${base}#/identify`, { waitUntil: 'networkidle' });
  const colour = page.locator('.color-btn').first();
  const hasColour = await colour.waitFor({ timeout: 5000 }).then(() => true, () => false);
  const beforeSeen = await settled(() => text('#root'));
  if (hasColour) await colour.click();
  check(`${width}px identify light changes the page`, hasColour && (await changes(() => text('#root'), beforeSeen)));

  // answering a quiz question changes the page
  await page.goto(`${base}#/quiz`, { waitUntil: 'networkidle' });
  const option = page.locator('.quiz-option').first();
  const hasOption = await option.waitFor({ timeout: 5000 }).then(() => true, () => false);
  const beforeAnswer = await settled(() => text('#root'));
  if (hasOption) await option.click();
  check(`${width}px quiz answer changes the page`, hasOption && (await changes(() => text('#root'), beforeAnswer)));

  // Identify's third step: where she bears turns each candidate into a verdict
  await page.goto(`${base}#/identify`, { waitUntil: 'networkidle' });
  await page.locator('.color-btn').nth(1).click();
  await page.locator('[data-step="bearing"]').selectOption('starboard-bow');
  check(
    `${width}px identify names own ship's part on a steady bearing`,
    await page.locator('[data-verdict="give-way"]').first().waitFor({ timeout: 5000 }).then(() => true, () => false),
  );

  // each kind of encounter question takes an answer and cites its Rule (#130)
  for (const kind of ['verdict', 'sighting', 'action']) {
    await page.goto(`${base}#/quiz/1/1?dir=${kind}`, { waitUntil: 'networkidle' });
    const options = page.locator('.quiz-option');
    await options.first().waitFor({ timeout: 5000 }).catch(() => {});
    await options.first().click();
    const answered = await page.locator('.quiz-option.right').count() === 1;
    const says = await page.locator('.quiz-feedback').first().innerText().catch(() => '');
    check(`${width}px ${kind} question answers, citing its Rule`, answered && /\d+\(/.test(says));
    if (width === 1280) {
      const axe = await new AxeBuilder({ page }).analyze();
      const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      check(`${kind} question axe: zero serious or critical violations`, serious.length === 0);
    }
  }
}
await page.setViewportSize({ width: 1280, height: 720 });

// an exam keeps every verdict back, then gives the score (#130)
for (const kind of ['forward', 'verdict', 'sighting', 'action']) {
  await page.goto(`${base}#/quiz/1/1?dir=${kind}&qm=exam`, { waitUntil: 'networkidle' });
  const waits = (await page.locator('.quiz-option').count()) === 0;
  await page.locator('.panel button.mode-tab').first().click(); // Start exam
  let told = 0;
  for (let i = 0; i < 10; i++) {
    await page.locator('.quiz-option').first().click();
    told += await page.locator('.quiz-option.right, .quiz-option.wrong, .quiz-feedback').count();
    if (i < 9) await page.locator('.panel button.mode-tab').last().click(); // Next question
  }
  const done = await page.locator('.panel [role=status]').first().innerText().catch(() => '');
  check(`${kind} exam: ten questions, no verdict until the score`, waits && told === 0 && /\d+ of 10/.test(done));
}

// every Sandbox view: axe, then the theta dial and the display chips by keyboard
for (const view of ['model', 'plan']) {
  await page.goto(`${base}#/sandbox?p=power&a=none&pos=underway&len=30&view=${view}`, { waitUntil: 'networkidle' });
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  check(`Sandbox ${view} view axe: zero serious or critical violations`, serious.length === 0);
}
await page.goto(`${base}#/sandbox?p=power&a=none&pos=underway&len=30&th=45`, { waitUntil: 'networkidle' });
const settles = (fn) => page.waitForFunction(fn, null, { timeout: 5000 }).then(() => true, () => false);
const dial = page.locator('.sandbox-grid input#theta');
if ((await dial.count()) > 0) {
  await dial.focus();
  await page.keyboard.press('PageUp');
  check('theta dial moves by keyboard (PageUp, 45 -> 60)', await settles(() => location.hash.includes('th=60')));
} else check('theta dial is focusable', false);
// the arcs' rose turns the same sightline: one degree an arrow, ten with Shift
const rose = page.locator('.arcs-panel .plan-rose');
await page.goto(`${base}#/sandbox?p=power&a=none&pos=underway&len=30&th=120`, { waitUntil: 'networkidle' });
await rose.focus({ timeout: 5000 }).catch(() => {});
await page.keyboard.press('ArrowRight');
const roseStep = await settles(() => location.hash.includes('th=121'));
await page.keyboard.press('Shift+ArrowRight');
check('the arcs rose turns by keyboard (120 -> 121 -> 131)', roseStep && (await settles(() => location.hash.includes('th=131'))));
// with the arcs beside the scene the 3D view stands alone; hide them for a second tab
await page.locator('.arcs-panel .arcs-toggle').click();
const tabsEl = page.locator('.view-tabs [role=tab]');
await tabsEl.first().waitFor({ timeout: 5000 }).catch(() => {});
await tabsEl.first().focus();
await page.keyboard.press('ArrowRight');
const tabMoved = await settles(() => document.activeElement?.getAttribute('aria-selected') === 'true' && location.hash.includes('view=plan'));
check('view tabs move by arrow key', tabMoved && (await tabsEl.nth(1).getAttribute('tabindex')) === '0');
// a sailing vessel under 20 m has several lawful displays, so the chips have somewhere to go
await page.goto(`${base}#/sandbox?p=sail&a=none&pos=underway&len=10`, { waitUntil: 'networkidle' });
const chipsEl = page.locator('.chips [role=radio]');
const nChips = await chipsEl.count();
await chipsEl.first().focus();
await page.keyboard.press('ArrowRight');
const chipMoved = await settles(() => document.activeElement?.getAttribute('aria-checked') === 'true');
const second = [await chipsEl.nth(1).getAttribute('aria-checked'), await chipsEl.nth(1).getAttribute('tabindex')];
check(`display chips move by arrow key (${nChips} chips)`, nChips > 1 && chipMoved && second[0] === 'true' && second[1] === '0');
// the presets gallery is one radio group: arrows pick the next vessel, Home and End the ends
const presetsEl = page.locator('.presets [role=radio]');
const nPresets = await presetsEl.count();
await presetsEl.first().focus();
await page.keyboard.press('End');
const presetEnd = await settles(() => document.activeElement?.getAttribute('aria-checked') === 'true');
const lastOn = await presetsEl.nth(nPresets - 1).getAttribute('aria-checked');
await page.keyboard.press('Home');
const presetHome = await settles(() => document.activeElement?.getAttribute('aria-checked') === 'true');
check(`presets gallery moves by arrow, Home and End (${nPresets} cards)`, nPresets > 1 && presetEnd && lastOn === 'true' && presetHome && (await presetsEl.first().getAttribute('tabindex')) === '0');

// the aspect trainer (#120) opens from the Quiz's picker, and leads back
await page.goto(`${base}#/quiz`, { waitUntil: 'networkidle' });
await page.locator('[data-direction="aspect"]').click();
const trainer = await settles(() => location.hash.startsWith('#/aspect') && !!document.querySelector('.aspect'));
// its second step: two looks at her, then what her bearing did
await page.locator('[data-step="bearing"]').click();
await page.locator('.aspect-start').click();
const looked = await settles(() => !!document.querySelector('.aspect-field .scene-svg'));
await page.locator('[data-drift]').first().waitFor({ timeout: 10000 });
await page.keyboard.press('2');
const nextPair = await settles(() => !!document.querySelector('.aspect-field .scene-svg'));
check('the bearing drill shows her, asks, and goes on from a key', looked && nextPair);
await page.goto(`${base}#/quiz`, { waitUntil: 'networkidle' });
await page.locator('[data-direction="aspect"]').click();
await page.locator('[data-direction="reverse"]').click();
check('aspect trainer opens from the Quiz and leads back', trainer && (await settles(() => location.hash.startsWith('#/quiz'))));

// two jurisdictions (#127): picking US Inland puts her beside herself, the
// second jurisdiction in the URL, and the pair passes axe
await page.goto(`${base}#/sandbox?p=power&a=pushing&pos=underway&mw=1&len=30&cu=0&th=180`, { waitUntil: 'networkidle' });
const comparePick = page.locator('.compare-pick select');
if ((await comparePick.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  await comparePick.selectOption('us/inland');
  const compared =
    (await settles(() => location.hash.includes('cmp=us%2Finland'))) &&
    (await page.locator('.compare-side svg').count()) === 2;
  const axe = await new AxeBuilder({ page }).include('.compare-panel').analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  check('Sandbox compares two jurisdictions side by side, axe clean', compared && serious.length === 0);
} else check('Sandbox comparison picker renders', false);

// Encounters: the bearing view's dial turns the target, so she leaves the
// preset and her heading travels in the URL
await page.goto(`${base}#/encounters/crossing-starboard`, { waitUntil: 'networkidle' });
const encDial = page.locator('.encounter-bearing input#theta');
if ((await encDial.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  await encDial.focus();
  await page.keyboard.press('PageUp');
  check(
    'Encounters dial turns the target (heading in the URL)',
    await settles(() => /other\.kin\.heading_deg=255(&|$)/.test(location.hash)),
  );
} else check('Encounters dial renders', false);

// Encounters situation controls (searoom#95): the other vessel is a Sandbox
// preset in one click, and her heading typed in moves the derived CPA
await page.goto(`${base}#/encounters/crossing-starboard`, { waitUntil: 'networkidle' });
const otherTrawler = page.locator('.situation-vessel[data-vessel="other"] [data-preset="trawler"]');
if ((await otherTrawler.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  await otherTrawler.click();
  const trawled = await settles(() => /other\.fact\.activity=trawling(&|$)/.test(location.hash));
  await page.locator('#sit-other-kin-heading_deg').fill('250');
  check(
    'Encounters controls: a preset per vessel, and the CPA follows her heading',
    trawled &&
      (await settles(() => {
        const cpa = /pair\.geo\.cpa_m=(\d+)/.exec(location.hash);
        return cpa !== null && Number(cpa[1]) > 100;
      })),
  );
} else check('Encounters situation controls render', false);

// Encounters playback (searoom#96): the run closes the crossing pair, and own
// ship's helm, put to starboard, opens the CPA
await page.goto(`${base}#/encounters/crossing-starboard`, { waitUntil: 'networkidle' });
const encTime = page.locator('#encounter-time');
if ((await encTime.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  const nm = (sel, re) => page.evaluate(([s, r]) => Number(new RegExp(r).exec(document.querySelector(s)?.textContent ?? '')?.[1] ?? NaN), [sel, re]);
  await page.locator('.player-play').click();
  check(
    'Encounters playback: Play runs the clock',
    await settles(() => Number(document.querySelector('#encounter-time')?.value) > 0),
  );
  await page.locator('.player-play').click();
  await encTime.fill('60');
  const closed = (await nm('.encounter-readout', '([\\d.]+) nm')) < 2;
  const cpaBefore = await nm('.player-cpa', 'CPA ([\\d.]+) nm');
  await page.locator('#helm-course').fill('60');
  await page.locator('#helm-course').press('Enter');
  await encTime.fill('180');
  const cpaAfter = await nm('.player-cpa', 'CPA ([\\d.]+) nm');
  check(
    `Encounters playback: the pair closes, and altering to starboard opens the CPA (${cpaBefore} -> ${cpaAfter} nm)`,
    closed && cpaBefore < 0.05 && cpaAfter > 0.25,
  );
  await page.locator('.player-restart').click();
  const cpaAgain = await nm('.player-cpa', 'CPA ([\\d.]+) nm');
  check(
    'Encounters playback: Start again drops the helm orders',
    (await encTime.inputValue()) === '0' && cpaAgain < 0.05,
  );
} else check('Encounters playback renders', false);

// Encounters recordings (searoom#96): a run saved as a trace file is opened
// again and replays with the phases it was recorded with; a file that is no
// trace says so
await page.goto(`${base}#/encounters/crossing-starboard`, { waitUntil: 'networkidle' });
const recordings = page.locator('.recordings summary');
if ((await recordings.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  const phases = () => page.locator('.phase-vessel li').evaluateAll((li) => li.map((x) => x.dataset.phase).join(' '));
  await recordings.click();
  await page.locator('[data-script="stand-on-acts"]').click();
  await page.locator('#encounter-time').fill('300');
  const scripted = await phases();
  await page.locator('[data-close-trace]').click();
  await page.locator('#encounter-time').fill('300');
  const live = await phases();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-save-trace]').click(),
  ]);
  await page.locator('#trace-file').setInputFiles(await download.path());
  const opened = await settles(() => document.querySelector('.recordings-now') !== null);
  const steered = await page.locator('.player-helm').count();
  await page.locator('#encounter-time').fill('300');
  const again = await phases();
  await page.locator('#trace-file').setInputFiles({
    name: 'not-a-trace.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"samples":[]}'),
  });
  const refused = await settles(() => document.querySelector('.recordings-problem') !== null);
  const axe = await new AxeBuilder({ page }).include('.encounters').analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  check(
    `Encounters recordings: scripted phases (${scripted}), a saved run replays with its own (${live} -> ${again}), a bad file refused, axe clean`,
    scripted === '17(a)(i) 17(a)(ii) 17(a)(i) 16' &&
      live === '16 17(a)(i)' &&
      opened &&
      steered === 0 &&
      again === live &&
      refused &&
      serious.length === 0,
  );
} else check('Encounters recordings render', false);

// Encounters roles panel (searoom#128): power meets sail is Rule 18's; put
// the sloop under power and the verdict is crossing, Rule 15, with Rule 18's
// miss named in the elimination
await page.goto(`${base}#/encounters/power-sail`, { waitUntil: 'networkidle' });
const verdict = page.locator('.roles-panel .verdict');
if ((await verdict.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  const before = await verdict.textContent();
  await page.locator('.situation-vessel[data-vessel="other"] .situation-facts > summary').click();
  // the radio is drawn by its label, which takes the click
  await page
    .locator('label', { has: page.locator('input[name="other-propulsion"][value="propulsion:power"]') })
    .click();
  const flipped = await settles(() =>
    /Crossing, Rule 15/.test(document.querySelector('.roles-panel .verdict')?.textContent ?? ''),
  );
  const why18 = await page
    .locator('.why-rule[data-rule="18"] [data-entry="rule:18a_iv"]')
    .textContent({ timeout: 5000 })
    .catch(() => '');
  check(
    'Encounters roles: the sloop under power flips Rule 18 to crossing, reason shown',
    /Rule 18/.test(before ?? '') && flipped && /Sailing vessel/.test(why18 ?? ''),
  );
} else check('Encounters roles panel renders', false);
// A stranger's first minute (#108), in a context that has never seen the app:
// the intro greets them once, and each mode opens on something to do.
const fresh = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 800 } });
await fresh.addInitScript(() => { Math.random = () => 0; }); // the opening mesh is random (searoom#174), as above
const first = await fresh.newPage();
first.on('pageerror', (e) => errors.push(String(e)));
await first.goto(base, { waitUntil: 'networkidle' });
const intro = first.locator('.intro-card');
// a hash change lands before the mode's lazy chunk: wait for what it draws
const shows = (sel) => first.locator(sel).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
check('first visit: the intro card greets a stranger', await shows('.intro-card'));
await intro.locator('button').click();
await first.reload({ waitUntil: 'networkidle' });
check('first visit: the intro stays dismissed after a reload', (await intro.count()) === 0);
await first.goto(`${base}#/identify`, { waitUntil: 'networkidle' });
check('first visit: Identify opens on a dark sea', await shows('.bearing-sea'));
await first.locator('.identify-empty button').click();
check('first visit: the worked example names a vessel', await shows('.candidate'));
await first.goto(`${base}#/quiz`, { waitUntil: 'networkidle' });
check('first visit: Quiz opens straight on a question', await shows('.quiz-option'));
await first.goto(`${base}#/rules`, { waitUntil: 'networkidle' });
check('first visit: Rules opens on a browse tree', await shows('nav details summary'));
await fresh.close();

// Encounters in a channel (searoom#132): the sailing vessel's 9(b) with the
// channel drawn; take the channel away and plain Rule 18 is what is left
await page.goto(`${base}#/encounters/channel-sail-ship`, { waitUntil: 'networkidle' });
if ((await page.locator('.water-rules').waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  const inChannel =
    (await page.locator('.encounter-plan [data-env-backdrop]').count()) === 1 &&
    (await page.locator('.encounter-plan [data-env="narrow-channel"]').count()) === 1 &&
    (await page.locator('.water-rules [data-cite="9(b)"][data-live]').count()) === 1 &&
    (await page.locator('.roles-panel [data-seat="self"] .shall-not-impede').count()) === 1;
  await page.locator('#sit-pair-env-narrow_channel').selectOption('no');
  check(
    'Encounters channel: 9(b) with the channel drawn, plain Rule 18 without it',
    inChannel &&
      (await settles(
        () =>
          !document.querySelector('.encounter-plan [data-env-backdrop]') &&
          !document.querySelector('.water-rules') &&
          document.querySelector('.roles-panel [data-seat="self"] .stand-on') != null &&
          document.querySelector('.roles-panel .deciding')?.dataset.entry === 'rule:18a_iv',
      )),
  );
} else check('Encounters water rules render', false);

// Encounters manoeuvre guidance (searoom#129): the vessel standing on steps
// through Rule 17, and the plan's arrows and the panel's lines follow
await page.goto(`${base}#/encounters/crossing-port`, { waitUntil: 'networkidle' });
if ((await page.locator('.manoeuvre-key').waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  const stage = async (cite) => {
    await page.locator(`.manoeuvre-key [data-step="${cite}"]`).click();
    return page.evaluate(() => {
      const heading = (kind) =>
        document.querySelector(`.manoeuvre-overlay [data-manoeuvre="${kind}"]`)?.dataset.heading;
      const line = (kind) =>
        document.querySelector(`.roles-panel .manoeuvre-line.${kind}`)?.dataset.cites;
      return [heading('lawful'), line('lawful'), heading('prohibited'), line('prohibited')].join('|');
    });
  };
  check(
    'Encounters manoeuvre: Rule 17 steps through hold, may act, shall act',
    (await stage('17(a)(i)')) === '0|17(a)(i) 15(a)|330|17(a)(i)' &&
      (await stage('17(a)(ii)')) === '90|17(a)(ii)|330|17(c)' &&
      (await stage('17(b)')) === '90|17(b)|0|17(b)',
  );
} else check('Encounters manoeuvre guidance renders', false);

// Encounters in restricted visibility (searoom#131): the crossing goes from
// Rule 15 to Rule 19, the radar picture takes the plan's place, the preset
// stands, and it comes back in sight as it was
await page.goto(`${base}#/encounters/crossing-starboard`, { waitUntil: 'networkidle' });
const fogChip = page.locator('[data-visibility="restricted"]');
if ((await fogChip.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
  await fogChip.click();
  const fogged = await settles(
    () =>
      /Rule 19/.test(document.querySelector('.roles-panel .verdict')?.textContent ?? '') &&
      document.querySelector('.radar-plot [data-echo]') != null &&
      document.querySelector('[data-unseen]') != null &&
      document.querySelector('.encounter-bearing, .badge.role.give-way') == null &&
      document.querySelector('.encounter-presets [aria-checked="true"]')?.dataset.preset ===
        'crossing-starboard',
  );
  const axe = await new AxeBuilder({ page }).include('.encounters').analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of serious) console.log(`     axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  await page.locator('[data-visibility="in-sight"]').click();
  check(
    'Encounters in fog: Rule 15 gives way to Rule 19 on radar, and back, axe clean',
    fogged &&
      serious.length === 0 &&
      (await settles(
        () =>
          /^#\/encounters\/crossing-starboard(\?|$)/.test(location.hash) &&
          document.querySelector('.badge.role.give-way') != null,
      )),
  );
} else check('Encounters visibility control renders', false);

// No text cut off under the pseudo-locale, at phone and desktop width. A page
// of its own, so what these visits store reaches no check above.
const long = await (await browser.newContext({ colorScheme: 'dark' })).newPage();
long.on('pageerror', (e) => errors.push(String(e)));
await long.addInitScript(() => {
  localStorage.setItem('searoom.introSeen', '1');
  Math.random = () => 0;
});
for (const width of [360, 1280]) {
  await long.setViewportSize({ width, height: 800 });
  for (const { name, hash, select } of MEASURED) {
    await long.goto(base + hash, { waitUntil: 'networkidle' });
    await long.waitForFunction(
      () =>
        document.querySelector('.footer') &&
        !document.querySelector('.mode-loading') &&
        !document.querySelector('.scene-3d-loading'),
    );
    for (const [sel, value] of Object.entries(select ?? {}))
      await long.selectOption(sel, value);
    await long.evaluate(() => document.fonts.ready);
    const found = await long.evaluate(clipping);
    for (const line of found) console.log(`     ${line}`);
    check(`${width}px ${name}: no text cut off in the long-text locale`, found.length === 0);
  }
}

// The footer's live check (searoom#126): silent on a build never checked, and
// a failed check is named with a link to its run
const checkedPage = async (result) => {
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.route('**/live-check.json', (r) => r.fulfill(result ? { json: result } : { status: 404 }));
  const asked = p.waitForResponse('**/live-check.json');
  await p.goto(`${base}#/rules`, { waitUntil: 'networkidle' });
  await asked;
  const seen = await p.locator('.live-check').evaluateAll((els) =>
    els.map((el) => [el.dataset.outcome, el.querySelector('a').href, ...[...el.querySelectorAll('li')].map((li) => li.textContent)].join('|')),
  );
  await p.close();
  return seen.join();
};
const run = 'https://github.com/mark-brannan/searoom/actions/runs/1';
const checkedAt = { checked: '2026-12-27T13:48:07Z', run, finished: true };
check(
  'footer live check: silent when unchecked, a pass passes, a failure is named',
  (await checkedPage(null)) === '' &&
    (await checkedPage({ ...checkedAt, checks: [{ name: 'a', ok: true }] })) === `passed|${run}` &&
    (await checkedPage({ ...checkedAt, checks: [{ name: 'a', ok: true }, { name: 'b', ok: false }] })) === `failed|${run}|b`,
);

check('no uncaught page errors', errors.length === 0);
await browser.close();
console.log(failures === 0 ? '\nall checks passed' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
