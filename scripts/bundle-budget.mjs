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
// the arc drawing (#117, +1734 B, measured 569252 B). And Identify's
// arrangements and question flow (#118, re-measured 571332 B). And the
// Encounters mode (#91, +5402 B over main's 569119 B: nav-wright's pair scene,
// the mode's chunk, and the situation codec and presets the URL state reads;
// measured 574521 B). And the situation controls (#95, +5358 B: the panel, the
// derived geometry and its catalog strings in both languages; measured
// 579879 B). And the Sandbox by day (#85, +6396 B: nav-wright's day-shape
// placement and its Annex I sizing, measured 586275 B). And the roles panel
// (#128, +7253 B over main's 586275 B: the verdict, the conduct strip,
// the elimination and the compliance verb it reads phases from, with their
// strings in both languages; measured 593528 B). And the Rules reference's
// day-shape figures (#85, +919 B over main's 595208 B in CI: the figure
// index and its styles; measured 596127 B). And channels and traffic lanes
// (#132, +1197 B: three presets, the Rule 9 and 10 lines in both languages;
// merged measure 595727 B on Node 22.22, about 597250 B on CI's Node 22.24,
// which gzips the same files 1523 B larger). And colregs 0.3.14 with
// colregs-engine 0.1.14 from npm (the new entries; merged measure 597037 B
// on Node 22.22, about 598560 B on CI). And the en-XA pseudo-locale
// (#114, +669 B in CI, so about 599229 B together). And the
// two-jurisdiction comparison (#127, the panel and its catalog strings in
// both languages; +976 B in CI, so about 600205 B together). And manoeuvre
// guidance (#129: the guidance and its plan overlay, the signal player the
// mode now loads, and the lines in both languages; merged measure 607378 B on
// Node 22.22, so about 608900 B in CI). And restricted visibility (#131: the
// radar picture, Rule 19's lines and Rule 35's signals in the mode, in both
// languages; measured 612227 B on Node 22.22, so about 613750 B in CI, and
// about 614730 B with the comparison's +976 B). And the encounter quiz (#130:
// its questions, its screen, Identify's third step and their strings in both
// languages; measured 623569 B on Node 22.22, so about 625100 B in CI, and
// about 626080 B with the comparison's +976 B). And the 3D view's Sea and
// lights-only controls (#93, about 230 B in CI, so about 626310 B together).
// And the empty states and Mixed quiz (#298, about +305 B, so about 626615 B).
// And the aspect trainer (#120: its lazy chunk, the v2 progress store and its
// strings in both languages; merged measure 629148 B on Node 22.22, so about
// 630500 B in CI).
// And the encounter playback (#96, the kinematics, the player and its
// strings, about 2800 B; 628094 B on CI's Node 22.24 before the 3D controls
// and the empty states, so about 628630 B with them). And the recordings and
// the phase history (#96 items 3-4: the trace reader and recorder, their two
// panels and strings in both languages; measured 631046 B on Node 22.22, so
// about 632570 B in CI). The aspect trainer, the playback and the recordings
// together raise the ceiling by the sum of their three increments over 625800.
// And Identify's side-by-side arrangement, question flow and look-alike notes
// (#118): merged measure 638153 B on Node 22.22, so about 639700 B in CI
// (ceiling +2500 B over 638500).
// And nav-wright 43a57d6 (its oared hulls and Annex I placement, #313, with the
// cited heights in the rules panel): merged measure 644473 B on Node 22.22, so
// about 646000 B in CI, over main's 638450 B there with colregs from npm. The
// total ceiling is that plus about 1300 B (+8800 B over 638500). Together the
// two raise the ceiling by the sum of their increments: 638500 + 2500 + 8800.
// And nav-wright dcd6cd5 with the 3D view's night and water controls (#99: its
// bloom, reflection and horizon in the lazy 3D chunk, about 6 kB, and its mesh
// drawings, 15516 B, which its hull styles carry): merged measure 672508 B on
// Node 22.22, so about 674000 B in CI. The total ceiling is that plus 1300 B.
// And the aspect trainer's bearing step (#120: its lazy chunk and strings in
// both languages): 648587 B on Node 22.22 against main's 645444 B there, so the
// ceiling rises by that 3143 B: 675300 + 3143.
// And the footer's live check (#126, +570 B: its reader and its lines in both
// languages), added to the ceiling (+600 B).
const CEILING = { main: 125757, total: 679043 };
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
