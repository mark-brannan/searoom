// The Sandbox by day (#85 items 1-2): `time` is a fact the controls and the
// URL carry, every day shape colregs ships is reachable from them, and the
// scene draws her shapes on the daylight ground in place of her lights
// (ruling card 179218534932c5ced2's default: lights hidden by day).
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { selectHull } from 'nav-wright';
import { Sandbox } from './Sandbox';
import { FactControls } from '../components/FactControls';
import { catalogs } from '../i18n';
import { applicability } from '../data/colregs';
import { evaluateSignalsIn } from '../engine/evaluate';
import { placeShapes } from '../render/navWright';
import { deserialize, serialize } from '../state/urlState';
import type { View } from '../state/urlState';
import { useApp } from '../state/store';
import type { FactRecord } from '../engine/types';

function render(hash: string, view: View = 'model'): string {
  const state = deserialize(hash);
  state.sandbox.view = view;
  // server rendering reads the store's initial snapshot, not its live one
  Object.assign(useApp.getInitialState(), { state });
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <Sandbox />
    </IntlProvider>,
  );
}

/** Her first display's shapes as placed on her hull, top to bottom. */
function shapesOn(facts: FactRecord) {
  const display = evaluateSignalsIn('intl', facts).displays[0]!;
  return placeShapes(display.shapes, selectHull(facts).spec, facts)
    .slice()
    .sort((a, b) => b.z - a.z);
}

const SLOOP_AT_ANCHOR = '#/sandbox?p=sail&a=none&pos=anchored&len=12&nc=1&t=day';
const TRAWLER = '#/sandbox/trawler?t=day';

describe('the anchored 12 m sloop by day', () => {
  it('shows a ball, one, in the fore part', () => {
    const facts = deserialize(SLOOP_AT_ANCHOR).facts;
    const placed = shapesOn(facts);
    expect(placed.map((s) => s.shapeId)).toEqual(['shape:ball']);
    expect(placed[0]!.fx).toBeGreaterThan(0);
  });

  it('draws it on the daylight ground with her lights hidden', () => {
    const html = render(SLOOP_AT_ANCHOR);
    expect(html).toContain('class="day-shapes"');
    expect(html).toContain('By day, her shapes: ball.');
    // the 3D view has no day: her day profile is drawn in its place
    expect(html).not.toContain('Her lights:');
    // the lights-only view says why it is empty
    expect(html).toContain('By day the views hide her lights');
  });

  it('names the ball on each display chip', () => {
    const html = render(SLOOP_AT_ANCHOR);
    const chips = [
      ...html.matchAll(/class="chip stacked( active)?"[^>]*><span class="chip-what">([^<]*)/g),
    ].map((m) => m[2]);
    expect(chips.length).toBeGreaterThan(0);
    for (const c of chips) expect(c).toBe('ball');
  });
});

describe('the trawler by day', () => {
  it('shows two cones, apexes together: apex down over apex up', () => {
    const placed = shapesOn(deserialize(TRAWLER).facts);
    expect(placed.map((s) => s.shapeId)).toEqual(['shape:cone_down', 'shape:cone_up']);
    const [upper, lower] = placed;
    // one stack on the mast, the upper cone's apex meeting the lower's
    expect(upper!.fx).toBeCloseTo(lower!.fx);
    expect(upper!.z).toBeGreaterThan(lower!.z);
  });

  it('marks them from above in the arcs by day', () => {
    const html = render(TRAWLER, 'plan');
    expect(html).toContain('aria-label="Day shapes"');
  });
});

describe('a shape named by a letter', () => {
  it('keeps its letter: 27(e)(ii)\'s flag A', () => {
    const html = render('#/sandbox?p=power&a=diving&pos=underway&mw=0&len=12&fdi=1&t=day');
    expect(html).toContain('flag A');
    expect(html).not.toContain('flag a');
  });
});

describe('by night', () => {
  it('draws her lights and no shapes, as before', () => {
    const html = render('#/sandbox/trawler');
    expect(html).not.toContain('class="day-shapes"');
    expect(html).toContain('Her lights:');
  });
});

describe('a tow group by day', () => {
  // nav-wright's tow views take no time: the group panel says it is night
  const TOW =
    '#/sandbox?p=power&a=towing&pos=underway&mw=1&len=30&tow=250' +
    '&b=a.being_towed-pos.underway-len.60-rig.line';
  it('says its views are drawn at night', () => {
    expect(render(`${TOW}&t=day`)).toContain('class="elim tow-night"');
  });
  it('says nothing of it by night', () => {
    expect(render(TOW)).not.toContain('tow-night');
  });
});

// The Sandbox's reach: records spelled in its URL params (which its controls
// write), round-tripped through the URL so a fact it cannot carry fails here.
const BASE = {
  p: ['power', 'sail', 'oars'],
  a: [
    'none',
    'fishing',
    'trawling',
    'towing',
    'pushing',
    'being_towed',
    'nuc',
    'ram',
    'ram_underwater',
    'cbd',
    'mine',
    'pilot',
    'diving',
  ],
  pos: ['underway', 'anchored', 'aground', 'moored'],
  len: ['12', '30'],
};
const EXTRAS: Record<string, string>[] = [
  {},
  { tow: '250' },
  { gear: '200' },
  { ob: '1', obs: 'port' },
  { msl: '1' },
  { fdi: '1' },
  { psub: '1' },
  { psub: '1', tow: '250' },
];

function* sandboxRecords(): Generator<FactRecord> {
  for (const p of BASE.p)
    for (const a of BASE.a)
      for (const pos of BASE.pos)
        for (const len of BASE.len)
          for (const extra of EXTRAS) {
            const q = new URLSearchParams({ p, a, pos, len, ...extra, t: 'day' });
            if (pos === 'underway') q.set('mw', '1');
            const facts = deserialize(`#/sandbox?${q}`).facts;
            // what the URL dropped is not reachable this way
            const again = deserialize(serialize(deserialize(`#/sandbox?${q}`))).facts;
            expect(again).toEqual(facts);
            yield facts;
          }
}

describe('every day shape colregs ships', () => {
  it('is reachable in the Sandbox', () => {
    const shapeEntries = applicability.entries
      .filter((e) => (e.shapes?.length ?? 0) > 0)
      .map((e) => e.id);
    expect(shapeEntries.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const facts of sandboxRecords()) {
      let evaln;
      try {
        evaln = evaluateSignalsIn('intl', facts);
      } catch {
        continue; // a record the engine refuses is not a display
      }
      // a display's shapes, and an optional addition's (28's cylinder is a
      // `may`), which the Sandbox offers as a chip to switch on
      for (const d of [...evaln.displays, ...evaln.optionalAdditions])
        for (const s of d.shapes) seen.add(s.source_entry);
    }
    expect(shapeEntries.filter((id) => !seen.has(id))).toEqual([]);
  });

  it('has its gating facts among the controls', () => {
    const controls = (hash: string) => {
      Object.assign(useApp.getInitialState(), { state: deserialize(hash) });
      return renderToStaticMarkup(
        <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
          <FactControls />
        </IntlProvider>,
      );
    };
    expect(controls('#/sandbox')).toContain('value="time:day"');
    expect(controls('#/sandbox?p=power&pos=underway&mw=1')).toContain('id="msl"');
    expect(controls('#/sandbox?a=being_towed')).toContain('id="psub"');
    expect(controls('#/sandbox?a=being_towed')).toContain('id="towlen"');
    expect(controls('#/sandbox?a=diving')).toContain('id="fdi"');
  });
});
