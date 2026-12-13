// The two-vessel situation record (colregs ADR 0005): `self` and `other`,
// each a fact record with her kinematics, geometry, acts and history, and
// `pair`, the encounter's symmetric geometry and its water. The key list
// below is typed against colregs-engine's generated situation types, so a
// key the pencil schema adds, drops or retypes fails the typecheck here;
// situation.test.ts holds it to colregs data/facts.json, values and all.
// (facts.json itself is not read at run time: it would put 14 kB on the
// chunk every mode loads, for a list of thirty keys.)

import type { Situation, Vessel } from 'colregs-engine';
import type { FactRecord } from './types';

export type { Situation, Vessel };
export type Subject = 'self' | 'other' | 'pair';
/** The classes a subject holds beside its fact record. */
export type SituationClass = 'kin' | 'geo' | 'hist' | 'act' | 'env';

export type SituationKeyType =
  | { kind: 'number' }
  | { kind: 'boolean' }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'position' };

export interface SituationKey {
  subject: Subject;
  cls: SituationClass;
  /** The schema key, e.g. `kin:heading_deg`. */
  key: string;
  type: SituationKeyType;
}

/** The spec a value type wants: an enum lists its values. */
type SpecOf<V> = [V] extends [string]
  ? { kind: 'enum'; values: readonly V[] }
  : [V] extends [number]
    ? { kind: 'number' }
    : [V] extends [boolean]
      ? { kind: 'boolean' }
      : { kind: 'position' };
/** One spec per key of a class, every key required. */
type ClassSpec<T> = { [K in keyof T]-?: SpecOf<NonNullable<T[K]>> };

type Pair = NonNullable<Situation['pair']>;
const NUMBER = { kind: 'number' } as const;
const BOOLEAN = { kind: 'boolean' } as const;

const KIN: ClassSpec<NonNullable<Vessel['kin']>> = {
  'kin:position': { kind: 'position' },
  'kin:heading_deg': NUMBER,
  'kin:sog_kn': NUMBER,
  'kin:rot_deg_min': NUMBER,
  'kin:dynamics': {
    kind: 'enum',
    values: [
      'dynamics:tanker',
      'dynamics:cargo',
      'dynamics:ferry',
      'dynamics:fishing',
      'dynamics:yacht',
      'dynamics:rib',
      'dynamics:unknown',
    ],
  },
  'kin:wind_side': {
    kind: 'enum',
    values: ['wind_side:port', 'wind_side:starboard', 'wind_side:unknown'],
  },
};
const GEO_OWN: ClassSpec<NonNullable<Vessel['geo']>> = {
  'geo:rel_bearing_deg': NUMBER,
  'geo:windward': BOOLEAN,
};
const ACT: ClassSpec<NonNullable<Vessel['act']>> = {
  'act:alter_course': {
    kind: 'enum',
    values: ['alter_course:starboard', 'alter_course:port'],
  },
  'act:astern_propulsion': BOOLEAN,
  'act:overtake_intent': {
    kind: 'enum',
    values: ['overtake_intent:starboard', 'overtake_intent:port'],
  },
  'act:overtaking_agreement': BOOLEAN,
  'act:doubt': BOOLEAN,
};
const HIST: ClassSpec<NonNullable<Vessel['hist']>> = {
  'hist:was_overtaking': BOOLEAN,
  'hist:latched_at_s': NUMBER,
};
const GEO_PAIR: ClassSpec<NonNullable<Pair['geo']>> = {
  'geo:range_m': NUMBER,
  'geo:bearing_change_deg_min': NUMBER,
  'geo:cpa_m': NUMBER,
  'geo:tcpa_s': NUMBER,
  'geo:in_sight': BOOLEAN,
  'geo:risk_of_collision': BOOLEAN,
};
const ENV: ClassSpec<NonNullable<Pair['env']>> = {
  'env:narrow_channel': BOOLEAN,
  'env:traffic_lane': BOOLEAN,
};

const entries = (spec: Record<string, SituationKeyType>) =>
  Object.entries(spec) as [string, SituationKeyType][];

/** Every situation key, in schema order: self's, then other's, then the pair's. */
export const SITUATION_KEYS: SituationKey[] = (() => {
  const vessel: [SituationClass, [string, SituationKeyType][]][] = [
    ['kin', entries(KIN)],
    ['geo', entries(GEO_OWN)],
    ['act', entries(ACT)],
    ['hist', entries(HIST)],
  ];
  const pair: [SituationClass, [string, SituationKeyType][]][] = [
    ['geo', entries(GEO_PAIR)],
    ['env', entries(ENV)],
  ];
  const out: SituationKey[] = [];
  for (const subject of ['self', 'other'] as const)
    for (const [cls, keys] of vessel)
      for (const [key, type] of keys) out.push({ subject, cls, key, type });
  for (const [cls, keys] of pair)
    for (const [key, type] of keys) out.push({ subject: 'pair', cls, key, type });
  return out;
})();

type Bag = Record<string, unknown>;

/** The value a situation holds at one key; undefined when absent. */
export function situationValue(s: Situation, k: SituationKey): unknown {
  const holder = s[k.subject] as Bag | undefined;
  return (holder?.[k.cls] as Bag | undefined)?.[k.key];
}

/** The situation with one key set, or dropped when `v` is undefined. */
export function withSituationValue(s: Situation, k: SituationKey, v: unknown): Situation {
  const holder = { ...((s[k.subject] as Bag | undefined) ?? {}) };
  const cls = { ...((holder[k.cls] as Bag | undefined) ?? {}) };
  if (v === undefined) delete cls[k.key];
  else cls[k.key] = v;
  if (Object.keys(cls).length > 0) holder[k.cls] = cls;
  else delete holder[k.cls];
  return { ...s, [k.subject]: holder } as Situation;
}

const KN_TO_MPS = 1852 / 3600;
const wrap = (d: number) => ((d % 360) + 360) % 360;

/** What the scene draws, read off a situation; null when it lacks the
 * headings, the bearing or the range. */
export interface PairScene {
  ownFacts: FactRecord;
  targetFacts: FactRecord;
  ownHeading: number;
  targetHeading: number;
  /** the target's bearing off own ship's bow */
  relativeBearing: number;
  rangeM: number;
  ownSpeedMps?: number;
  targetSpeedMps?: number;
  cpa?: { cpaM: number; tcpaS: number };
  env: { narrowChannel?: boolean; trafficLane?: boolean };
}

export function pairScene(s: Situation): PairScene | null {
  const own = s.self;
  const target = s.other;
  if (!target) return null;
  const ownHeading = own.kin?.['kin:heading_deg'];
  const targetHeading = target.kin?.['kin:heading_deg'];
  const relativeBearing = own.geo?.['geo:rel_bearing_deg'];
  const rangeM = s.pair?.geo?.['geo:range_m'];
  if (
    ownHeading === undefined ||
    targetHeading === undefined ||
    relativeBearing === undefined ||
    rangeM === undefined
  )
    return null;
  const ownSog = own.kin?.['kin:sog_kn'];
  const targetSog = target.kin?.['kin:sog_kn'];
  const cpaM = s.pair?.geo?.['geo:cpa_m'];
  const tcpaS = s.pair?.geo?.['geo:tcpa_s'];
  return {
    ownFacts: own.fact,
    targetFacts: target.fact,
    ownHeading,
    targetHeading,
    relativeBearing,
    rangeM,
    ownSpeedMps: ownSog === undefined ? undefined : ownSog * KN_TO_MPS,
    targetSpeedMps: targetSog === undefined ? undefined : targetSog * KN_TO_MPS,
    cpa: cpaM !== undefined && tcpaS !== undefined ? { cpaM, tcpaS } : undefined,
    env: {
      narrowChannel: s.pair?.env?.['env:narrow_channel'],
      trafficLane: s.pair?.env?.['env:traffic_lane'],
    },
  };
}

/**
 * `other:geo:rel_bearing_deg` (aspect) from the headings and self's relative
 * bearing, by facts.json's headings equation:
 * self.rel + self.heading + 180 == other.rel + other.heading (mod 360).
 * Undefined when any of the three is absent.
 */
export function aspectOf(s: Situation): number | undefined {
  const ownHeading = s.self.kin?.['kin:heading_deg'];
  const rel = s.self.geo?.['geo:rel_bearing_deg'];
  const targetHeading = s.other?.kin?.['kin:heading_deg'];
  if (ownHeading === undefined || rel === undefined || targetHeading === undefined)
    return undefined;
  return wrap(rel + ownHeading + 180 - targetHeading);
}

/** The situation with `other:geo:rel_bearing_deg` made to agree with the
 * headings and self's bearing, so no record the app writes is inconsistent. */
export function withAspect(s: Situation): Situation {
  const aspect = aspectOf(s);
  if (aspect === undefined || !s.other) return s;
  return {
    ...s,
    other: { ...s.other, geo: { ...s.other.geo, 'geo:rel_bearing_deg': aspect } },
  };
}

/** The situation with the target turned to `heading`, aspect kept consistent. */
export function withTargetHeading(s: Situation, heading: number): Situation {
  if (!s.other) return s;
  return withAspect({
    ...s,
    other: { ...s.other, kin: { ...s.other.kin, 'kin:heading_deg': wrap(Math.round(heading)) } },
  });
}

/** The heading that puts own ship at aspect θ off the target's bow. */
export function targetHeadingFor(s: Situation, theta: number): number | undefined {
  const ownHeading = s.self.kin?.['kin:heading_deg'];
  const rel = s.self.geo?.['geo:rel_bearing_deg'];
  if (ownHeading === undefined || rel === undefined) return undefined;
  return wrap(rel + ownHeading + 180 - theta);
}
