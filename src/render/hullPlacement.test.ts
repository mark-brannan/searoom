// Every hull's drawn lights against Annex I (searoom#94).
//
// The lights are placed the way every view places them (placeLights in
// navWright.ts), turned into metres by nav-wright's lightPosition, and
// measured against the paragraphs of colregs' geometry.json. Nothing here
// reads the `heightM` or `basis` the placement claims for itself: a light
// is judged by where it is drawn. The figures are the data's, never copied.
//
// Heights "above the hull" and "above the gunwale" are measured from the
// drawn deck line, the hull's sideLightZ, as the rules panel words them.
//
// Not checked: what the drawing cannot show or the text leaves to judgment
// ("in all normal conditions of trim" in 2(b), "as far forward as is
// practicable" in 3(d)); a combined lantern on a power-driven vessel, 2(h),
// which no display asks for; 2(e), the towing or pushing vessel's vertical-line
// masthead lights sharing the forward or after masthead position (and the 4.5 m
// rise on an aftermast), left out for now; and seats on a mesh, which annexISeats.test.ts and
// meshLightSeating.test.ts cover.

import { describe, expect, it } from 'vitest';
import { selectHull } from 'nav-wright';
import type { HullSpec, PlacedLight } from 'nav-wright';
import { lightPosition } from 'nav-wright/profile';
import { evaluateSignalsIn } from '../engine/evaluate';
import type { FactRecord } from '../engine/types';
import { geometry, lights as lightCatalog } from '../data/colregs';
import { PRESETS } from '../data/presets';
import { HULL_SCENES } from './hullScenes';
import { placeLights } from './navWright';

type Seat = [number, number, number];
type Range = { gte?: number; lt?: number };

interface Para {
  cite: string;
  jurisdiction?: string;
  when?: Record<string, string | string[] | Range>;
  applies_to_entries?: string[];
  min_m?: number | null;
  max_m?: number;
  min_above_sidelights_m?: number;
  max_fraction_of_masthead_height?: number;
  min_spacing_m?: number;
  lowest_light?: { min_m: number };
  min_multiple_of_pair_spacing?: number;
  also?: { when: Para['when']; min_m: number };
  min_offset_from_centerline_m?: number;
  min_fraction_of_length?: number;
  need_not_exceed_m?: number;
  forward_light_max_fraction_of_length_from_stem?: number;
  horizontal_from_identity_lights_m?: { min: number; max: number };
  horizontal_from_ram_lights_m?: { min: number };
}

const PARAS = [
  'vertical_positioning',
  'horizontal_positioning',
  'direction_indicating',
].flatMap((k) => geometry[k] as Para[]);

function holds(when: Para['when'], facts: FactRecord): boolean {
  return Object.entries(when ?? {}).every(([fact, want]) => {
    const have = (facts as Record<string, unknown>)[fact];
    if (Array.isArray(want)) return want.includes(have as string);
    if (typeof want === 'string') return have === want;
    return (
      typeof have === 'number' &&
      have >= (want.gte ?? -Infinity) &&
      have < (want.lt ?? Infinity)
    );
  });
}

/** Metres of slack for floating point. */
const EPS = 1e-6;

interface Drawn {
  hull: HullSpec;
  facts: FactRecord;
  length: number;
  placed: PlacedLight[];
  /** `seats[i]` belongs to `placed[i]`: x forward, y up, z to starboard. */
  seats: Seat[];
}

/** Every Annex I requirement these seats break, as `cite: what`. */
function breaches({ hull, facts, length, placed, seats }: Drawn): string[] {
  const out: string[] = [];
  const deck = lightPosition({ fx: 0, py: 0, z: hull.sideLightZ }, length)[1];
  const all = placed.map((l, i) => ({
    l,
    x: seats[i]![0],
    h: seats[i]![1] - deck,
    z: seats[i]![2],
  }));
  type At = (typeof all)[number];

  // The paragraph, when it speaks of this vessel.
  const para = (cite: string) =>
    PARAS.find(
      (p) => p.cite === cite && !p.jurisdiction && holds(p.when, facts),
    );
  const need = (ok: boolean, cite: string, what: string) => {
    if (!ok) out.push(`${cite}: ${what}`);
  };
  const atLeast = (got: number, min: number, cite: string, what: string) =>
    need(
      got >= min - EPS,
      cite,
      `${what} ${got.toFixed(2)} m, at least ${min.toFixed(2)}`,
    );
  const atMost = (got: number, max: number, cite: string, what: string) =>
    need(
      got <= max + EPS,
      cite,
      `${what} ${got.toFixed(2)} m, at most ${max.toFixed(2)}`,
    );
  const hs = (ls: At[]) => ls.map((a) => a.h);
  const top = (ls: At[]) => Math.max(...hs(ls));
  const low = (ls: At[]) => Math.min(...hs(ls));

  // Which light is which comes from the display's own words, kept in the
  // key, never from where the light was put.
  const mast = all.filter((a) => a.l.lightId === 'light:masthead');
  const after = mast.filter((a) => a.l.key.includes('abaft'));
  const fwd = mast.filter((a) => !after.includes(a));
  const sides = all.filter((a) => a.l.lightId.startsWith('light:sidelight'));
  const apart = sides.filter((a) => !a.l.combined);
  const of = (p?: Para) =>
    all.filter(
      (a) =>
        a.l.lightId === 'light:all_round' &&
        p?.applies_to_entries?.includes(a.l.sourceEntry),
    );

  // 2(a)(i) and 2(c) speak of the forward masthead light, or the only one
  const first = fwd.length > 0 ? fwd : after;
  if (first.length > 0) {
    // not less than the breadth, though never more than max_m
    const a1 = para('AnxI.2(a)(i)');
    if (a1)
      atLeast(
        top(first),
        Math.min(Math.max(a1.min_m!, hull.beam * length), a1.max_m!),
        a1.cite,
        'forward or only masthead light above the hull',
      );
    const c = para('AnxI.2(c)');
    if (c)
      atLeast(top(first), c.min_m!, c.cite, 'masthead light above the gunwale');
  }
  if (fwd.length > 0) {
    const g = para('AnxI.2(g)');
    if (g && apart.length > 0)
      atMost(
        top(apart),
        g.max_fraction_of_masthead_height! * top(fwd),
        g.cite,
        'sidelights above the hull',
      );
  }

  // 2(d) speaks of 23(d)(i)'s all-round light too
  const d = para('AnxI.2(d)');
  const upper = [
    ...fwd,
    ...all.filter((a) => a.l.key.startsWith('rule:23d_i:light:all_round')),
  ];
  if (d && upper.length > 0 && sides.length > 0)
    atLeast(
      top(upper) - top(sides),
      d.min_above_sidelights_m!,
      d.cite,
      'masthead light above the sidelights',
    );

  const a2 = para('AnxI.2(a)(ii)');
  if (a2 && fwd.length > 0 && after.length > 0)
    atLeast(
      low(after) - top(fwd),
      a2.min_m!,
      a2.cite,
      'after masthead light above the forward one',
    );

  // 2(e): the masthead lights of a vessel towing or pushing, in the place of
  // her forward one. The paragraph allows the after mast too, 4.5 m higher;
  // no drawing puts them there, so one that does fails here and is looked at.
  const e = para('AnxI.2(e)');
  const [station] = lightPosition({ fx: hull.mastX, py: 0, z: 0 }, length);
  for (const a of mast)
    if (e && a.l.sourceEntry.startsWith('rule:24'))
      need(
        Math.hypot(a.x - station, a.z) < EPS,
        e.cite,
        'towing masthead light not in the place of the forward one',
      );

  // 2(f)(i), but for the all-round lights 2(f)(ii) lets above or between
  const spared = of(para('AnxI.2(f)(ii)'));
  const mast23 = mast.filter((a) => a.l.sourceEntry.startsWith('rule:23a'));
  if (mast23.length > 0)
    for (const a of all)
      if (!mast.includes(a) && !spared.includes(a))
        need(
          a.h < low(mast23) - EPS,
          'AnxI.2(f)(i)',
          `${a.l.lightId} not below the masthead lights`,
        );

  // 2(i): lights one entry prescribes in a vertical line, and the towing
  // light over the sternlight
  const spacing = para('AnxI.2(i)(i)') ?? para('AnxI.2(i)(ii)');
  const towing = all.filter((a) => a.l.lightId === 'light:towing');
  const lines = new Map<string, At[]>();
  for (const a of all) {
    const id = a.l.lightId;
    if (id !== 'light:masthead' && id !== 'light:all_round') continue;
    // not in a line: the yard lights of 27(f), the anchor lights of 30(a)
    if (/yard|fore part|stern/.test(a.l.key)) continue;
    // 27(d)'s pairs are a line each, told apart by colour
    const side = a.l.key.includes('side on which') ? a.l.color : '';
    const key = `${a.l.sourceEntry}:${id}:${after.includes(a)}:${side}:${a.l.key.includes('direction of the gear')}`;
    lines.set(key, [...(lines.get(key) ?? []), a]);
  }
  const stern = all.filter((a) => a.l.lightId === 'light:sternlight');
  if (towing.length > 0) lines.set('towing', [...towing, ...stern]);
  for (const [key, line] of lines) {
    if (line.length < 2 || !spacing) continue;
    const down = [...line].sort((a, b) => b.h - a.h);
    const gaps = down.slice(1).map((a, i) => down[i]!.h - a.h);
    const name = key.split(':').slice(0, 2).join(':');
    atLeast(
      Math.min(...gaps),
      spacing.min_spacing_m!,
      spacing.cite,
      `${name} spacing`,
    );
    need(
      down.every((a) => Math.hypot(a.x - down[0]!.x, a.z - down[0]!.z) < EPS),
      spacing.cite,
      `${name} not in a vertical line`,
    );
    if (towing.length === 0)
      atLeast(
        low(line),
        spacing.lowest_light!.min_m,
        spacing.cite,
        `${name} lowest light`,
      );
    if (line.length === 3)
      need(
        Math.abs(gaps[0]! - gaps[1]!) < EPS,
        'AnxI.2(i)(iii)',
        `${name} not equally spaced`,
      );
  }

  // 2(j) and 4(a): the fishing pair, and the light toward the gear
  const j = para('AnxI.2(j)');
  const pair = of(j);
  if (j && pair.length === 2) {
    const sideH = apart.length > 0 ? top(apart) : 0;
    atLeast(
      low(pair) - sideH,
      j.min_multiple_of_pair_spacing! * (top(pair) - low(pair)),
      j.cite,
      'lower fishing light above the sidelights',
    );
    const a = para('AnxI.4(a)');
    for (const gear of of(a)) {
      const away = Math.hypot(gear.x - pair[0]!.x, gear.z - pair[0]!.z);
      const { min, max } = a!.horizontal_from_identity_lights_m!;
      atLeast(away, min, a!.cite, 'gear light from the fishing pair');
      atMost(away, max, a!.cite, 'gear light from the fishing pair');
      atMost(gear.h, low(pair), a!.cite, 'gear light height');
      atLeast(gear.h, sideH, a!.cite, 'gear light height');
    }
  }

  // 2(k): two anchor lights
  const k = para('AnxI.2(k)');
  const anchors = of(k);
  const fore = anchors.filter((a) => a.l.key.includes('fore part'));
  const aft = anchors.filter((a) => !fore.includes(a));
  if (k && fore.length > 0 && aft.length > 0) {
    atLeast(
      low(fore) - top(aft),
      k.min_m!,
      k.cite,
      'forward anchor light above the after one',
    );
    if (holds(k.also!.when, facts))
      atLeast(
        low(fore),
        k.also!.min_m,
        k.cite,
        'forward anchor light above the hull',
      );
  }

  // 3(c) and 4(b): the three lights of 27(b)(i)
  const c3 = para('AnxI.3(c)');
  const ram = of(c3);
  if (ram.length > 0) {
    if (fwd.length > 0 && after.length > 0)
      for (const a of ram)
        if (a.h > top(fwd) && a.h < low(after))
          atLeast(
            Math.abs(a.z),
            c3!.min_offset_from_centerline_m!,
            c3!.cite,
            'light off the centreline',
          );
    const b = para('AnxI.4(b)');
    for (const a of of(b)) {
      atLeast(
        Math.hypot(a.x - ram[0]!.x, a.z - ram[0]!.z),
        b!.horizontal_from_ram_lights_m!.min,
        b!.cite,
        '27(d) light from the 27(b)(i) lights',
      );
      atMost(a.h, low(ram), b!.cite, '27(d) light height');
    }
  }

  // 3(a), 3(b), 3(d): stations along the hull of a power-driven vessel. The
  // masthead light of 26(b)(ii) is an after one by its own words, so a
  // trawler that shows it alone has no forward light for these to speak of.
  if (facts['fact:propulsion'] === 'propulsion:power' && fwd.length > 0) {
    const fwdX = Math.max(...fwd.map((a) => a.x));
    const a3 = para('AnxI.3(a)')!;
    if (after.length > 0) {
      atMost(
        length / 2 - fwdX,
        a3.forward_light_max_fraction_of_length_from_stem! * length,
        a3.cite,
        'forward masthead light from the stem',
      );
      atLeast(
        fwdX - Math.min(...after.map((a) => a.x)),
        Math.min(a3.min_fraction_of_length! * length, a3.need_not_exceed_m!),
        a3.cite,
        'masthead lights apart',
      );
    }
    const b3 = para('AnxI.3(b)');
    if (b3 && apart.length > 0)
      atMost(
        Math.max(...apart.map((a) => a.x)) - fwdX,
        0,
        b3.cite,
        'sidelights ahead of the forward masthead light',
      );
    // under 20 m the text asks only "as far forward as is practicable"
    if (length >= 20 && fwd.length === 1 && after.length === 0)
      need(fwdX > 0, 'AnxI.3(d)', 'masthead light not forward of amidships');
  }

  return [...new Set(out)];
}

/** Every lawful display of a scene, bare and with every optional light on. */
function drawings(facts: FactRecord): Drawn[] {
  const hull = selectHull(facts).spec;
  const length = facts['fact:length_m'] as number;
  const { displays, optionalAdditions } = evaluateSignalsIn('intl', facts);
  const added = optionalAdditions.flatMap((a) => a.lights);
  return displays
    .flatMap((d) => [d.lights, [...d.lights, ...added]])
    .map((lights) => {
      const placed = placeLights(lights, hull, facts, lightCatalog);
      const seats = placed.map((l) => [...lightPosition(l, length)] as Seat);
      return { hull, facts, length, placed, seats };
    });
}

const at = (hull: string, extra: object): FactRecord =>
  ({ ...HULL_SCENES[hull], ...extra }) as FactRecord;

const OBSTRUCTED = {
  'fact:obstruction_exists': true,
  'fact:obstruction_side': 'obstruction_side:port',
};

/** One scene per hull, and those that bring out the paragraphs these miss.
 * The pusher's own scene leaves the composite unit open, which lights
 * nothing, so hers says it. */
const SCENES: Record<string, FactRecord> = {
  ...HULL_SCENES,
  pusher: at('pusher', { 'fact:composite_unit': false }),
  'ship preset, 55 m': PRESETS.find((p) => p.id === 'ship')!.facts,
  'power-small, 8 m': at('power-small', { 'fact:length_m': 8 }),
  'power-small, 15 m': at('power-small', { 'fact:length_m': 15 }),
  'trawler, 60 m': at('trawler', { 'fact:length_m': 60 }),
  'fishing-gear, 200 m of gear': at('seiner', { 'fact:gear_extent_m': 200 }),
  'dredger, obstructed to port': at('dredger', OBSTRUCTED),
  'dive-support, obstructed to port': at('dive-support', OBSTRUCTED),
  'tug, tow over 200 m': at('tug', { 'fact:tow_length_m': 250 }),
};

const anchored = (facts: FactRecord): FactRecord => ({
  ...facts,
  'fact:position': 'position:anchored',
  'fact:making_way': false,
});

/** What each scene's drawings break, underway and at anchor. */
const brokenBy = (facts: FactRecord) =>
  [
    ...new Set(
      [facts, anchored(facts)].flatMap(drawings).flatMap((d) => breaches(d)),
    ),
  ].sort();

const apartMsg = (stem: number, max: number, gap: number, min: number) => [
  `AnxI.3(a): forward masthead light from the stem ${stem.toFixed(2)} m, at most ${max.toFixed(2)}`,
  ...(gap < min
    ? [
        `AnxI.3(a): masthead lights apart ${gap.toFixed(2)} m, at least ${min.toFixed(2)}`,
      ]
    : []),
];
const aheadMsg = (m: number) =>
  `AnxI.3(b): sidelights ahead of the forward masthead light ${m.toFixed(2)} m, at most 0.00`;

/**
 * Hulls whose drawn stations break Annex I along the length; none breaks a
 * height. The distances are the drawing's, so a light that moves fails here
 * too: take an entry out when nav-wright's hull is put right.
 *
 * Every 3(a) line but the mine-clearance vessel's comes from the second
 * masthead light a vessel under 50 m may show and need not (23(a)(ii)).
 */
const KNOWN: Readonly<Record<string, string[]>> = {
  'power-small': apartMsg(5.7, 3, 3, 6),
  'power-small, 8 m': apartMsg(3.8, 2, 2, 4),
  'power-small, 15 m': apartMsg(7.13, 3.75, 3.75, 7.5),
  'power-large': [...apartMsg(14, 8.75, 12.25, 17.5), aheadMsg(1.75)],
  tug: [...apartMsg(13.5, 7.5, 9, 15), aheadMsg(2.25)],
  'tug, tow over 200 m': [...apartMsg(13.5, 7.5, 9, 15), aheadMsg(2.25)],
  pusher: [...apartMsg(12.75, 7.5, 9, 15), aheadMsg(2.25)],
  'partly-submerged': [
    ...apartMsg(20, 10, 12, 20),
    aheadMsg(10),
    'AnxI.3(d): masthead light not forward of amidships',
  ],
  // Rule 1(e), a vessel of special construction: nav-wright leaves her
  // foremast on the bridge on purpose (its test/hulls.test.ts)
  'mine-clearance': [...apartMsg(20.5, 12.5, 15, 25), aheadMsg(3)],
  'dive-support': apartMsg(4.65, 3.75, 7.5, 7.5),
  'dive-support, obstructed to port': apartMsg(4.65, 3.75, 7.5, 7.5),
  'wing-in-ground': apartMsg(5.25, 3.75, 7.5, 7.5),
};

describe("every hull's lights, where they are drawn, against Annex I", () => {
  it.each(Object.entries(SCENES))('%s', (name, facts) => {
    expect(drawings(facts).some((d) => d.placed.length > 0)).toBe(true);
    expect(brokenBy(facts)).toEqual([...(KNOWN[name] ?? [])].sort());
  });

  it('draws the hull each scene is named for', () => {
    for (const [name, facts] of Object.entries(SCENES))
      if (!name.startsWith('ship preset'))
        expect(selectHull(facts).spec.id).toBe(name.split(',')[0]);
  });
});

/** The drawing with the lights `which` picks moved by [forward, up, to
 * starboard] metres. */
const moved = (d: Drawn, which: RegExp, by: Seat): Drawn => ({
  ...d,
  seats: d.seats.map((s, i) =>
    which.test(d.placed[i]!.key)
      ? [s[0] + by[0], s[1] + by[1], s[2] + by[2]]
      : s,
  ),
});

describe('a light moved out of place', () => {
  const FORWARD = /23a_i:light:masthead/;
  const AFTER = /23a_ii:light:masthead/;
  const cases: [string, string, RegExp, Seat][] = [
    ['AnxI.2(a)(i)', 'ferry', FORWARD, [0, -20, 0]],
    ['AnxI.2(a)(i)', 'trawler, 60 m', /light:masthead/, [0, -20, 0]],
    ['AnxI.2(a)(ii)', 'ship preset, 55 m', AFTER, [0, -1, 0]],
    ['AnxI.2(c)', 'power-small, 15 m', FORWARD, [0, -2, 0]],
    ['AnxI.2(d)', 'power-small, 8 m', /23d_i:light:all_round/, [0, -1.5, 0]],
    ['AnxI.2(e)', 'tug', /24a_i:light:masthead/, [-2, 0, 0]],
    ['AnxI.2(e)', 'pusher', /24c:light:masthead/, [-2, 0, 0]],
    ['AnxI.2(f)(i)', 'ship preset, 55 m', /sternlight/, [0, 20, 0]],
    ['AnxI.2(g)', 'ship preset, 55 m', /sidelights/, [0, 10, 0]],
    ['AnxI.2(i)(i)', 'seiner', /upper/, [0, -0.5, 0]],
    ['AnxI.2(i)(i)', 'seiner', /upper/, [0.5, 0, 0]],
    ['AnxI.2(i)(i)', 'tug', /light:towing/, [0, -0.5, 0]],
    ['AnxI.2(i)(ii)', 'pilot-boat', /lower/, [0, 0.5, 0]],
    ['AnxI.2(i)(iii)', 'dredger', /upper/, [0, 0.5, 0]],
    ['AnxI.2(j)', 'trawler', /26b_i:/, [0, -1, 0]],
    ['AnxI.3(a)', 'ship preset, 55 m', FORWARD, [-10, 0, 0]],
    ['AnxI.3(a)', 'ship preset, 55 m', AFTER, [15, 0, 0]],
    ['AnxI.3(b)', 'ship preset, 55 m', /sidelights/, [20, 0, 0]],
    ['AnxI.3(c)', 'dredger', /27b_i:.*upper/, [0, 6, 0]],
    ['AnxI.3(d)', 'power-large', FORWARD, [-5, 0, 0]],
    [
      'AnxI.4(a)',
      'fishing-gear, 200 m of gear',
      /direction of the gear/,
      [20, 0, 0],
    ],
    ['AnxI.4(b)', 'dredger, obstructed to port', /side on which/, [0, 9, 0]],
  ];
  it.each(cases)('breaks %s on %s', (cite, scene, which, by) => {
    const d = drawings(SCENES[scene]!)[0]!;
    const hits = (x: Drawn) =>
      breaches(x).filter((b) => b.startsWith(`${cite}:`));
    expect(hits(d)).toEqual([]);
    expect(hits(moved(d, which, by))).not.toEqual([]);
  });

  it('breaks AnxI.2(k) at anchor', () => {
    const d = drawings(anchored(SCENES['ship preset, 55 m']!))[0]!;
    expect(breaches(d)).toEqual([]);
    const b = breaches(moved(d, /fore part/, [0, -20, 0]));
    expect(b.map((x) => x.split(':')[0])).toEqual(['AnxI.2(k)', 'AnxI.2(k)']);
  });

  it.each(Object.keys(HULL_SCENES))(
    'fails on %s when her highest light drops to the waterline',
    (hull) => {
      const facts = SCENES[hull]!;
      const worse = [facts, anchored(facts)].flatMap(drawings).some((d) => {
        const high = Math.max(...d.seats.map((s) => s[1]));
        const seats = d.seats.map(
          (s) => (s[1] === high ? [s[0], 0, s[2]] : s) as Seat,
        );
        const before = breaches(d);
        return breaches({ ...d, seats }).some((b) => !before.includes(b));
      });
      expect(worse).toBe(true);
    },
  );
});
