// The scene in words (searoom #106 item 1) and the Sandbox's polite
// announcement (item 2), rendered under the real catalogs. Each case is
// checked against where the view draws the light: the bearing view puts
// x = (fx sin θ − py cos θ) across, so from her starboard side her bow is on
// the right and from ahead her starboard light is on the left; the profile
// draws her bow to the right from starboard and mirrors from port.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider, createIntl } from 'react-intl';
import type { ReactNode } from 'react';
import { selectHull } from 'nav-wright';
import { Scene } from './Scene';
import { columnsText, profileColumns, seenColumns } from './sceneText';
import { catalogs } from '../i18n';
import { lights as lightCatalog } from '../data/colregs';
import { evaluateSignalsIn } from '../engine/evaluate';
import { placeLights } from '../render/navWright';
import { DEFAULT_STATE } from '../state/urlState';
import { PRESETS } from '../data/presets';
import { Sandbox } from '../modes/Sandbox';
import { useApp } from '../state/store';
import { stateWith } from '../state/urlState';
import type { FactRecord } from '../engine/types';

const { jurisdiction } = DEFAULT_STATE;
const factsOf = (id: string) => PRESETS.find((p) => p.id === id)!.facts;
const at = (id: string, display = 0) => {
  const facts = factsOf(id);
  const evaln = evaluateSignalsIn(jurisdiction, facts);
  const lights = evaln.displays[display]!.lights;
  const placed = placeLights(lights, selectHull(facts).spec, facts, lightCatalog);
  return { facts, evaln, lights, placed };
};
const en = createIntl({ locale: 'en', messages: catalogs.en });
const fi = createIntl({ locale: 'fi', messages: catalogs.fi });
const seen = (id: string, theta: number, display = 0, intl = en) =>
  columnsText(intl, seenColumns(at(id, display).placed, theta));
const profile = (id: string, theta: number, display = 0) =>
  columnsText(en, profileColumns(at(id, display).placed, theta));
const html = (n: ReactNode) =>
  renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      {n}
    </IntlProvider>,
  );

describe('scene text equivalent: the bearing view', () => {
  it('stacks lights one over the other, top first', () => {
    // a trawler from her starboard bow: green over white all-round, the
    // starboard sidelight under them
    expect(seen('trawler', 45)).toBe('green over white over green');
    // vessel not under command: two all-round reds, from anywhere
    expect(seen('nuc', 135)).toBe('red over red');
    // a tug from astern: towing light over sternlight
    expect(seen('tug', 180)).toBe('yellow over white');
  });

  it('names side-by-side lights left to right as drawn', () => {
    // a sloop's tricolour from ahead: her starboard sector on the left
    expect(seen('sloop', 0)).toBe('green and red');
  });

  it('puts lights far apart across the picture in columns', () => {
    // her sidelights from ahead stand either side of her masthead lights
    expect(seen('ship', 0)).toBe(
      'on the left, green; in the middle, white over white, highest; on the right, red',
    );
    // from her starboard beam, bow on the right: the after masthead light
    // high on the left, the forward one over the green on the right
    expect(seen('ship', 90)).toBe(
      'on the left, white, highest; on the right, white over green',
    );
    // from her port beam the picture turns round: bow on the left
    expect(seen('ship', 270)).toBe(
      'on the left, white over red; on the right, white, highest',
    );
    // at anchor over 50 m, from abeam: the forward light the higher
    expect(seen('anchor', 90, 1)).toBe(
      'on the left, white; on the right, white, highest',
    );
    // ...and from ahead, one over the other
    expect(seen('anchor', 0, 1)).toBe('white over white');
  });

  it('keeps a vertical line one over the other however long she is', () => {
    // Annex I 2(i)(i) spaces the line in metres, so its share of her height
    // shrinks with length; the signal stays red over white over red
    for (const length of [60, 120, 200, 500]) {
      const f = {
        ...factsOf('ram'),
        'fact:making_way': false,
        'fact:length_m': length,
      };
      const lights = evaluateSignalsIn(jurisdiction, f).displays[0]!.lights;
      const placed = placeLights(lights, selectHull(f).spec, f, lightCatalog);
      for (const theta of [0, 45, 90, 180])
        expect(columnsText(en, seenColumns(placed, theta))).toBe(
          'red over white over red',
        );
      expect(columnsText(en, profileColumns(placed, 90))).toBe(
        'red over white over red',
      );
    }
  });

  it('leaves out what θ does not see', () => {
    // a ship from abaft the beam: her masthead lights and sidelights are
    // hidden, the sternlight alone shows
    expect(seen('ship', 135)).toBe('white');
    expect(seen('sloop', 270)).toBe('red');
  });

  it('says so when no light shows', () => {
    expect(columnsText(en, [])).toBe('no lights');
  });

  it('speaks the reader’s language', () => {
    expect(seen('ship', 90, 0, fi)).toBe(
      'vasemmalla valkoinen, ylimpänä; oikealla valkoinen, alla vihreä',
    );
  });
});

describe('scene text equivalent: the profile', () => {
  it('reads the near side, not the dimmed far side', () => {
    expect(profile('sloop', 90, 1)).toBe(
      'on the left, white; on the right, green',
    );
    expect(profile('sloop', 270, 1)).toBe(
      'on the left, red; on the right, white',
    );
  });

  it('draws her bow to the right from starboard, to the left from port', () => {
    expect(profile('ship', 90)).toBe(
      'on the left, white; in the middle, white, highest; on the right, white over green',
    );
    expect(profile('ship', 270)).toBe(
      'on the left, white over red; in the middle, white, highest; on the right, white',
    );
  });

  it('says the deck lights the profile draws, which the bearing view leaves out', () => {
    // an anchored 120 m ship shows her all-round lights and illuminates
    // her decks; the profile draws all three
    const f = { ...factsOf('anchor'), 'fact:length_m': 120 };
    const lights = evaluateSignalsIn(jurisdiction, f).displays[0]!.lights;
    const placed = placeLights(lights, selectHull(f).spec, f, lightCatalog);
    expect(placed.map((l) => l.lightId)).toContain('light:deck_lights');
    expect(columnsText(en, profileColumns(placed, 90))).toBe(
      'on the left, white; in the middle, white; on the right, white, highest',
    );
    expect(columnsText(en, seenColumns(placed, 90))).toBe(
      'on the left, white; on the right, white, highest',
    );
  });
});

describe('scene text equivalent: the views', () => {
  const { facts, lights } = at('ship');

  it('says what the 60 m power vessel’s lights-only aside draws', () => {
    // white high on the left, green low in the middle, white on the right
    const f = { ...factsOf('ship'), 'fact:length_m': 60 };
    const d = evaluateSignalsIn(jurisdiction, f).displays[0]!;
    const out = html(
      <Scene
        presentation="mini"
        facts={f}
        lights={d.lights}
        settings={{ view: 'model', theta: 45 }}
      />,
    );
    expect(out).toContain(
      'aria-label="From 45 degrees, on her starboard bow: on the left, white, highest; in the middle, green; on the right, white"',
    );
  });

  it('labels the exam views as images', () => {
    const bearing = html(
      <Scene
        presentation="mini"
        facts={facts}
        lights={lights}
        settings={{ view: 'model', theta: 45 }}
      />,
    );
    expect(bearing).toContain(
      'role="img" aria-label="From 45 degrees, on her starboard bow: on the left, white, highest; in the middle, green; on the right, white"',
    );
    const side = html(
      <Scene
        presentation="mini"
        facts={facts}
        lights={lights}
        settings={{ view: 'profile', theta: 90 }}
      />,
    );
    expect(side).toContain(
      'role="img" aria-label="Seen from her starboard side: on the left, white; in the middle, white, highest; on the right, white over green"',
    );
  });

  // the lower light alone in frame would show one light under words that
  // name two
  describe.each([
    ['fishing', 'propulsion:power', 'activity:fishing'] as const,
    ['trawling', 'propulsion:power', 'activity:trawling'] as const,
    ['sailing', 'propulsion:sail', 'activity:none'] as const,
  ])('a short vessel, %s', (_, propulsion, activity) => {
    it.each([2, 3, 5, 8, 12])('%i m: every light is inside the frame', (m) => {
      const f: FactRecord = {
        'fact:propulsion': propulsion,
        'fact:activity': activity,
        'fact:position': 'position:underway',
        'fact:making_way': true,
        'fact:length_m': m,
      };
      for (const { lights: shown } of evaluateSignalsIn(jurisdiction, f)
        .displays)
        for (const view of ['model', 'profile'] as const) {
          const out = html(
            <Scene
              presentation="mini"
              facts={f}
              lights={shown}
              settings={{ view, theta: 45 }}
            />,
          );
          const [, x, y, w, h] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/
            .exec(out)!
            .map(Number);
          expect(w! / h!).toBeCloseTo(440 / 240);
          const r = view === 'model' ? '5.5' : '5';
          const discs = [
            ...out.matchAll(
              new RegExp(`cx="([^"]+)" cy="([^"]+)" r="${r}"`, 'g'),
            ),
          ];
          expect(discs.length).toBeGreaterThan(0);
          for (const [, cx, cy] of discs) {
            expect(Number(cy) - Number(r)).toBeGreaterThanOrEqual(y!);
            expect(Number(cy) + Number(r)).toBeLessThanOrEqual(y! + h!);
            expect(Number(cx) - Number(r)).toBeGreaterThanOrEqual(x!);
            expect(Number(cx) + Number(r)).toBeLessThanOrEqual(x! + w!);
          }
        }
    });
  });

  it('keeps the plain frame where her lights already fit it', () => {
    const out = html(
      <Scene
        presentation="mini"
        facts={facts}
        lights={lights}
        settings={{ view: 'model', theta: 45 }}
      />,
    );
    expect(out).toContain('viewBox="0 0 440 240"');
  });

  it('keeps θ and the aspect out of a card that asks for them', () => {
    const out = html(
      <Scene
        presentation="mini"
        facts={facts}
        lights={lights}
        settings={{ view: 'model', theta: 135 }}
        hideBearing
      />,
    );
    const label = /aria-label="([^"]*)"/.exec(out)?.[1];
    expect(label).toBe('Her lights: white');
  });

  // top to bottom only: the 3D camera's perspective, not the flat view's,
  // decides what stands left and right there
  it('describes the full scene: her display, then what θ shows', () => {
    const out = html(
      <Scene
        facts={facts}
        lights={lights}
        settings={{ view: 'model', theta: 90 }}
      />,
    );
    const id = /aria-describedby="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    const desc = new RegExp(`id="${id}"[^>]*>([^<]*)<`).exec(out)?.[1];
    expect(desc).toMatch(
      /^Her lights: .*masthead.*sidelights.*sternlight\. From 90 degrees, on her starboard beam: white over white over green$/,
    );
  });
});

describe('Sandbox announcement', () => {
  const region = (patch: Parameters<typeof stateWith>[0]) => {
    Object.assign(useApp.getInitialState(), { state: stateWith(patch) });
    const out = html(<Sandbox />);
    return /<p class="sr-only" role="status" aria-live="polite">([^<]*)<\/p>/.exec(
      out,
    )?.[1];
  };
  const count = (facts: FactRecord) => {
    const n = evaluateSignalsIn(jurisdiction, facts).displays.length;
    return `${n} lawful display${n === 1 ? '' : 's'}`;
  };

  it('holds the display count, the display shown and its rule, politely', () => {
    const text = region({});
    expect(text).toMatch(
      new RegExp(`^${count(DEFAULT_STATE.facts)}\\. Shown: .+; .+ · .+ · .+$`),
    );
  });

  it('stays the same as θ turns, so a slider step reads nothing out', () => {
    const facts = factsOf('ship');
    const ahead = region({ facts, sandbox: { theta: 0 } });
    const abeam = region({ facts, sandbox: { theta: 90 } });
    expect(ahead).toBeTruthy();
    expect(abeam).toBe(ahead);
  });

  it('changes with the facts that change the answer', () => {
    const ship = region({ facts: factsOf('ship') });
    const sloop = region({ facts: factsOf('sloop') });
    expect(ship).toMatch(new RegExp(`^${count(factsOf('ship'))}\\.`));
    expect(sloop).toMatch(new RegExp(`^${count(factsOf('sloop'))}\\.`));
    expect(sloop).not.toBe(ship);
  });
});
