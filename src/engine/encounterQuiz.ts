// The encounter quiz (searoom#130): two vessels meeting, and what the Rules
// make of it. A question starts from a sampled pair on a steady bearing; its
// right answer is the engine's own verdict on that pair (encounter.ts) or the
// manoeuvre the guidance reads from it (manoeuvre.ts), never written here.
// The wrong verdicts are the verdicts on pairs next to it: the same meeting a
// few degrees round, under sail instead of power, out of sight instead of in.
//
// The questions are asked under the International Rules, the text their
// answers were checked against.
//
// Kept out, because no paragraph settles the answer: a meeting near enough to
// head-on that "nearly reciprocal" is a judgment, a bearing within three
// degrees of 22.5 degrees abaft the beam, a vessel constrained by her draught,
// and the duties not to impede.

import type { EffectRole } from 'colregs-engine';
import { ruleOf } from '../data/cites';
import { pair, ship, yacht } from '../data/encounterPresets';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { citeOf, eliminate, encounterIn, verdictOf } from './encounter';
import type { Encounter } from './encounter';
import { evaluateSignalsIn } from './evaluate';
import { guidanceFor } from './manoeuvre';
import type { Guidance } from './manoeuvre';
import { mulberry32, shuffle, visibleSignature } from './quiz';
import { sightingOf, withRestricted, wrapDegrees } from './situation';
import type { Situation } from './situation';
import type { Display, FactRecord } from './types';

export type EncounterKind = 'verdict' | 'sighting' | 'action';
export const ENCOUNTER_KINDS: EncounterKind[] = ['verdict', 'sighting', 'action'];
export const isEncounterKind = (v: unknown): v is EncounterKind =>
  (ENCOUNTER_KINDS as unknown[]).includes(v);

const OPTIONS = 4;
const J = BASE_JURISDICTION;
const NM = 1852;
const RAD = Math.PI / 180;
// --- the verdict -----------------------------------------------------------

/** What the encounter is, by the Rule that decides it. */
export type VerdictType =
  | 'overtaking'
  | 'head-on'
  | 'crossing'
  | 'sail'
  | 'between'
  | 'restricted';
/** Own ship's part in it; `each` where both vessels have the same duty. */
export type VerdictRole = 'give-way' | 'stand-on' | 'each';

export interface QuizVerdict {
  type: VerdictType;
  role: VerdictRole;
  /** the paragraph that decides it */
  cite: string;
}
export const verdictId = (v: QuizVerdict) => `${v.type}.${v.role}`;

const TYPE_OF_RULE: Record<string, VerdictType> = {
  '12': 'sail',
  '13': 'overtaking',
  '14': 'head-on',
  '15': 'crossing',
  '18': 'between',
};
const RULE_OF_TYPE = Object.fromEntries(
  Object.entries(TYPE_OF_RULE).map(([rule, type]) => [type, rule]),
) as Record<VerdictType, string | undefined>;
const ROLE_OF: Partial<Record<EffectRole, VerdictRole>> = {
  'role:give-way': 'give-way',
  'role:stand-on': 'stand-on',
};

/** The engine's verdict on a pair as a quiz answer; null where it gives own
 * ship no give-way, stand-on or head-on part. */
export function quizVerdict(s: Situation, e: Encounter | null = encounterIn(J, s)): QuizVerdict | null {
  if (!e) return null;
  if (sightingOf(s) === 'restricted') return { type: 'restricted', role: 'each', cite: '19(a)' };
  const v = verdictOf(e.evaluation);
  if (!v.by) return null;
  const cite = citeOf(v.by);
  const type = TYPE_OF_RULE[ruleOf(cite)];
  if (!type) return null;
  if (type === 'head-on') return v.self || v.other ? null : { type, role: 'each', cite };
  const role = v.self && ROLE_OF[v.self.role];
  return role ? { type, role, cite } : null;
}

/** Whether a verdict is wrong for a pair: it gives own ship another part, or
 * names a Rule with no paragraph that holds here, set aside or not. */
function isWrong(v: QuizVerdict, right: QuizVerdict, holding: ReadonlySet<string>): boolean {
  if (v.role !== right.role) return true;
  const rule = RULE_OF_TYPE[v.type];
  return v.type !== right.type && (rule === undefined || !holding.has(rule));
}

function holdingRules(s: Situation, e: Encounter): Set<string> {
  const { checks } = eliminate(J, s, e.evaluation);
  return new Set(checks.filter((c) => c.holds.length > 0).map((c) => c.rule));
}

// --- a pair on a steady bearing --------------------------------------------

/** What a vessel is, as Rule 18 ranks her. */
export type VesselClass = 'power' | 'sail' | 'fishing' | 'nuc' | 'ram';

/** Speeds a question gives each class, kn. */
const SPEED: Record<VesselClass, [number, number]> = {
  power: [3, 20],
  sail: [3, 8],
  fishing: [2, 6],
  nuc: [2, 6],
  ram: [3, 8],
};

const factsOf = (c: VesselClass, length: number): FactRecord => {
  if (c === 'sail') return yacht;
  if (c === 'power') return ship(length);
  const activity = { fishing: 'activity:trawling', nuc: 'activity:nuc', ram: 'activity:ram' } as const;
  return ship(length, { 'fact:activity': activity[c] });
};

type Tack = 'port' | 'starboard' | 'unknown';
interface Wind {
  own: Tack;
  other: Tack;
  ownWindward: boolean;
}

interface Pair {
  own: VesselClass;
  other: VesselClass;
  ownLength: number;
  otherLength: number;
  /** where the other bears off own ship's bow, and own ship off hers, 0-359 */
  bearing: number;
  aspect: number;
  ownHeading: number;
  ownSog: number;
  otherSog: number;
  rangeNm: number;
  restricted: boolean;
  /** which side each has the wind on, when both are under sail */
  wind?: Wind;
}

/** The speed that holds the bearing steady while the range closes, or null
 * when no speed ahead does. The two must cross the line between them at the
 * same rate, on the same side of it. */
export function steadySpeed(bearing: number, aspect: number, ownSog: number): number | null {
  const own = Math.sin(bearing * RAD);
  const other = -Math.sin(aspect * RAD);
  if (Math.abs(own) < 1e-9 || Math.abs(other) < 1e-9) return null;
  const sog = (ownSog * own) / other;
  // parallel courses at one speed close at nothing but a rounding error
  return sog > 0 && closingSpeed(bearing, aspect, ownSog, sog) > 1e-6 ? sog : null;
}

/** How fast the range closes, kn. */
const closingSpeed = (bearing: number, aspect: number, ownSog: number, otherSog: number) =>
  ownSog * Math.cos(bearing * RAD) + otherSog * Math.cos(aspect * RAD);

function situationOf(p: Pair): Situation {
  const side = (t: Tack) => ({ 'kin:wind_side': `wind_side:${t}` }) as const;
  const s = pair({
    own: factsOf(p.own, p.ownLength),
    target: factsOf(p.other, p.otherLength),
    ownHeading: p.ownHeading,
    targetHeading: wrapDegrees(p.ownHeading + p.bearing + 180 - p.aspect),
    relativeBearing: p.bearing,
    rangeM: Math.round(p.rangeNm * NM),
    ownSog: p.ownSog,
    targetSog: p.otherSog,
    ...(p.wind
      ? {
          ownKin: side(p.wind.own),
          targetKin: side(p.wind.other),
          ownGeo: { 'geo:windward': p.wind.ownWindward },
          targetGeo: { 'geo:windward': !p.wind.ownWindward },
        }
      : {}),
  });
  return p.restricted ? withRestricted(s, true) : s;
}

type Rng = () => number;
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

/** The shapes of meeting a question is drawn from. They only steer the
 * sampling: what the meeting is, the engine says. */
type Meeting = 'crossing' | 'head-on' | 'overtaking' | 'overtaken' | 'between' | 'sail' | 'restricted';

const MEETINGS: Record<EncounterKind, Meeting[]> = {
  verdict: ['crossing', 'crossing', 'head-on', 'overtaking', 'overtaken', 'between', 'between', 'sail', 'restricted'],
  // which side a vessel under sail has the wind on is not in her lights, and
  // out of sight she shows none
  sighting: ['crossing', 'crossing', 'head-on', 'overtaking', 'overtaken', 'between', 'between'],
  action: ['crossing', 'crossing', 'crossing', 'head-on', 'overtaking', 'overtaken', 'between', 'sail', 'restricted'],
};

/** 13(b)'s line, 22.5 degrees abaft the beam, and how near it a question goes. */
const SECTOR_DEG = 112.5;
const SECTOR_MARGIN = 3;
/** The least the two courses are off reciprocal when a question calls them
 * crossing, and the least each vessel is off the other's bow. */
const OFF_RECIPROCAL_DEG = 45;
const OFF_BOW_DEG = 15;
/** The least the range closes at, kn: slower, and the two all but keep company. */
const LEAST_CLOSING_KN = 2;
const BEFORE = Math.floor(SECTOR_DEG - SECTOR_MARGIN);
const ABAFT = Math.ceil(SECTOR_DEG + SECTOR_MARGIN);

const LENGTHS = [15, 30, 60, 120];
const OTHERS: Partial<Record<VesselClass, VesselClass[]>> = {
  power: ['sail', 'fishing', 'nuc', 'ram'],
  sail: ['power', 'fishing', 'nuc', 'ram'],
  fishing: ['power', 'nuc', 'ram'],
};

/** Which side each has the wind on and which is to windward, for a wind from
 * `from`; null when either is too near the wind, or running before it, or it
 * matters which is to windward and the two lie nearly across the wind. */
function windOf(p: Pair, from: number, unknown: boolean): Wind | null {
  const tack = (heading: number): Tack | null => {
    const off = wrapDegrees(from - heading);
    if (off >= 45 && off <= 160) return 'starboard';
    return off >= 200 && off <= 315 ? 'port' : null;
  };
  const own = tack(p.ownHeading);
  const other = tack(wrapDegrees(p.ownHeading + p.bearing + 180 - p.aspect));
  // how far the other lies toward the wind from own ship
  const upwind = Math.cos((p.ownHeading + p.bearing - from) * RAD);
  if (!own || !other) return null;
  const ownWindward = upwind < 0;
  // 12(a)(iii) is for a vessel on the port tack who sees the other to windward
  const unsure = unknown && own === 'port' && !ownWindward;
  // on opposite tacks it does not matter which is to windward
  if ((unsure || own === other) && Math.abs(upwind) < 0.3) return null;
  return { own, other: unsure ? 'unknown' : other, ownWindward };
}

function samplePair(rng: Rng, meeting: Meeting, toPort: boolean): Pair | null {
  const shape: Meeting =
    meeting === 'restricted' ? pick(rng, ['crossing', 'head-on', 'overtaken'] as const) : meeting;
  let own: VesselClass = 'power';
  let other: VesselClass = 'power';
  if (shape === 'sail') own = other = 'sail';
  if (shape === 'between') {
    own = pick(rng, ['power', 'power', 'sail', 'fishing'] as const);
    other = pick(rng, OTHERS[own]!);
  }
  if (shape === 'overtaking' || shape === 'overtaken') {
    own = pick(rng, ['power', 'power', 'sail'] as const);
    other = pick(rng, ['power', 'power', 'sail'] as const);
  }
  // off the bow, to starboard for own ship and so to port for the other
  let bearing = 0;
  let aspect = 0;
  if (shape === 'overtaking') [bearing, aspect] = [int(rng, 5, 60), int(rng, ABAFT, 175)];
  else if (shape === 'overtaken') [bearing, aspect] = [int(rng, ABAFT, 175), int(rng, 5, 60)];
  else if (shape !== 'head-on') {
    bearing = int(rng, OFF_BOW_DEG, BEFORE);
    aspect = int(rng, OFF_BOW_DEG, BEFORE);
    if (bearing + aspect < OFF_RECIPROCAL_DEG) return null;
  }
  aspect = wrapDegrees(-aspect);
  if (toPort) [bearing, aspect] = [wrapDegrees(-bearing), wrapDegrees(-aspect)];
  const [slow, fast] = SPEED[own];
  const ownSog = int(rng, own === 'power' ? 6 : slow, own === 'power' ? 16 : fast);
  const steady = shape === 'head-on' ? int(rng, 6, 16) : steadySpeed(bearing, aspect, ownSog);
  if (steady === null) return null;
  const otherSog = Math.round(steady * 10) / 10;
  if (otherSog < SPEED[other][0] || otherSog > SPEED[other][1]) return null;
  if (closingSpeed(bearing, aspect, ownSog, otherSog) < LEAST_CLOSING_KN) return null;
  const p: Pair = {
    own,
    other,
    ownLength: pick(rng, LENGTHS),
    otherLength: pick(rng, LENGTHS),
    bearing,
    aspect,
    ownHeading: int(rng, 0, 35) * 10,
    ownSog,
    otherSog,
    // inside the two miles Rule 22 gives the sidelights of a vessel of 12 m
    rangeNm: int(rng, 10, 19) / 10,
    restricted: meeting === 'restricted',
  };
  if (own === 'sail' && other === 'sail' && shape !== 'overtaking' && shape !== 'overtaken') {
    const wind = windOf(p, int(rng, 0, 35) * 10, rng() < 0.25);
    if (!wind) return null;
    p.wind = wind;
  }
  return p;
}

// --- the pairs next to it --------------------------------------------------

/** What one change makes a neighbouring pair of this one. */
export type EncounterChange =
  | 'side'
  | 'ahead'
  | 'overtaking'
  | 'overtaken'
  | 'crossing'
  | 'power'
  | 'sail'
  | 'fishing'
  | 'nuc'
  | 'inSight'
  | 'outOfSight'
  | 'tack'
  | 'windward';

function neighbours(p: Pair): { change: EncounterChange; pair: Pair }[] {
  // in fog every verdict but Rule 19's is one for vessels in sight
  if (p.restricted) {
    const seen = { ...p, restricted: false };
    return [
      { change: 'inSight', pair: seen },
      ...neighbours(seen)
        .filter((n) => !n.pair.restricted)
        .map((n) => ({ ...n, change: 'inSight' as const })),
    ];
  }
  const out: { change: EncounterChange; pair: Pair }[] = [];
  const turned = (change: EncounterChange, bearing: number, aspect: number, q: Partial<Pair> = {}) => {
    const starboard = p.bearing <= 180;
    const next = {
      ...p,
      ...q,
      bearing: starboard ? bearing : wrapDegrees(-bearing),
      aspect: starboard ? wrapDegrees(-aspect) : aspect,
    };
    const sog = steadySpeed(next.bearing, next.aspect, next.ownSog);
    if (bearing === 0) out.push({ change, pair: next });
    else if (sog !== null) out.push({ change, pair: { ...next, otherSog: sog } });
  };
  const offBow = (d: number) => (d > 180 ? 360 - d : d);
  const [bearing, aspect] = [offBow(p.bearing), offBow(p.aspect)];
  const crossing = bearing <= BEFORE && aspect <= BEFORE && bearing > 0;
  if (bearing > 0)
    out.push({ change: 'side', pair: { ...p, bearing: wrapDegrees(-p.bearing), aspect: wrapDegrees(-p.aspect) } });
  if (bearing > 0 && p.own === 'power' && p.other === 'power') turned('ahead', 0, 0);
  if (aspect <= BEFORE) turned('overtaking', Math.min(Math.max(bearing, 5), 40), ABAFT + 5);
  if (bearing <= BEFORE) turned('overtaken', ABAFT + 5, Math.min(Math.max(aspect, 5), 40));
  if (!crossing) turned('crossing', 45, 45);
  if (p.other !== 'power') out.push({ change: 'power', pair: { ...p, other: 'power' } });
  if (p.other !== 'sail') out.push({ change: 'sail', pair: { ...p, other: 'sail' } });
  if (p.other !== 'fishing') out.push({ change: 'fishing', pair: { ...p, other: 'fishing' } });
  if (p.other !== 'nuc') out.push({ change: 'nuc', pair: { ...p, other: 'nuc' } });
  out.push({ change: 'outOfSight', pair: { ...p, restricted: true } });
  if (p.wind) {
    const w = p.wind;
    const flip = (t: Tack): Tack => (t === 'port' ? 'starboard' : 'port');
    out.push({ change: 'tack', pair: { ...p, wind: { ...w, own: flip(w.own), other: flip(w.other) } } });
    out.push({ change: 'windward', pair: { ...p, wind: { ...w, ownWindward: !w.ownWindward } } });
  }
  return out;
}

// --- the questions ---------------------------------------------------------

interface Base {
  seed: number;
  situation: Situation;
  /** the engine's verdict on it */
  verdict: QuizVerdict;
  answerIndex: number;
}

export interface VerdictOption {
  verdict: QuizVerdict;
  /** the change that would make it right; absent on the right one */
  change?: EncounterChange;
}
export interface VerdictQuestion extends Base {
  kind: 'verdict';
  options: VerdictOption[];
}

export interface SightingOption {
  facts: FactRecord;
  /** own ship's bearing off her bow */
  theta: number;
  verdict: QuizVerdict;
}
export interface SightingQuestion extends Base {
  kind: 'sighting';
  /** the lights she shows, seen from `theta` */
  display: Display;
  theta: number;
  options: SightingOption[];
}

export type ActionId =
  | 'astern'
  | 'ahead'
  | 'clear'
  | 'hold'
  | 'small'
  | 'signal'
  | 'pastBeam'
  | 'toStarboard'
  | 'toPort'
  | 'portToPort'
  | 'starboardToStarboard'
  | 'eachHold'
  | 'slacken'
  | 'early'
  | 'bestAid'
  | 'leaveIt'
  | 'turn'
  | 'asInSight';
export interface ActionOption {
  id: ActionId;
  /** the side she turns to, where the words name one */
  side?: 'port' | 'starboard';
  /** whether the paragraphs cited ask for or allow it, or are against it */
  lawful: boolean;
  cites: string[];
}
/** The moment an action question is about: a duty, or a stage of Rule 17. */
export type ActionStage = 'early' | 'mayAct' | 'mustAct' | 'giveWay' | 'headOn' | 'restricted';
export interface ActionQuestion extends Base {
  kind: 'action';
  stage: ActionStage;
  options: ActionOption[];
}

export type EncounterQuestion = VerdictQuestion | SightingQuestion | ActionQuestion;

/** An option's identity, free of any language. */
export function optionId(q: EncounterQuestion, i: number): string {
  if (q.kind === 'verdict') return verdictId(q.options[i]!.verdict);
  if (q.kind === 'action') {
    const o = q.options[i]!;
    return o.side ? `${o.id}.${o.side}` : o.id;
  }
  const { facts, theta, verdict } = q.options[i]!;
  const what = facts['fact:propulsion'] === 'propulsion:sail' ? 'sail' : String(facts['fact:activity']).slice(9);
  return `${what}.${facts['fact:length_m']}@${theta}.${verdictId(verdict)}`;
}

/** The paragraphs the right answer rests on. */
export function citesOf(q: EncounterQuestion): string[] {
  if (q.kind === 'action') return q.options[q.answerIndex]!.cites;
  const { type, role, cite } = q.verdict;
  if (type === 'head-on') return ['14(a)', cite];
  if (type === 'restricted') return [cite, '19(d)'];
  return [cite, role === 'give-way' ? '16' : '17(a)(i)'];
}

/** Four options, the right one among them, in the seed's order. */
function dealt<T>(right: T, wrong: T[], rng: Rng): { options: T[]; answerIndex: number } | null {
  if (wrong.length < OPTIONS - 1) return null;
  const options = shuffle([right, ...shuffle([...wrong], rng).slice(0, OPTIONS - 1)], rng);
  return { options, answerIndex: options.indexOf(right) };
}

function verdictQuestion(seed: number, p: Pair, rng: Rng): VerdictQuestion | null {
  const situation = situationOf(p);
  const e = encounterIn(J, situation);
  const verdict = quizVerdict(situation, e);
  if (!e || !verdict) return null;
  const holding = holdingRules(situation, e);
  const wrong = new Map<string, VerdictOption>();
  for (const { change, pair: q } of shuffle(neighbours(p), rng)) {
    const v = quizVerdict(situationOf(q));
    if (v && !wrong.has(verdictId(v)) && isWrong(v, verdict, holding))
      wrong.set(verdictId(v), { verdict: v, change });
  }
  const d = dealt<VerdictOption>({ verdict }, [...wrong.values()], rng);
  return d && { kind: 'verdict', seed, situation, verdict, ...d };
}

/** The same vessel, own ship's part the wrong way round. */
const partSwapped = (o: SightingOption): SightingOption => ({
  ...o,
  verdict: { ...o.verdict, role: o.verdict.role === 'give-way' ? 'stand-on' : 'give-way' },
});

function sightingQuestion(seed: number, p: Pair, rng: Rng): SightingQuestion | null {
  const situation = situationOf(p);
  const verdict = quizVerdict(situation);
  if (!verdict) return null;
  const facts = situation.other!.fact;
  const theta = p.aspect;
  const display = pick(rng, evaluateSignalsIn(J, facts).displays);
  const scene = visibleSignature(facts, display, theta);
  if (scene === '') return null;
  const looksLike = (f: FactRecord, t: number) =>
    evaluateSignalsIn(J, f).displays.some((d) => visibleSignature(f, d, t) === scene);
  const others: SightingOption[] = [];
  for (const { change, pair: q } of shuffle(neighbours(p), rng)) {
    if (change === 'outOfSight') continue;
    const s = situationOf(q);
    const v = quizVerdict(s);
    const o = v && { facts: s.other!.fact, theta: q.aspect, verdict: v };
    // she must look different in every display she may show
    if (o && !looksLike(o.facts, o.theta)) others.push(o);
  }
  const answer: SightingOption = { facts, theta, verdict };
  // half the time two vessels, each with own ship's part both ways round: one
  // such pair alone would say the answer is in it
  const twin = others.find((o) => o.verdict.role !== 'each');
  const wrong =
    verdict.role !== 'each' && twin && rng() < 0.5
      ? [partSwapped(answer), twin, partSwapped(twin)]
      : others;
  const d = dealt(answer, wrong, rng);
  return d && { kind: 'sighting', seed, situation, verdict, display, theta, ...d };
}

const sideOf = (alterDeg: number): 'starboard' | 'port' => (alterDeg > 0 ? 'starboard' : 'port');
const right = (id: ActionId, cites: string[], alterDeg?: number): ActionOption => ({
  id,
  lawful: true,
  cites,
  ...(alterDeg === undefined ? {} : { side: sideOf(alterDeg) }),
});
const against = (id: ActionId, cites: string[], alterDeg?: number): ActionOption => ({
  ...right(id, cites, alterDeg),
  lawful: false,
});

/** The options at one stage of the guidance: the turn it reads from the
 * Rules, the one it finds barred, and other conduct each contrary to the
 * paragraph it names. `asked` is the answer; null where this pair does not
 * make a clean question. */
function actions(
  g: Guidance,
  verdict: QuizVerdict,
  rng: Rng,
): { stage: ActionStage; asked: ActionOption; rest: ActionOption[] } | null {
  const first = g.steps[0]!;
  if (g.seat !== 'self') return null;
  if (g.duty === 'role:stand-on') {
    const stage = pick(rng, ['early', 'mayAct', 'mayAct', 'mustAct'] as const);
    if (stage === 'early')
      return {
        stage,
        asked: right('hold', first.lawful.cites),
        rest: [
          against('early', ['17(a)(i)'], 1),
          against('early', ['17(a)(i)'], -1),
          against('slacken', ['17(a)(i)']),
        ],
      };
    if (stage === 'mayAct') {
      const step = g.steps.find((x) => x.cite === '17(a)(ii)')!;
      // asked only where 17(c) bars a turn: elsewhere no option is contrary
      if (step.prohibited?.id !== 'toPort') return null;
      return {
        stage,
        asked: against('toPort', step.prohibited.cites),
        rest: [
          right('toStarboard', step.lawful.cites),
          right('slacken', ['17(a)(ii)']),
          right('hold', ['17(a)(ii)']),
        ],
      };
    }
    return {
      stage,
      asked: right('bestAid', ['17(b)']),
      rest: [
        against('hold', ['17(b)']),
        against('signal', ['17(b)']),
        against('leaveIt', ['17(b)']),
      ],
    };
  }
  const { lawful, prohibited } = first;
  const small = against('small', ['8(b)'], lawful.alterDeg);
  if (g.duty === 'situation:head-on')
    return {
      stage: 'headOn',
      asked: right('portToPort', lawful.cites),
      rest: [
        against('starboardToStarboard', prohibited!.cites),
        against('eachHold', ['14(a)']),
        small,
      ],
    };
  if (g.duty === 'visibility:restricted') {
    // a vessel being overtaken, or right astern, leaves no turn barred
    if (!prohibited || lawful.alterDeg === 0) return null;
    return {
      stage: 'restricted',
      asked: right('turn', lawful.cites, lawful.alterDeg),
      rest: [
        against('turn', prohibited.cites, prohibited.alterDeg),
        against('asInSight', ['19(d)']),
        small,
      ],
    };
  }
  if (g.duty !== 'role:give-way') return null;
  const hold = against('hold', ['16']);
  const signal = against('signal', ['16']);
  if (verdict.type === 'crossing') {
    if (lawful.ahead || lawful.alterDeg < 0 || prohibited?.id !== 'ahead') return null;
    // her present course already crosses ahead: there is no turn to name
    if (prohibited.alterDeg === 0) return null;
    return {
      stage: 'giveWay',
      asked: right('astern', lawful.cites, lawful.alterDeg),
      rest: [against('ahead', prohibited.cites, prohibited.alterDeg), hold, small, signal],
    };
  }
  return {
    stage: 'giveWay',
    asked: right('clear', lawful.cites, lawful.alterDeg),
    rest: [
      hold,
      small,
      signal,
      ...(verdict.type === 'overtaking' ? [against('pastBeam', ['13(d)'])] : []),
    ],
  };
}

/** How near the two are, nm, at the stages of Rule 17 that say so: 17(b)'s is
 * "so close", and no number is given. */
const STAGE_RANGE_NM: Partial<Record<ActionStage, number>> = { mayAct: 0.6, mustAct: 0.2 };

function actionQuestion(seed: number, p: Pair, rng: Rng): ActionQuestion | null {
  const situation = situationOf(p);
  const e = encounterIn(J, situation);
  const verdict = quizVerdict(situation, e);
  if (!e || !verdict) return null;
  const g = guidanceFor(J, situation, e);
  if ('none' in g) return null;
  const a = actions(g, verdict, rng);
  const d = a && dealt(a.asked, a.rest, rng);
  if (!a || !d) return null;
  // the range is in no predicate, so the verdict stands at the nearer one
  const rangeNm = STAGE_RANGE_NM[a.stage] ?? p.rangeNm;
  return {
    kind: 'action',
    seed,
    situation: situationOf({ ...p, rangeNm }),
    verdict,
    stage: a.stage,
    ...d,
  };
}

const SALT: Record<EncounterKind, number> = { verdict: 0x1e4d, sighting: 0x516e, action: 0xac7 };
const ATTEMPTS = 400;

/** The question a seed asks. The same seed asks the same one. */
export function makeEncounterQuestion(kind: EncounterKind, seed: number): EncounterQuestion {
  const rng = mulberry32(seed ^ SALT[kind]);
  // the meeting and the side are drawn once, so the ones hard to sample are
  // asked as often
  const meeting = pick(rng, MEETINGS[kind]);
  const toPort = rng() < 0.5;
  for (let i = 0; i < ATTEMPTS; i++) {
    const p = samplePair(rng, meeting, toPort);
    if (!p) continue;
    const q =
      kind === 'verdict'
        ? verdictQuestion(seed, p, rng)
        : kind === 'sighting'
          ? sightingQuestion(seed, p, rng)
          : actionQuestion(seed, p, rng);
    if (q) return q;
  }
  throw new Error(`could not generate a ${kind} question from seed ${seed}`);
}

// --- Identify's third step -------------------------------------------------

/** Where the other vessel bears from own ship, as degrees off the bow. Each
 * sector keeps to one side of 13(b)'s line, so the beam runs to 112.5. */
export const BEARING_SECTORS = {
  ahead: [-10, -5, 0, 5, 10],
  'starboard-bow': [15, 25, 35, 45, 55, 65, 75],
  'starboard-beam': [80, 90, 100, 105, 110],
  'starboard-quarter': [115, 125, 135, 145, 155, 165],
  astern: [170, 175, 180, 185, 190],
  'port-quarter': [195, 205, 215, 225, 235, 245],
  'port-beam': [250, 255, 260, 270, 280],
  'port-bow': [285, 295, 305, 315, 325, 335, 345],
} as const;
export type BearingSector = keyof typeof BEARING_SECTORS;

export interface SightedVerdict {
  /** own ship's part, or why there is none: Rule 12 wants the wind, or no
   * Rule of Section II gives her one */
  verdict: QuizVerdict | 'wind' | 'none';
  /** the paragraph by which own ship shall not impede her, when one does */
  impede?: string;
  /** the bearings off her bow this holds from */
  thetas: number[];
  /** one such pair */
  situation: Situation;
}

const OWN_SOG = 8;
/** No faster than this many times own ship: past it, no such vessel. */
const FASTEST = 6;

/** Her speed for a steady, closing bearing; null when none gives one. A
 * stopped vessel's bearing is steady only from right ahead. */
function sightedSpeed(facts: FactRecord, bearing: number, theta: number): number | null {
  if (facts['fact:making_way'] === false || facts['fact:position'] !== 'position:underway')
    return bearing === 0 ? 0 : null;
  if (bearing % 180 === 0 && theta % 180 === 0) {
    if (bearing === 0) return theta === 0 ? OWN_SOG : OWN_SOG / 2;
    return theta === 0 ? OWN_SOG * 1.5 : null;
  }
  const sog = steadySpeed(wrapDegrees(bearing), theta, OWN_SOG);
  return sog !== null && sog <= OWN_SOG * FASTEST ? sog : null;
}

/** What a vessel identified by her lights is to own ship, on a steady bearing
 * in one sector and in sight: each verdict, with the aspects it holds from.
 * Empty when she cannot be showing own ship any of these aspects there. */
export function sightedVerdicts(
  facts: FactRecord,
  thetas: number[],
  sector: BearingSector,
  own: 'power' | 'sail',
): SightedVerdict[] {
  const out = new Map<string, SightedVerdict>();
  for (const theta of thetas)
    for (const bearing of BEARING_SECTORS[sector]) {
      const sog = sightedSpeed(facts, bearing, theta);
      if (sog === null) continue;
      const situation = pair({
        own: factsOf(own, 15),
        target: facts,
        ownHeading: 0,
        targetHeading: wrapDegrees(bearing + 180 - theta),
        relativeBearing: wrapDegrees(bearing),
        rangeM: NM,
        ownSog: OWN_SOG,
        targetSog: Math.round(sog * 10) / 10,
      });
      const e = encounterIn(J, situation);
      if (!e) continue;
      const bySail = facts['fact:propulsion'] === 'propulsion:sail' && own === 'sail';
      const v = quizVerdict(situation, e);
      const none = bySail && facts['fact:position'] === 'position:underway' ? 'wind' : 'none';
      const impeding = e.evaluation.roles.self.find((r) => r.role === 'role:shall-not-impede');
      const verdict = v ?? none;
      const impede = impeding && citeOf(impeding.by);
      const key = `${v ? `${verdictId(v)}|${v.cite}` : none}|${impede ?? ''}`;
      const hit = out.get(key);
      if (!hit) out.set(key, { verdict, thetas: [theta], situation, ...(impede ? { impede } : {}) });
      else if (!hit.thetas.includes(theta)) hit.thetas.push(theta);
    }
  return [...out.values()];
}
