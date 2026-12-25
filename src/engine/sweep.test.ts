// Property sweep over the fact space (searoom #123): the engine run over a
// grid of fact records at the COLREGS thresholds and every discrete value,
// asserting the invariants documented in docs/engine-notes.md ("Sweep
// invariants"). The fixture replay pins chosen cases; this finds the record
// nobody wrote a fixture for. A violation is a colregs conversation (an issue
// carrying the failing record), never an app-side patch.

import { describe, expect, it } from 'vitest';
import factsJson from 'colregs/data/facts.json';
import { applicability, lights as lightCatalog } from '../data/colregs';
import { evaluateSignalsIn } from './evaluate';
import type { Display, DisplayEvaluation, Entry, FactRecord } from './types';

const facts = factsJson as unknown as {
  axes: Record<string, { values: string[] }>;
};

const JURISDICTIONS = ['intl', 'us/inland'] as const;
const LENGTHS = [3, 6.9, 7, 11.9, 12, 19.9, 20, 49.9, 50, 99.9, 100, 150];
const TOW_LENGTHS = [150, 200, 201];
const SPEEDS = [19, 20, 21];

/** Every record the grid names, with the jurisdiction to evaluate it under. */
function* grid(): Generator<{ jurisdiction: string; facts: FactRecord }> {
  const propulsion = facts.axes['fact:propulsion']!.values;
  const activity = facts.axes['fact:activity']!.values;
  const position = facts.axes['fact:position']!.values;
  for (const jurisdiction of JURISDICTIONS)
    for (const p of propulsion)
      for (const a of activity.filter((a) => inVocabulary(jurisdiction, a)))
        for (const pos of position)
          for (const makingWay of pos === 'position:underway'
            ? [true, false]
            : [undefined])
            for (const len of LENGTHS)
              for (const time of ['time:night', 'time:day'])
                for (const vis of ['visibility:good', 'visibility:restricted'])
                  for (const extra of extras(p, a, len)) {
                    const f = {
                      'fact:propulsion': p,
                      'fact:activity': a,
                      'fact:position': pos,
                      'fact:length_m': len,
                      'fact:time': time,
                      'fact:visibility': vis,
                      ...extra,
                    } as FactRecord;
                    if (makingWay !== undefined)
                      f['fact:making_way'] = makingWay;
                    yield { jurisdiction, facts: f };
                  }
}

/**
 * 'Constrained by her draft' is not an Inland status: colregs lists the
 * us/inland cbd record as a known omission (Rule 28), out of vocabulary there.
 */
function inVocabulary(jurisdiction: string, activity: string): boolean {
  return !(jurisdiction === 'us/inland' && activity === 'activity:cbd');
}

/** The scalar and boolean variations that only matter for some records. */
function extras(
  propulsion: string,
  activity: string,
  len: number,
): FactRecord[] {
  // Every pushing entry reads fact:composite_unit (Rule 24(b) or 24(c)); a
  // record without it selects nothing and would sweep as a vessel showing no light.
  if (activity === 'activity:pushing')
    return [{ 'fact:composite_unit': true }, { 'fact:composite_unit': false }];
  if (activity === 'activity:towing' && len >= 12)
    return TOW_LENGTHS.map((t) => ({ 'fact:tow_length_m': t }));
  if (
    propulsion === 'propulsion:power' &&
    activity === 'activity:none' &&
    len < 20
  )
    return SPEEDS.map((s) => ({ 'fact:max_speed_kn': s }));
  if (
    propulsion === 'propulsion:power' &&
    activity === 'activity:none' &&
    len >= 20
  )
    return [{}, { 'fact:motorsailing': true }];
  return [{}];
}

// One Map keyed by entry id: entry ids are unique across the whole data set
// (asserted below), so a jurisdiction's entries never shadow another's.
const entryById = new Map<string, Entry>(
  (applicability.entries as Entry[]).map((e) => [e.id, e]),
);

const lightId = (l: { spec: { light?: string } }) => l.spec.light;

/** The `rel:excludes` ids of an entry, by id. */
function excludesOf(id: string): string[] {
  const e = entryById.get(id) as Record<string, unknown> | undefined;
  return (e?.['rel:excludes'] as string[] | undefined) ?? [];
}

const OPEN_ARC = new Set(['light:torch', 'light:deck_lights']);
let darkJudged = 0; // displays the dark-sector check actually judged

/** Degrees of a light's horizontal arc, from its catalog entry; combined sidelights span both. */
function arcsOf(id: string | undefined): [number, number][] | 'unknown' {
  if (id === 'light:sidelights') return [[0, 112.5], [247.5, 360]];
  const def = (lightCatalog.lights as Record<string, { arc?: { from_deg: number; to_deg: number } | null }>)[
    id ?? ''
  ];
  if (!def?.arc) return 'unknown';
  const { from_deg: a, to_deg: b } = def.arc;
  return a <= b ? [[a, b]] : [[a, 360], [0, b]];
}

/** True when the arcs together leave no gap in the 360 degrees. */
function coversHorizon(arcs: [number, number][]): boolean {
  let reach = 0;
  for (const [a, b] of [...arcs].sort((x, y) => x[0] - y[0])) {
    if (a > reach) return false;
    reach = Math.max(reach, b);
  }
  return reach >= 360;
}

/** One broken invariant; `display` is the display that broke it, if one did. */
interface Violation {
  message: string;
  display?: Display;
}

function violationsOf(ev: DisplayEvaluation, f: FactRecord): Violation[] {
  const out: Violation[] = [];
  // 1. a firing entry yields a lawful display, and no display is empty
  const fired = ev.applied.filter(
    (id) =>
      !ev.exempted.some((x) => x.id === id) &&
      !ev.overridden.some((x) => x.id === id),
  );
  if (ev.displays.length === 0 && fired.length > 0) {
    const shows = fired.some((id) => {
      const e = entryById.get(id) as
        { lights?: unknown[]; shapes?: unknown[] } | undefined;
      return (e?.lights?.length ?? 0) + (e?.shapes?.length ?? 0) > 0;
    });
    if (shows)
      out.push({ message: `entries fired (${fired.join(',')}) but no display` });
  }
  ev.displays.forEach((d: Display, i) => {
    const fail = (what: string) =>
      out.push({
        message: `display ${i} [${d.entries.join('+')}]: ${what}`,
        display: d,
      });
    // A lone empty display is the engine's "nothing to show" (nothing applies,
    // everything exempted, or only night lights by day). An empty display
    // beside others is an alternative that names no entry and shows nothing.
    if (ev.displays.length > 1) {
      if (d.entries.length === 0) fail('no entries');
      if (d.lights.length + d.shapes.length === 0)
        fail('shows nothing');
    }

    // 2. no duplicate lights: the same spec from the same entry via the same import
    const seen = new Set<string>();
    for (const l of d.lights) {
      const key = JSON.stringify([l.spec, l.source_entry, l.via ?? null]);
      if (seen.has(key)) fail(`duplicate light ${key}`);
      seen.add(key);
    }

    // 3. at most one sternlight; sidelights in pairs or one combined lantern
    const count = (id: string) =>
      d.lights
        .filter((l) => lightId(l) === id)
        .reduce((n, l) => n + (l.spec.count ?? 1), 0);
    if (count('light:sternlight') > 1)
      fail(`${count('light:sternlight')} sternlights`);
    const stbd = count('light:sidelight_starboard');
    const port = count('light:sidelight_port');
    if (stbd !== port)
      fail(`sidelights unpaired (stbd ${stbd}, port ${port})`);
    if (count('light:sidelights') > 0 && (stbd > 0 || port > 0))
      fail('sidelight pair and combined sidelights both shown');

    // 3b. no dark sector: an underway display at night, or by day in
    // restricted visibility (Rule 20(c)), is seen from every bearing. A light
    // the catalog gives no arc (torch, deck lights) counts for nothing: the
    // rest must cover the horizon without it, and a display of such lights
    // alone is not judged. A display with no lights at all is dark all round.
    if (
      f['fact:position'] === 'position:underway' &&
      (f['fact:time'] === 'time:night' ||
        f['fact:visibility'] === 'visibility:restricted')
    ) {
      const ids = d.lights.map(lightId);
      const open = ids.filter((id) => arcsOf(id) === 'unknown');
      if (open.some((id) => !OPEN_ARC.has(id ?? '')))
        fail('light with no catalog arc outside the known two');
      const arcs = ids.map(arcsOf).filter((x) => x !== 'unknown');
      if (ids.length === 0) {
        darkJudged++;
        fail('dark all round, no lights');
      } else if (arcs.length > 0) {
        darkJudged++;
        if (!coversHorizon(arcs.flat()))
          fail('dark sector in the horizontal plane');
      }
    }

    // 4. alternatives a relation excludes are never co-shown
    for (const id of d.entries)
      for (const x of excludesOf(id))
        if (d.entries.includes(x))
          fail(`${id} excludes ${x} but both shown`);
  });

  // 5. a `shall` entry that stands (not exempted, overridden, or replaced by a
  // chosen alternative) is in every display
  for (const id of fired) {
    if (ev.modalities[id] !== 'modality:shall') continue;
    const replaced = [...entryById.values()].some((e) => {
      const lieu = (e as Record<string, unknown>)['rel:in_lieu_of'] as
        string[] | undefined;
      return lieu?.includes(id) && fired.includes(e.id);
    });
    if (replaced) continue;
    ev.displays.forEach((d, i) => {
      if (!d.entries.includes(id))
        out.push({
          message: `display ${i} [${d.entries.join('+')}]: shall ${id} missing`,
          display: d,
        });
    });
  }
  return out;
}

/**
 * Violation classes already reported to colregs, keyed by the normalised
 * message the sweep prints. `covers` scopes each entry to the records the
 * report is about: a violation of a listed class on any other record is
 * unreported and fails. An entry must still cover at least one violation (a
 * stale entry fails), so fixing it upstream forces the line out.
 */
interface Reported {
  issue: string;
  covers: (f: FactRecord, ev: DisplayEvaluation) => boolean;
}
// A `may` option is optional, so the engine emits "show nothing" as one more
// alternative: a display with no entries or no lights, beside the lit ones.
// colregs#223 has the 23(d)(i) record and the 24(a)(i), 25(b) and 30(d) ones
// of the same shape; rule:23d is the us/inland twin of 23(d)(i). Covered only when
// one of those entries applied: an empty alternative beside any other entry
// is not this report and fails.
const EMPTY_ALT_ENTRIES = new Set([
  'rule:23d_i',
  'rule:23d',
  'rule:24a_i',
  'rule:25b',
  'rule:30d',
]);
const emptyAlternative: Reported = {
  issue: 'mark-brannan/colregs#223',
  covers: (_f, ev) => ev.applied.some((id) => EMPTY_ALT_ENTRIES.has(id)),
};
const REPORTED: Record<string, Reported> = {
  '[..]: no entries': emptyAlternative,
  '[..]: shows nothing': emptyAlternative,
};

/**
 * Classes the sweep finds that no colregs issue carries yet, so the sweep
 * names them rather than fails on them (docs/engine-notes.md, "Not swept").
 * Same staleness rule as REPORTED, per message and class: one that no longer
 * occurs fails, and a class that gets an issue moves into REPORTED.
 */
interface NotSwept {
  why: string;
  covers: (f: FactRecord, ev: DisplayEvaluation, d?: Display) => boolean;
}
// Rule 27(g) relieves a vessel under 12 m of the Rule 27 lights, and the data
// gives her nothing in their place (the Rule 23 and 25 entries read
// activity:none), so she shows no light at all. Only the lone empty display
// left when 27(g) exempted a Rule 27 entry is this class.
const smallVessel27g: NotSwept = {
  why: 'Rule 27(g) exempts the Rule 27 lights and nothing replaces them',
  covers: (f, ev, d) =>
    Number(f['fact:length_m']) < 12 &&
    ev.displays.length === 1 &&
    d?.entries.length === 0 &&
    ev.exempted.some((x) => x.by === 'rule:27g'),
};
// A power-driven vessel pushing ahead, not a composite unit: an empty
// alternative beside the 24(c) display. colregs#223's shape, on a `shall`
// entry the report does not cover. Only the display naming no entry is this class.
const pushingEmptyAlt: NotSwept = {
  why: 'an empty alternative beside 24(c) and 24(d)',
  covers: (f, ev, d) =>
    d?.entries.length === 0 &&
    ev.applied.includes('rule:24d') &&
    f['fact:activity'] === 'activity:pushing' &&
    f['fact:composite_unit'] === false,
};
const NOT_SWEPT: Record<string, NotSwept[]> = {
  '[..]: dark all round, no lights': [smallVessel27g],
  '[..]: no entries': [pushingEmptyAlt],
  '[..]: shows nothing': [pushingEmptyAlt],
};

describe('property sweep over the fact space (#123)', () => {
  it('has unique entry ids across every jurisdiction', () => {
    const ids = (applicability.entries as Entry[]).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('holds every display invariant across the grid', () => {
    const unreported = new Map<string, string>();
    const covered = new Set<string>();
    const unswept = new Set<string>(); // `message: why`
    for (const { jurisdiction, facts: f } of grid()) {
      const ev = evaluateSignalsIn(jurisdiction, f);
      for (const { message, display } of violationsOf(ev, f)) {
        const key = message
          .replace(/display \d+ /, '')
          .replace(/\[[^\]]*\]/, '[..]')
          .replace(/\d+ sternlights/, 'N sternlights')
          .replace(/rule:\S+/g, 'R');
        const named = NOT_SWEPT[key]?.find((n) => n.covers(f, ev, display));
        if (REPORTED[key]?.covers(f, ev)) covered.add(key);
        else if (named) unswept.add(`${key}: ${named.why}`);
        else if (!unreported.has(key))
          unreported.set(key, `${jurisdiction} ${JSON.stringify(f)}`);
      }
    }
    expect(
      [...unreported].map(([v, rec]) => `${v}\n    first record: ${rec}`),
    ).toEqual([]);
    expect(darkJudged, 'dark-sector check judged no display').toBeGreaterThan(0);
    const stale = Object.keys(REPORTED).filter((k) => !covered.has(k));
    expect(stale, 'reported classes no longer occur; drop them').toEqual([]);
    const gone = Object.entries(NOT_SWEPT)
      .flatMap(([key, classes]) => classes.map((n) => `${key}: ${n.why}`))
      .filter((k) => !unswept.has(k));
    expect(gone, 'unswept classes no longer occur; drop them').toEqual([]);
    // inVocabulary's skip is pinned like the two lists: when colregs drops
    // the Rule 28 us/inland omission, the grid must judge cbd there again.
    const rule28 = (applicability.known_omissions ?? []).some(
      (o) => o.cite === '28' && o.what.includes('us/inland'),
    );
    expect(
      rule28,
      'us/inland cbd is in vocabulary now; drop inVocabulary',
    ).toBe(true);
  });

  it('surfaces known_omissions as complete records', () => {
    const omissions = applicability.known_omissions ?? [];
    expect(omissions.length).toBeGreaterThan(0);
    for (const o of omissions) {
      expect(o.cite, 'cite').toBeTruthy();
      expect(o.what, `${o.cite} what`).toBeTruthy();
      expect(o.why, `${o.cite} why`).toBeTruthy();
    }
  });
});
