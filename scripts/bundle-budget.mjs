// Bundle budget: run after `npm run build`. Gzip sizes of dist/assets.
// Fails if the main chunk or the JS+CSS total passes its ceiling, or if
// three.js ends up in the main chunk (it belongs to the lazy 3D chunk).
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Ceilings in gzip bytes: measured + 5%. Lower them when the bundle shrinks.
// The total also carries the mesh Profile view (#191, +5229 B), which loads
// three.js for the Sandbox's Profile tab, nav-wright's mesh catalog (the
// Mesh picker's data) and the colregs v0.3.8 / nav-wright 5a959ae pins.
// Re-measured 536055 B at those pins. It also carries the tow and
// pushed-group views (#90, +6377 B: nav-wright's tow scene and the chunks
// it reshuffles). And the Flashcards prose situations, Rule 21 light cards and
// the arc drawing (#117, +1734 B, measured 569252 B). And the Encounters mode
// (#91, +5402 B over main's 569119 B: nav-wright's pair scene, the mode's
// chunk, and the situation codec and presets the URL state reads; measured
// 574521 B). And the situation controls (#95, +5358 B: the panel, the
// derived geometry and its catalog strings in both languages; measured
// 579879 B). And the encounter playback (#96, +2796 B: the kinematics, the
// player and its strings; measured 583178 B). And the Sandbox by day (#85,
// +6396 B: nav-wright's day-shape placement and its Annex I sizing; measured
// 589167 B, the two together). And the roles panel (#128, +7253 B: the
// verdict, the conduct strip, the elimination and the compliance verb it
// reads phases from, with their strings in both languages). And the Rules
// reference's day-shape figures (#85, +919 B: the figure index and its
// styles). And channels and traffic lanes (#132, +1197 B: three presets, the
// Rule 9 and 10 lines in both languages; about 597250 B on CI's Node 22.24
// for that change alone). And the en-XA pseudo-locale (#114, +669 B in CI).
// And the two-jurisdiction comparison (#127, the panel and its catalog
// strings in both languages; +1000 B of ceiling over the shared base). And
// manoeuvre guidance (#129: the guidance and its plan overlay, the signal
// player the mode now loads, and the lines in both languages; +10000 B of
// ceiling). And restricted visibility (#131: the radar picture, Rule 19's
// lines and Rule 35's signals in the mode, in both languages; +4800 B of
// ceiling). And the encounter quiz (#130: its questions, its screen,
// Identify's third step and their strings in both languages; +11500 B of
// ceiling). With the playback on top of all of these: 626919 B on Node 22.22
// and 628094 B on CI's Node 22.24, measured on the merged head.
const CEILING = { main: 125757, total: 628600 };
const dir = 'dist/assets';
const gz = (f) => gzipSync(readFileSync(`${dir}/${f}`)).length;
const files = readdirSync(dir).filter((f) => /\.(js|css)$/.test(f));
const html = readFileSync('dist/index.html', 'utf8');
const mainJs = /assets\/(index-[^"]+\.js)/.exec(html)?.[1];
if (!mainJs) throw new Error('main chunk not found in dist/index.html');

const main = gz(mainJs);
const total = files.reduce((n, f) => n + gz(f), 0);
const hasThree = /__THREE__|WebGLRenderer/.test(readFileSync(`${dir}/${mainJs}`, 'utf8'));
const row = (k, v, c) => `${k.padEnd(6)} ${String(v).padStart(8)} B gzip  ceiling ${c}`;
console.log(row('main', main, CEILING.main));
console.log(row('total', total, CEILING.total));
console.log(`three.js in main chunk: ${hasThree}`);
const bad = [];
if (main > CEILING.main) bad.push('main chunk over ceiling');
if (total > CEILING.total) bad.push('total over ceiling');
if (hasThree) bad.push('three.js is in the main chunk');
if (bad.length) {
  console.error('bundle budget FAILED: ' + bad.join('; '));
  process.exit(1);
}
