// What is cut off on a page, under the pseudo-locale (en-XA, #114: every
// string accented and ~40% longer), so a layout a longer translation would
// break fails in e2e.mjs before a translation does.

// each mode, and Identify with the longer of its Arrangement options shown
export const MEASURED = [
  ...[
    'sandbox',
    'identify',
    'quiz',
    'flashcards',
    'rules',
    'sound',
    'encounters',
    'vessels',
    'aspect',
  ].map((mode) => ({ name: mode, hash: `#/${mode}?loc=en-XA` })),
  {
    name: 'identify, vertical arrangement',
    hash: '#/identify?loc=en-XA',
    select: { 'select >> nth=1': 'vertical' },
  },
  ...['verdict', 'sighting', 'action'].map((kind) => ({
    name: `quiz, ${kind} question`,
    hash: `#/quiz/1/1?loc=en-XA&dir=${kind}`,
  })),
];

// Runs in the page. One line each: the page scrolling sideways; a select past
// its panel or too narrow for the option it shows; text past the edge of a box
// that hides overflow (a line clamp included); SVG text outside its drawing.
export function clipping() {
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
    for (const o of [...free.options])
      if (o.index !== el.selectedIndex) o.remove();
    el.parentNode.append(free);
    const short =
      free.getBoundingClientRect().width - el.getBoundingClientRect().width;
    free.remove();
    if (short > 1)
      out.push(
        `${Math.ceil(short)}px short: ${label(el.options[el.selectedIndex])}`,
      );
  }
  for (const el of document.querySelectorAll('body *')) {
    // 1px boxes are the visually-hidden text for screen readers
    if (el.clientWidth <= 1 || !el.textContent.trim()) continue;
    const { overflowX, overflowY } = getComputedStyle(el);
    const hides = (v) => v === 'hidden' || v === 'clip';
    const x = hides(overflowX) ? el.scrollWidth - el.clientWidth : 0;
    const y = hides(overflowY) ? el.scrollHeight - el.clientHeight : 0;
    if (Math.max(x, y) > 1)
      out.push(`${x}px across, ${y}px down cut: ${label(el)}`);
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
