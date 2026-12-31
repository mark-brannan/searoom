// The two-vessel situation record (colregs ADR 0005): `self` and `other`,
// each a fact record with her kinematics, geometry, acts and history,
// `pair`, the encounter's symmetric geometry and its water, and `others`,
// the rest of the traffic reduced per sector around self (ADR 0023),
// a key `others:<sector>:<key>` with the sector in the class's place. The key list
// below is typed against colregs-engine's generated situation types, so a
// key the pencil schema adds, drops or retypes fails the typecheck here;
// situation.test.ts holds it to colregs data/facts.json, values and all.
// (facts.json itself is not read at run time: it would put 14 kB on the
// chunk every mode loads, for a list of thirty keys.)

import type { OthersSector, OthersSectorFacts, Situation, Vessel } from 'colregs-engine';
import type { FactRecord } from './types';

export type { Situation, Vessel };
export type Subject = 'self' | 'other' | 'pair' | 'others';
/** The classes a subject holds beside its fact record; under `others`, the
 * sectors. */
export type SituationClass = 'kin' | 'geo' | 'hist' | 'act' | 'env' | OthersSector;

export type SituationKeyType =
  | { kind: 'number'; nullable?: true }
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
/** One spec per key of a class, every key required; a key whose type
 * admits null says so. */
type ClassSpec<T> = {
  [K in keyof T]-?: null extends T[K]
    ? SpecOf<NonNullable<T[K]>> & { nullable: true }
    : SpecOf<NonNullable<T[K]>>;
};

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
  'hist:latched_at_s': { kind: 'number', nullable: true },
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
const OTHERS: ClassSpec<OthersSectorFacts> = {
  count: NUMBER,
  nearest_nm: NUMBER,
  foreclosed: BOOLEAN,
};
/** facts.json's sectors, in its order. */
const SECTORS: OthersSector[] = ['ahead', 'starboard', 'astern', 'port'];

const entries = (spec: Record<string, SituationKeyType>) =>
  Object.entries(spec) as [string, SituationKeyType][];

/** Every situation key, in schema order: self's, then other's, then the
 * pair's, then the other traffic's, sector by sector. */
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
  for (const cls of SECTORS)
    for (const [key, type] of entries(OTHERS)) out.push({ subject: 'others', cls, key, type });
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
  // a vessel the record does not hold yet starts with an empty fact record
  const holder = {
    ...((s[k.subject] as Bag | undefined) ??
      (k.subject === 'self' || k.subject === 'other' ? { fact: {} } : {})),
  };
  const cls = { ...((holder[k.cls] as Bag | undefined) ?? {}) };
  if (v === undefined) delete cls[k.key];
  else cls[k.key] = v;
  if (Object.keys(cls).length > 0) holder[k.cls] = cls;
  else delete holder[k.cls];
  return { ...s, [k.subject]: holder } as Situation;
}

const KN_TO_MPS = 1852 / 3600;
export const wrapDegrees = (d: number) => ((d % 360) + 360) % 360;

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
  return wrapDegrees(rel + ownHeading + 180 - targetHeading);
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
    other: { ...s.other, kin: { ...s.other.kin, 'kin:heading_deg': wrapDegrees(Math.round(heading)) } },
  });
}

/** The heading that puts own ship at aspect θ off the target's bow. */
export function targetHeadingFor(s: Situation, theta: number): number | undefined {
  const ownHeading = s.self.kin?.['kin:heading_deg'];
  const rel = s.self.geo?.['geo:rel_bearing_deg'];
  if (ownHeading === undefined || rel === undefined) return undefined;
  return wrapDegrees(rel + ownHeading + 180 - theta);
}

// Derived geometry (searoom#95). The relative quantities are redundant with
// the two kinematic states, and colregs facts.json declares how
// (its situation geometry consistency equations): the positions fix the range
// and the bearing, and the motion fixes the CPA, the TCPA and the bearing
// rate. The app derives each one it can, so a record it writes agrees with
// itself, unless the user sets it directly: the exam problem that states a
// bearing, the ARPA that hands over a CPA. The aspect is always derived, by
// the headings equation; setting it turns the target.

/** A key's id across subjects: `pair:geo:cpa_m`, `others:ahead:count`. */
export const keyId = (k: Pick<SituationKey, 'subject' | 'cls' | 'key'>) =>
  k.subject === 'others' ? `others:${k.cls}:${k.key}` : `${k.subject}:${k.key}`;

/** The keys the app derives unless set directly, in the order it derives them. */
export const DERIVABLE = [
  'pair:geo:range_m',
  'self:geo:rel_bearing_deg',
  'pair:geo:cpa_m',
  'pair:geo:tcpa_s',
  'pair:geo:bearing_change_deg_min',
] as const;
export type Derivable = (typeof DERIVABLE)[number];
export const isDerivable = (id: string): id is Derivable =>
  (DERIVABLE as readonly string[]).includes(id);

/** Mean earth radius, m (IUGG): the great circle's. */
const EARTH_M = 6_371_008.8;
const RAD = Math.PI / 180;
/** Rounded to `step`, the float noise of the division taken off. */
const tidy = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));

interface LatLon {
  latitude: number;
  longitude: number;
}

/** Great-circle range, m, and the initial true bearing from `a` to `b`. */
export function rangeBearing(a: LatLon, b: LatLon): { rangeM: number; bearing: number } {
  const φ1 = a.latitude * RAD;
  const φ2 = b.latitude * RAD;
  const Δφ = φ2 - φ1;
  const Δλ = (b.longitude - a.longitude) * RAD;
  const h =
    Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const rangeM = 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return { rangeM, bearing: wrapDegrees(Math.atan2(y, x) / RAD) };
}

/**
 * CPA, TCPA and the rate of change of the compass bearing, by facts.json's
 * motion equation: each vessel moves along her heading at her speed, the
 * other starts at `rangeM` on self's relative bearing. The bearing rate is
 * positive when the bearing is increasing; the TCPA negative once the CPA
 * is past.
 */
export function motion({
  ownHeading,
  ownSog,
  targetHeading,
  targetSog,
  relativeBearing,
  rangeM,
}: {
  ownHeading: number;
  ownSog: number;
  targetHeading: number;
  targetSog: number;
  relativeBearing: number;
  rangeM: number;
}): { cpaM: number; tcpaS: number; bearingChangeDegMin: number } {
  const b = (ownHeading + relativeBearing) * RAD;
  // east, north: the other from self, and her velocity relative to self
  const px = rangeM * Math.sin(b);
  const py = rangeM * Math.cos(b);
  const vx =
    (targetSog * Math.sin(targetHeading * RAD) - ownSog * Math.sin(ownHeading * RAD)) *
    KN_TO_MPS;
  const vy =
    (targetSog * Math.cos(targetHeading * RAD) - ownSog * Math.cos(ownHeading * RAD)) *
    KN_TO_MPS;
  const v2 = vx * vx + vy * vy;
  const tcpaS = v2 < 1e-12 ? 0 : -(px * vx + py * vy) / v2;
  const cpaM = Math.hypot(px + vx * tcpaS, py + vy * tcpaS);
  const r2 = px * px + py * py;
  const bearingChangeDegMin = r2 === 0 ? 0 : ((py * vx - px * vy) / r2 / RAD) * 60;
  return { cpaM, tcpaS, bearingChangeDegMin };
}

/** What each derivable key comes to, read off the record as it stands; a
 * key whose inputs the record lacks is absent. The motion starts from the
 * stated range and bearing where they are set directly, else from what the
 * positions fix, else from what is stated. */
export function derivedValues(
  s: Situation,
  direct: readonly string[] = [],
): Partial<Record<Derivable, number>> {
  const out: Partial<Record<Derivable, number>> = {};
  const ownHeading = s.self.kin?.['kin:heading_deg'];
  const a = s.self.kin?.['kin:position'];
  const b = s.other?.kin?.['kin:position'];
  if (a && b) {
    const { rangeM, bearing } = rangeBearing(a, b);
    out['pair:geo:range_m'] = tidy(rangeM, 1);
    if (ownHeading !== undefined)
      out['self:geo:rel_bearing_deg'] = tidy(wrapDegrees(bearing - ownHeading), 0.1) % 360;
  }
  const from = (id: 'pair:geo:range_m' | 'self:geo:rel_bearing_deg', stated?: number) =>
    direct.includes(id) ? stated : (out[id] ?? stated);
  const rangeM = from('pair:geo:range_m', s.pair?.geo?.['geo:range_m']);
  const relativeBearing = from(
    'self:geo:rel_bearing_deg',
    s.self.geo?.['geo:rel_bearing_deg'],
  );
  const ownSog = s.self.kin?.['kin:sog_kn'];
  const targetHeading = s.other?.kin?.['kin:heading_deg'];
  const targetSog = s.other?.kin?.['kin:sog_kn'];
  if (
    rangeM !== undefined &&
    relativeBearing !== undefined &&
    ownHeading !== undefined &&
    ownSog !== undefined &&
    targetHeading !== undefined &&
    targetSog !== undefined
  ) {
    const m = motion({ ownHeading, ownSog, targetHeading, targetSog, relativeBearing, rangeM });
    out['pair:geo:cpa_m'] = tidy(m.cpaM, 1);
    out['pair:geo:tcpa_s'] = tidy(m.tcpaS, 1);
    out['pair:geo:bearing_change_deg_min'] = tidy(m.bearingChangeDegMin, 0.01);
  }
  return out;
}

/** The situation with every derivable key not set directly brought into
 * agreement with what it is derived from, and the aspect with the headings. */
export function withDerived(s: Situation, direct: readonly string[] = []): Situation {
  const values = derivedValues(s, direct);
  let out = s;
  for (const k of SITUATION_KEYS) {
    const id = keyId(k);
    if (!isDerivable(id) || direct.includes(id)) continue;
    const v = values[id];
    if (v !== undefined) out = withSituationValue(out, k, v);
  }
  return withAspect(out);
}

/** Which of Part B's Sections II and III a pair is under: II for vessels in
 * sight of one another (11), III, Rule 19, for those that are not, as
 * colregs' 19(a) entry has it. A record that leaves `geo:in_sight` out says
 * neither. */
export type Sighting = 'in-sight' | 'restricted' | 'unstated';

export function sightingOf(s: Situation): Sighting {
  const seen = s.pair?.geo?.['geo:in_sight'];
  if (seen === undefined) return 'unstated';
  return seen ? 'in-sight' : 'restricted';
}

/** Whether the record states the restricted visibility 19(a) also needs, of
 * either vessel: "in or near" it is enough. */
export const statesRestricted = (s: Situation): boolean =>
  [s.self, s.other].some((v) => v?.fact['fact:visibility'] === 'visibility:restricted');

/** The same pair in restricted visibility and detected by radar alone, or
 * back in sight of one another. */
export function withRestricted(s: Situation, restricted: boolean): Situation {
  const vessel = (v: Vessel): Vessel => {
    const { 'fact:visibility': _, ...fact } = v.fact;
    return {
      ...v,
      fact: (restricted
        ? { ...fact, 'fact:visibility': 'visibility:restricted' }
        : fact) as FactRecord,
    };
  };
  return {
    ...s,
    self: vessel(s.self),
    ...(s.other ? { other: vessel(s.other) } : {}),
    pair: { ...s.pair, geo: { ...s.pair?.geo, 'geo:in_sight': !restricted } },
  };
}

/** The situation with one vessel's fact record replaced. */
export function withVesselFacts(
  s: Situation,
  vessel: 'self' | 'other',
  fact: FactRecord,
): Situation {
  return { ...s, [vessel]: { ...(s[vessel] ?? {}), fact } } as Situation;
}
