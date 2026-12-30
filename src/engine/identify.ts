// Identify mode: the reverse direction. Given lights the user says they
// see (a colour/character multiset), find every fact record + bearing that
// could lawfully explain them. Ends at one answer or an honest "these are
// indistinguishable from this bearing" — which is true of the real Rules.

import fixturesJson from 'colregs/fixtures/applicability-fixtures.json';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { evaluateSignalsIn } from './evaluate';
import { placedVisibility } from './quiz';
import type { VisibleLight } from './quiz';
import type { Display, FactRecord } from './types';
import { bearingLabel } from 'nav-wright';

type Aspect = ReturnType<typeof bearingLabel>;

const fixtures = fixturesJson as unknown as {
  jurisdiction: string;
  cases: { name: string; facts: FactRecord; jurisdiction?: string }[];
};

export interface SeenLight {
  color: 'white' | 'red' | 'green' | 'yellow';
  flashing: boolean;
  /** masthead (shows over an arc) versus all-round; unset when the user can't tell */
  kind?: 'masthead' | 'all_round';
}

/**
 * How the seen lights relate. 'free': a bag of lights, order unknown.
 * 'vertical': the list is one vertical line, top to bottom, so "white over
 * red" is an order — it must appear, in that order, as a run of the
 * centreline lights visible from the bearing. 'horizontal': the list is
 * every light she shows, left to right as the viewer sees them.
 */
export type Arrangement = 'free' | 'vertical' | 'horizontal';

/** The "what's at the masthead?" flow: one question at a time. */
export interface Answers {
  /** the vertical line at the top of her centreline, top to bottom */
  masthead: SeenLight[];
  sidelights: 'none' | 'red' | 'green' | 'both';
  /** every other light she shows, order unknown */
  others: SeenLight[];
}

export interface Candidate {
  facts: FactRecord;
  display: Display;
  /** bearings (deg) from which the display shows exactly these lights */
  thetas: number[];
}

// The candidate pool: every fixture fact record (deduplicated), plus a
// small grid filling situations the boundary probes leave out.
function buildPool(jurisdiction: string): FactRecord[] {
  const pool: FactRecord[] = [];
  const seen = new Set<string>();
  const add = (f: FactRecord) => {
    const k = JSON.stringify(
      Object.entries(f).sort(([a], [b]) => a.localeCompare(b)),
    );
    if (!seen.has(k)) {
      seen.add(k);
      pool.push(f);
    }
  };
  // the base's fact records describe vessels under any jurisdiction; a case
  // pinned to a third one may carry facts outside this rule set
  for (const c of fixtures.cases) {
    const own = c.jurisdiction ?? fixtures.jurisdiction;
    if (own !== jurisdiction && own !== BASE_JURISDICTION) continue;
    add(c.facts);
  }
  for (const length of [6, 15, 60]) {
    add({
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:length_m': length,
    });
    add({
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:anchored',
      'fact:length_m': length,
    });
  }
  return pool;
}

const poolCache = new Map<string, FactRecord[]>();

/** Every fact record Identify considers under one jurisdiction: what "in scope" means. */
export function candidatePool(jurisdiction: string): FactRecord[] {
  let hit = poolCache.get(jurisdiction);
  if (!hit) {
    hit = buildPool(jurisdiction);
    poolCache.set(jurisdiction, hit);
  }
  return hit;
}

export const THETA_STEP = 5;

export function signatureOf(seen: SeenLight[]): string {
  return seen
    .map((l) => `${l.color}${l.flashing ? '!' : ''}`)
    .sort()
    .join(',');
}

const KIND_ID = {
  masthead: 'light:masthead',
  all_round: 'light:all_round',
} as const;

const fits = (s: SeenLight, v: VisibleLight): boolean =>
  s.color === v.color &&
  s.flashing === v.flashing &&
  (s.kind === undefined || KIND_ID[s.kind] === v.lightId);

/** Where the light sits across the viewer's field, larger to their right. */
const screenX = (v: VisibleLight, theta: number): number => {
  const t = (theta * Math.PI) / 180;
  return v.along * Math.sin(t) - v.py * Math.cos(t);
};

/**
 * Pair every seen light with a distinct visible one, all of them used.
 * `next` may refuse a pairing given the one before (left-to-right order).
 */
function pairsAll(
  seen: SeenLight[],
  visible: VisibleLight[],
  next?: (prev: VisibleLight | undefined, v: VisibleLight) => boolean,
): boolean {
  if (visible.length !== seen.length) return false;
  const used = new Array<boolean>(visible.length).fill(false);
  const go = (i: number, prev: VisibleLight | undefined): boolean => {
    if (i === seen.length) return true;
    for (let k = 0; k < visible.length; k++) {
      if (used[k] || !fits(seen[i], visible[k])) continue;
      if (next && !next(prev, visible[k])) continue;
      used[k] = true;
      if (go(i + 1, visible[k])) return true;
      used[k] = false;
    }
    return false;
  };
  return go(0, undefined);
}

/**
 * How far apart (in the hull's fore-aft units, where the hull spans 2) two
 * lights may look side to side and still read as one vertical line: about
 * 2% of the hull's length.
 */
export const IN_LINE = 0.04;

/** Do the seen lights explain exactly the visible ones, in this arrangement? */
export function matchesSeen(
  seen: SeenLight[],
  visible: VisibleLight[],
  arrangement: Arrangement,
  theta = 0,
): boolean {
  if (arrangement === 'vertical')
    return linesOf(visible).some((line) => startsWith(line, seen));
  if (arrangement === 'horizontal')
    return pairsAll(
      seen,
      visible,
      (prev, v) =>
        prev === undefined ||
        screenX(prev, theta) <= screenX(v, theta) + IN_LINE,
    );
  return pairsAll(seen, visible);
}

/**
 * The vertical lines on her centreline as seen from the bearing: from each
 * light down, the lights standing in line under it, highest first. Lights on
 * another mast are left out, however their heights fall between these.
 */
const linesOf = (visible: VisibleLight[]): VisibleLight[][] => {
  const stack = visible.filter((v) => v.centreline).sort((a, b) => b.z - a.z);
  return stack.map((head, i) => stack.slice(i).filter((v) => inLine(head, v)));
};

const inLine = (a: VisibleLight, b: VisibleLight): boolean =>
  Math.abs(a.across - b.across) <= IN_LINE;

const startsWith = (line: VisibleLight[], seen: SeenLight[]): boolean =>
  seen.length <= line.length && seen.every((s, i) => fits(s, line[i]));

/** Carried low at the stern, so they top a mast only when nothing is higher. */
const AT_STERN = ['light:sternlight', 'light:towing'];

/** Her lines that start at the top of a mast, whichever mast it is. */
const mastsOf = (visible: VisibleLight[]): VisibleLight[][] => {
  const lines = linesOf(visible);
  return lines.filter(([head], i) => {
    const higher = lines.slice(0, i).map(([h]) => h);
    if (AT_STERN.includes(head.lightId)) return higher.length === 0;
    return !higher.some((h) => inLine(h, head));
  });
};

const SIDELIGHT_COLORS = {
  none: [],
  red: ['red'],
  green: ['green'],
  both: ['green', 'red'],
} as const;

/**
 * Do the answers account for every visible light: the masthead line as the
 * top of one mast, the sidelights as said, the rest (another mast's lights
 * among them) as listed?
 */
export function matchesAnswers(a: Answers, visible: VisibleLight[]): boolean {
  const isSide = (v: VisibleLight) => v.lightId.startsWith('light:sidelight');
  const sides = visible
    .filter(isSide)
    .map((v) => v.color)
    .sort();
  if (sides.join() !== SIDELIGHT_COLORS[a.sidelights].join()) return false;
  const rest = visible.filter((v) => !isSide(v));
  if (a.masthead.length === 0) return pairsAll(a.others, rest);
  return mastsOf(rest).some((line) => {
    if (!startsWith(line, a.masthead)) return false;
    const taken = new Set(line.slice(0, a.masthead.length));
    return pairsAll(
      a.others,
      rest.filter((v) => !taken.has(v)),
    );
  });
}

export const answered = (a: Answers): boolean =>
  a.masthead.length + a.others.length > 0 || a.sidelights !== 'none';

function collect(
  jurisdiction: string,
  matches: (visible: VisibleLight[], theta: number) => boolean,
): Candidate[] {
  const out: Candidate[] = [];
  for (const facts of candidatePool(jurisdiction)) {
    const evaln = evaluateSignalsIn(jurisdiction, facts);
    for (const display of evaln.displays) {
      if (display.lights.length === 0) continue;
      const thetas: number[] = [];
      const visibleAt = placedVisibility(facts, display);
      for (let t = 0; t < 360; t += THETA_STEP) {
        if (matches(visibleAt(t), t)) thetas.push(t);
      }
      if (thetas.length > 0) out.push({ facts, display, thetas });
    }
  }
  return collapse(out);
}

/** All candidate explanations for the given lights. */
export function identifyCandidates(
  seen: SeenLight[],
  jurisdiction: string = BASE_JURISDICTION,
  arrangement: Arrangement = 'free',
): Candidate[] {
  if (seen.length === 0) return [];
  return collect(jurisdiction, (v, t) => matchesSeen(seen, v, arrangement, t));
}

/** All candidate explanations for the question flow's answers so far. */
export function identifyByAnswers(
  answers: Answers,
  jurisdiction: string = BASE_JURISDICTION,
): Candidate[] {
  if (!answered(answers)) return [];
  return collect(jurisdiction, (v) => matchesAnswers(answers, v));
}

/** Situations that show the same lights from some aspects, and what parts them. */
export interface Ambiguity {
  aspects: Aspect[];
  members: Candidate[];
  /** the fact axes they differ on; 'display' when only the chosen display does */
  differ: FactAxis[];
  /** aspects from which their lights no longer all look alike */
  partedFrom: Aspect[];
}

export type FactAxis =
  'propulsion' | 'activity' | 'position' | 'making_way' | 'length' | 'display';

const AXES: [FactAxis, (c: Candidate) => unknown][] = [
  ['activity', (c) => c.facts['fact:activity']],
  ['propulsion', (c) => c.facts['fact:propulsion']],
  ['position', (c) => c.facts['fact:position']],
  ['making_way', (c) => c.facts['fact:making_way']],
  [
    'length',
    (c) =>
      typeof c.facts['fact:length_m'] === 'number'
        ? bandOf(c.facts['fact:length_m'])
        : undefined,
  ],
];

const lookOf = (v: VisibleLight[]): string =>
  v
    .map((l) => `${l.color}${l.flashing ? '!' : ''}`)
    .sort()
    .join();

const BEARINGS = Array.from(
  { length: 360 / THETA_STEP },
  (_, i) => i * THETA_STEP,
);

/** A fact one record leaves unset does not apply to it, so it parts nothing. */
const sameAxes = (a: Candidate, b: Candidate): boolean =>
  AXES.every(([, get]) => {
    const x = get(a);
    const y = get(b);
    return x === undefined || y === undefined || x === y;
  });

/**
 * One situation is one set of axes and one list of lights from every bearing:
 * records that differ only in what neither shows (the time, the visibility)
 * are merged, so they are never reported as look-alikes of each other.
 */
function situations(candidates: Candidate[]) {
  const out: { member: Candidate; looks: string[]; lights: string }[] = [];
  for (const c of candidates) {
    const at = placedVisibility(c.facts, c.display);
    const views = BEARINGS.map(at);
    const lights = views
      .map((v) =>
        v
          .map((l) => `${l.lightId} ${l.color} ${l.flashing}`)
          .sort()
          .join(),
      )
      .join(';');
    const same = out.find(
      (s) => s.lights === lights && sameAxes(s.member, c),
    );
    if (same) {
      same.member = {
        ...same.member,
        thetas: mergeThetas(same.member.thetas, c.thetas),
      };
    } else out.push({ member: c, looks: views.map(lookOf), lights });
  }
  return out;
}

/**
 * Group the situations by the aspect they are seen from and the whole view at
 * a matched bearing; every set of two or more that look alike is one
 * ambiguity, with the facts the lights don't tell apart.
 */
export function ambiguities(candidates: Candidate[]): Ambiguity[] {
  const all = situations(candidates);
  const byView = new Map<Aspect, Map<string, Set<number>>>();
  all.forEach(({ member, looks }, i) => {
    for (const t of member.thetas) {
      const aspect = bearingLabel(t);
      const views = byView.get(aspect) ?? new Map<string, Set<number>>();
      byView.set(aspect, views);
      const look = looks[t / THETA_STEP];
      views.set(look, (views.get(look) ?? new Set()).add(i));
    }
  });
  const bySet = new Map<string, Aspect[]>();
  for (const [aspect, views] of byView) {
    const sets = [...views.values()].filter((set) => set.size > 1);
    const keys = new Set<string>();
    for (const set of sets) {
      // a set inside a larger one from the same aspect says nothing more
      const within = sets.some(
        (o) => o.size > set.size && [...set].every((i) => o.has(i)),
      );
      if (!within) keys.add([...set].sort((x, y) => x - y).join());
    }
    for (const key of keys) {
      bySet.set(key, [...(bySet.get(key) ?? []), aspect]);
    }
  }
  const out: Ambiguity[] = [];
  for (const [key, aspects] of bySet) {
    const group = key.split(',').map((i) => all[Number(i)]);
    const members = group.map((s) => s.member);
    const differ = AXES.filter(
      ([, get]) =>
        new Set(
          members
            .map(get)
            .filter((v) => v !== undefined)
            .map(String),
        ).size > 1,
    ).map(([axis]) => axis);
    const parted = new Set<Aspect>();
    BEARINGS.forEach((t, i) => {
      if (new Set(group.map((s) => s.looks[i])).size > 1)
        parted.add(bearingLabel(t));
    });
    for (const a of aspects) parted.delete(a);
    out.push({
      aspects,
      members,
      differ: differ.length > 0 ? differ : ['display'],
      partedFrom: [...parted],
    });
  }
  return out;
}

function collapse(out: Candidate[]): Candidate[] {
  // collapse candidates that describe the same situation (same fact axes)
  const byKey = new Map<string, Candidate>();
  for (const c of out) {
    const key = JSON.stringify([
      c.facts['fact:propulsion'],
      c.facts['fact:activity'],
      c.facts['fact:position'],
      c.facts['fact:making_way'],
      bandOf(c.facts['fact:length_m']),
      c.display.entries,
    ]);
    const existing = byKey.get(key);
    if (existing) existing.thetas = mergeThetas(existing.thetas, c.thetas);
    else byKey.set(key, { ...c, thetas: [...c.thetas] });
  }
  return [...byKey.values()];
}

function bandOf(len: unknown): string {
  if (typeof len !== 'number') return '?';
  if (len < 7) return '<7';
  if (len < 12) return '7-12';
  if (len < 20) return '12-20';
  if (len < 50) return '20-50';
  if (len < 100) return '50-100';
  return '>=100';
}

function mergeThetas(a: number[], b: number[]): number[] {
  return [...new Set([...a, ...b])].sort((x, y) => x - y);
}
