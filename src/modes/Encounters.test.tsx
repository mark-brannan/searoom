// Encounters (searoom#91), against its done-when: every preset renders
// with the correct aspect in the bearing view and the correct arcs in plan,
// and the situation round-trips through the URL.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { bearingLabel, bearingTheta, lightsInView, selectHull } from 'nav-wright';
import type { Aspect } from 'nav-wright';
import { Encounters } from './Encounters';
import { withKeyValue } from '../components/SituationControls';
import { catalogs } from '../i18n';
import { lights as lightCatalog } from '../data/colregs';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { citeOf, encounterIn } from '../engine/encounter';
import { evaluateSignalsIn } from '../engine/evaluate';
import {
  SITUATION_KEYS,
  keyId,
  pairScene,
  withDerived,
  withRestricted,
  withTargetHeading,
} from '../engine/situation';
import type { Situation } from '../engine/situation';
import type { FactRecord } from '../engine/types';
import { placeLights } from '../render/navWright';
import { useApp } from '../state/store';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { deserialize, serialize, stateWith } from '../state/urlState';

const preset = (id: string): Situation =>
  ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;

function placed(facts: FactRecord) {
  const hull = selectHull(facts);
  const lights = evaluateSignalsIn(BASE_JURISDICTION, facts).displays[0]!.lights;
  return placeLights(lights, hull.spec, facts, lightCatalog);
}

/** Her distinct arcs of visibility, by colour: what the plan draws as rings. */
const ringCount = (facts: FactRecord) =>
  new Set(
    placed(facts)
      .filter((l) => l.arc !== null)
      .map((l) => `${l.color}:${l.arc!.from_deg}:${l.arc!.to_deg}`),
  ).size;

/** θ and the colours own ship sees of the target, as the bearing view draws them. */
function seen(s: Situation) {
  const p = pairScene(s)!;
  const theta = bearingTheta({
    ownHeading: p.ownHeading,
    targetHeading: p.targetHeading,
    relativeBearing: p.relativeBearing,
    rangeM: p.rangeM,
  });
  const colours = new Set(lightsInView(placed(p.targetFacts), theta).map((l) => l.color));
  return { theta, aspect: bearingLabel(theta), colours };
}

function render(situation: Situation): string {
  // server rendering reads the store's initial snapshot, not its live one
  Object.assign(useApp.getInitialState(), {
    state: stateWith({ mode: 'encounters', encounters: { situation } }),
  });
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <Encounters />
    </IntlProvider>,
  );
}

describe('Encounters presets: what own ship sees of her', () => {
  const cases: [string, Aspect, { red: boolean; green: boolean }][] = [
    ['crossing-starboard', 'port-bow', { red: true, green: false }],
    ['crossing-port', 'starboard-bow', { red: false, green: true }],
    ['head-on', 'ahead', { red: true, green: true }],
    ['overtaking', 'astern', { red: false, green: false }],
    ['sail-opposite-tacks', 'port-bow', { red: true, green: false }],
    ['sail-same-tack-windward', 'starboard-beam', { red: false, green: true }],
    ['power-sail', 'port-bow', { red: true, green: false }],
    ['channel-sail-ship', 'ahead', { red: true, green: false }],
    ['tss-ferry-crossing', 'starboard-bow', { red: false, green: true }],
    ['tss-fishing-lane', 'port-beam', { red: true, green: true }],
  ];

  it('covers every preset the issues name', () => {
    expect(ENCOUNTER_PRESETS.map((p) => p.id).sort()).toEqual(
      cases.map(([id]) => id).sort(),
    );
  });

  for (const [id, aspect, { red, green }] of cases)
    it(`${id}: own ship is ${aspect}, sees red ${red}, green ${green}`, () => {
      const v = seen(preset(id));
      expect(v.aspect).toBe(aspect);
      expect(v.colours.has('red')).toBe(red);
      expect(v.colours.has('green')).toBe(green);
    });

  it('from astern she shows only white', () => {
    expect([...seen(preset('overtaking')).colours]).toEqual(['white']);
  });

  it('every preset states an aspect that agrees with its headings', () => {
    for (const p of ENCOUNTER_PRESETS) {
      const aspect = p.situation.other!.geo!['geo:rel_bearing_deg']!;
      expect(Math.abs(aspect - seen(p.situation).theta) % 360).toBeCloseTo(0, 6);
    }
  });

  it('turning the target changes which sidelight own ship sees', () => {
    const s = preset('crossing-starboard');
    expect(seen(s).colours.has('red')).toBe(true);
    // she turns to head straight across from port to starboard: now green
    const turned = withTargetHeading(s, 135);
    expect(seen(turned).colours.has('green')).toBe(true);
    expect(seen(turned).colours.has('red')).toBe(false);
    expect(turned.other!.geo!['geo:rel_bearing_deg']).toBeCloseTo(seen(turned).theta, 6);
  });
});

describe('Encounters scene', () => {
  for (const p of ENCOUNTER_PRESETS)
    it(`${p.id}: plan draws both vessels with their own arcs, and the bearing view`, () => {
      const html = render(p.situation);
      const scene = pairScene(p.situation)!;
      expect(html).toContain('data-vessel="own"');
      expect(html).toContain('data-vessel="target"');
      expect(html).toContain(`rotate(${scene.ownHeading})`);
      expect(html).toContain(`rotate(${scene.targetHeading})`);
      expect(html).toContain('data-line-of-bearing');
      // one ring per distinct arc and colour, for each vessel
      const rings = ringCount(scene.ownFacts) + ringCount(scene.targetFacts);
      const planSvg = html.slice(html.indexOf('scene-pair-svg'));
      const planOnly = planSvg.slice(0, planSvg.indexOf('</svg>'));
      expect(planOnly.match(/opacity="0.35"/g)?.length).toBe(rings);
      expect(html).toMatch(new RegExp(`aria-checked="true"[^>]*data-preset="${p.id}"`));
      // one encounter preset on; the groups below the gallery are their own
      const gallery = html.slice(0, html.indexOf('encounter-visibility'));
      expect(gallery.match(/aria-checked="true"/g)?.length).toBe(1);
      expect(html).toContain('encounter-bearing');
    });

  it('says so when the record lacks what the scene needs', () => {
    const s = preset('head-on');
    const html = render({ ...s, pair: {} });
    expect(html).toContain(catalogs.en['encounters.incomplete']);
    expect(html).not.toContain('scene-pair-svg');
  });
});

describe('Encounters URL state', () => {
  const state = (situation: Situation) =>
    stateWith({ mode: 'encounters', encounters: { situation } });

  it('a preset travels by name and comes back whole', () => {
    for (const p of ENCOUNTER_PRESETS) {
      const hash = serialize(state(p.situation));
      // the Sandbox's own vessel rides every URL, as it always has
      expect(hash).toMatch(new RegExp(`^#/encounters/${p.id}(\\?|$)`));
      expect(hash).not.toMatch(/(self|other|pair)\./);
      expect(deserialize(hash).encounters.situation).toEqual(p.situation);
    }
  });

  it('any other situation travels one param per schema key, and round-trips', () => {
    // as the mode writes it: the derived geometry follows her new heading
    const s = withDerived(withTargetHeading(preset('sail-same-tack-windward'), 330));
    const hash = serialize(state(s));
    expect(hash).toMatch(/^#\/encounters\?/);
    const params = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
    expect(params.get('self.kin.heading_deg')).toBe('300');
    expect(params.get('other.kin.heading_deg')).toBe('330');
    expect(params.get('self.kin.wind_side')).toBe('starboard');
    expect(params.get('self.geo.windward')).toBe('1');
    expect(params.get('other.geo.windward')).toBe('0');
    expect(params.get('pair.geo.range_m')).toBe('926');
    expect(params.get('self.fact.propulsion')).toBe('sail');
    expect(params.get('other.fact.length_m')).toBe('12');
    expect(deserialize(hash).encounters.situation).toEqual(s);
  });

  it('carries env, positions and acts the schema names', () => {
    const base = preset('head-on');
    const s: Situation = {
      ...base,
      self: {
        ...base.self,
        kin: { ...base.self.kin, 'kin:position': { latitude: 60.1, longitude: 24.9 } },
        act: { 'act:alter_course': 'alter_course:starboard' },
      },
      pair: { ...base.pair, env: { 'env:narrow_channel': true } },
    };
    const hash = serialize(state(s));
    const params = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
    expect(params.get('self.kin.position')).toBe('60.1,24.9');
    expect(params.get('self.act.alter_course')).toBe('starboard');
    expect(params.get('pair.env.narrow_channel')).toBe('1');
    expect(deserialize(hash).encounters.situation).toEqual(s);
  });

  it('a junk value leaves the key as the preset had it', () => {
    const s = deserialize(
      '#/encounters/head-on?other.kin.heading_deg=abc&self.kin.wind_side=up&other.fact.propulsion=jet',
    ).encounters.situation;
    expect(s).toEqual(preset('head-on'));
  });

  it('a query refines the preset it names', () => {
    const s = deserialize('#/encounters/head-on?other.kin.heading_deg=170').encounters
      .situation;
    expect(s.other!.kin!['kin:heading_deg']).toBe(170);
    expect(s.self).toEqual(preset('head-on').self);
    // her aspect follows her heading, so the record stays one two vessels can occupy
    expect(s.other!.geo!['geo:rel_bearing_deg']).toBe(10);
  });

  it('another mode keeps the situation out of its URL', () => {
    const s = stateWith({
      mode: 'sandbox',
      encounters: { situation: withTargetHeading(preset('head-on'), 170) },
    });
    expect(serialize(s)).not.toContain('kin.');
  });
});

describe('Encounters playback (searoom#96)', () => {
  it('opens at the start of the run, paused, with the CPA and the helm', () => {
    const html = render(preset('crossing-starboard'));
    expect(html).toContain('id="encounter-time"');
    expect(html).toContain('data-playing="false"');
    expect(html).toContain('data-helm="starboard"');
    expect(html).toMatch(/id="helm-course"[^>]*value="0"|value="0"[^>]*id="helm-course"/);
    expect(html).toContain('0:00');
  });

  it('offers no run when the record lacks what a run needs', () => {
    const s = preset('head-on');
    const html = render({ ...s, pair: {} });
    expect(html).not.toContain('id="encounter-time"');
  });
});

// searoom#132's done-when: the channel preset shows the sailing vessel's 9(b)
// obligation with the channel drawn, and the same pair outside the channel
// shows plain Rule 18.
describe('Encounters: channels and traffic separation schemes', () => {
  const verdict = (s: Situation) => {
    const { situation, roles, overridden } = encounterIn(BASE_JURISDICTION, s)!.evaluation;
    const lines = (rs: typeof roles.self) => rs.map((r) => ({ role: r.role, cite: citeOf(r.by) }));
    return {
      situation,
      self: lines(roles.self),
      other: lines(roles.other),
      overridden: overridden.map((o) => ({ cite: citeOf(o.id), by: citeOf(o.by) })),
    };
  };
  const withEnv = (s: Situation, env: NonNullable<Situation['pair']>['env']) => ({
    ...s,
    pair: { ...s.pair, env },
  });

  it('in the channel, the sailing vessel must not impede the ship (9(b))', () => {
    const s = preset('channel-sail-ship');
    expect(verdict(s).self).toEqual([{ role: 'role:shall-not-impede', cite: '9(b)' }]);
    expect(verdict(s).overridden).toContainEqual({ cite: '18(a)(iv)', by: '9(b)' });
    const html = render(s);
    expect(html).toContain('data-env="narrow-channel"');
    expect(html).toContain('data-env-backdrop');
    expect(html).toContain('data-water="narrow_channel"');
    expect(html).toMatch(/data-seat="self"><span class="badge role shall-not-impede"/);
    expect(html).toMatch(/data-cite="9\(b\)" data-live="true"/);
    // one roles panel on the page
    expect(html.match(/data-seat="self"><span class="badge role/g)?.length).toBe(1);
  });

  it('the same pair outside the channel is plain Rule 18: the ship gives way', () => {
    const s = withEnv(preset('channel-sail-ship'), { 'env:narrow_channel': false });
    expect(verdict(s).self).toEqual([{ role: 'role:stand-on', cite: '18(a)(iv)' }]);
    expect(verdict(s).other).toEqual([{ role: 'role:give-way', cite: '18(a)(iv)' }]);
    expect(verdict(s).overridden).toEqual([]);
    const html = render(s);
    expect(html).not.toContain('data-env-backdrop');
    expect(html).not.toContain('data-water');
  });

  it('a ferry crossing the lane is a plain crossing, with Rule 10 beside it', () => {
    const s = preset('tss-ferry-crossing');
    expect(verdict(s).situation).toBe('situation:crossing');
    expect(verdict(s).other).toEqual([{ role: 'role:give-way', cite: '15(a)' }]);
    const html = render(s);
    expect(html).toContain('data-env="traffic-lane"');
    expect(html).toContain('data-env-separation');
    for (const c of ['10(b)', '10(c)', '10(i)', '10(j)'])
      expect(html).toContain(`data-cite="${c}"`);
  });

  it('a trawler in the lane must not impede the ship following it (10(i))', () => {
    const s = preset('tss-fishing-lane');
    expect(verdict(s).other).toEqual([{ role: 'role:shall-not-impede', cite: '10(i)' }]);
    expect(verdict(s).overridden).toContainEqual({ cite: '18(a)(iii)', by: '10(i)' });
    expect(render(s)).toMatch(/data-cite="10\(i\)" data-live="true"/);
    // out of the scheme, Rule 18 has the ship keep out of her way
    const open = withEnv(s, {});
    expect(verdict(open).self).toEqual([{ role: 'role:give-way', cite: '18(a)(iii)' }]);
  });

  it('a small power vessel in the lane must not impede a ship following it (10(j))', () => {
    const base = preset('tss-ferry-crossing');
    const s: Situation = {
      ...base,
      other: { ...base.other!, fact: { ...base.other!.fact, 'fact:length_m': 15 } },
    };
    expect(verdict(s).other).toContainEqual({ role: 'role:shall-not-impede', cite: '10(j)' });
  });

  it('every preset gives the pair its roles, and only the water it names', () => {
    for (const p of ENCOUNTER_PRESETS) {
      const v = verdict(p.situation);
      const env = p.situation.pair?.env ?? {};
      expect(render(p.situation).match(/data-water=/g)?.length ?? 0, p.id).toBe(
        Object.values(env).filter(Boolean).length,
      );
      // head-on assigns no give-way: each alters to starboard (14(a))
      if (p.id !== 'head-on') expect(v.self.length + v.other.length, p.id).toBeGreaterThan(0);
    }
  });
});

// searoom#131's done-when: toggling visibility on the crossing preset replaces
// the Rule 15 verdict with Rule 19(d) guidance, and the radar picture shows
// the same geometry.
describe('Encounters in restricted visibility', () => {
  const fog = (id: string) => withRestricted(preset(id), true);

  it('the crossing preset moves from Rule 15 to Rule 19(d)', () => {
    const clear = render(preset('crossing-starboard'));
    expect(clear).toContain('Crossing, Rule 15');
    expect(clear).toContain('data-cites="16 15(a)"');
    const html = render(fog('crossing-starboard'));
    expect(html).toContain('Restricted visibility, Rule 19');
    expect(html).not.toContain('Rule 15');
    expect(html).toContain('data-line="radarAlone" data-cites="19(d)"');
    expect(html).toContain('data-line="portForward" data-cites="19(d)(i)"');
    expect(html).toContain('class="deciding" data-entry="rule:19a"');
    for (const c of ['19(b)', '19(d)(ii)', '19(e)', '35(a)'])
      expect(html).toContain(`<strong>${c}</strong>`);
  });

  for (const { id, situation } of ENCOUNTER_PRESETS)
    it(`${id}: no give-way or stand-on label, and no lights to see`, () => {
      const html = render(fog(id));
      for (const role of ['give-way', 'stand-on']) {
        expect(render(situation).includes(`badge role ${role}`), role).toBe(
          encounterIn(BASE_JURISDICTION, situation)!.evaluation.roles.self
            .concat(encounterIn(BASE_JURISDICTION, situation)!.evaluation.roles.other)
            .some((r) => r.role === `role:${role}`),
        );
        expect(html, role).not.toContain(`badge role ${role}`);
        expect(html, role).not.toContain(`>${catalogs.en[`role.${role}`]}<`);
      }
      expect(html).not.toContain('scene-pair-svg');
      expect(html).not.toContain('encounter-bearing');
      expect(html).toContain('data-unseen');
      // still the preset it was
      expect(html).toMatch(new RegExp(`aria-checked="true"[^>]*data-preset="${id}"`));
    });

  it('a duty not to impede is Rule 9, which no visibility lifts', () => {
    const html = render(fog('channel-sail-ship'));
    expect(html).toMatch(/data-seat="self"><span class="badge role shall-not-impede"/);
    expect(html).toMatch(/data-cite="9\(b\)" data-live="true"/);
  });

  it('each vessel sounds her own Rule 35 signal', () => {
    const html = render(fog('power-sail'));
    const unseen = html.slice(html.indexOf('data-unseen'), html.indexOf('roles-panel'));
    expect(unseen).toContain('(35(c))');
    expect(html.slice(html.indexOf('conduct-strip'))).toContain('(35(a))');
  });

  it('under 12 m she may make another sound signal instead', () => {
    const s = fog('power-sail');
    const small = {
      ...s,
      other: { ...s.other!, fact: { ...s.other!.fact, 'fact:length_m': 9 } },
    };
    const html = render(small);
    expect(html).toContain('35(j) does not oblige her');
    expect(html).not.toContain('(35(c))');
  });

  it('not in sight is Rule 19, and says when it takes the visibility as given', () => {
    const s = preset('crossing-starboard');
    const unstated = {
      ...s,
      pair: { ...s.pair, geo: { ...s.pair!.geo, 'geo:in_sight': false } },
    };
    const assumed = catalogs.en['encounters.visibility.assumed']!;
    expect(render(unstated)).toContain('data-line="radarAlone"');
    expect(render(unstated)).toContain(assumed);
    expect(render(fog('crossing-starboard'))).not.toContain(assumed);
    // "in or near": one vessel in it is enough
    const { other } = fog('crossing-starboard');
    expect(render({ ...unstated, other })).not.toContain(assumed);
  });

  it('goes and comes back whole, and travels in the URL', () => {
    for (const p of ENCOUNTER_PRESETS) {
      expect(withRestricted(fog(p.id), false)).toEqual(p.situation);
      const state = stateWith({ mode: 'encounters', encounters: { situation: fog(p.id) } });
      expect(deserialize(serialize(state)).encounters.situation).toEqual(fog(p.id));
    }
  });
});

// searoom#95's done-when: every key in the situation schema is settable in
// the UI, and derived values update live.
describe('Encounters situation controls', () => {
  it('renders one control for every key in the situation schema', () => {
    const html = render(preset('crossing-starboard'));
    for (const k of SITUATION_KEYS) expect(html).toContain(`data-key="${keyId(k)}"`);
    expect(html.match(/class="situation-key"/g)?.length).toBe(SITUATION_KEYS.length);
    // and each vessel's fact record, with a Sandbox preset per vessel
    expect(html).toContain('id="self-length"');
    expect(html).toContain('id="other-length"');
    expect(html.match(/data-preset="trawler"/g)?.length).toBe(2);
  });

  it('shows a derived key as derived, and an unset one as not stated', () => {
    const html = render(preset('crossing-starboard'));
    const cpa = html.slice(html.indexOf('data-key="pair:geo:cpa_m"'));
    expect(cpa.slice(0, cpa.indexOf('</div>'))).toMatch(/readOnly|readonly/);
    expect(html).toContain(catalogs.en['situation.derived']);
    const channel = html.slice(html.indexOf('data-key="pair:env:narrow_channel"'));
    expect(channel.slice(0, channel.indexOf('</select>'))).toMatch(/value="" selected/);
  });

  it('a value typed before its inputs are complete is kept once they are', () => {
    const key = (subject: string, k: string) =>
      SITUATION_KEYS.find((x) => x.subject === subject && x.key === k)!;
    // an exam problem: range, bearing and CPA stated, the motion entered after
    let s: Situation = { self: { fact: preset('head-on').self.fact } } as Situation;
    let direct: string[] = [];
    const set = (subject: string, k: string, v: unknown) => {
      const next = withKeyValue(s, direct, key(subject, k), v);
      s = withDerived(next.situation, next.direct);
      direct = next.direct;
    };
    set('pair', 'geo:range_m', 3704);
    set('self', 'geo:rel_bearing_deg', 45);
    set('pair', 'geo:cpa_m', 0);
    expect(direct).toContain('pair:geo:cpa_m');
    set('self', 'kin:heading_deg', 0);
    set('self', 'kin:sog_kn', 12);
    set('other', 'kin:heading_deg', 250);
    set('other', 'kin:sog_kn', 12);
    expect(s.pair!.geo!['geo:cpa_m']).toBe(0);
    // the TCPA was never typed, so it follows the motion
    expect(s.pair!.geo!['geo:tcpa_s']).toBeGreaterThan(0);
    // clearing the CPA hands it back to the derivation
    set('pair', 'geo:cpa_m', undefined);
    expect(direct).not.toContain('pair:geo:cpa_m');
    expect(s.pair!.geo!['geo:cpa_m']).toBeGreaterThan(100);
  });

  it('still offers the controls when the record lacks what the scene needs', () => {
    const html = render({ ...preset('head-on'), pair: {} });
    expect(html).toContain(catalogs.en['encounters.incomplete']);
    expect(html).toContain('data-key="pair:geo:range_m"');
  });
});
