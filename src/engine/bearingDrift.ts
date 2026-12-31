// The aspect trainer's second step (#120): two looks at one vessel, some
// minutes apart, and what her bearing did between them. Own ship holds her
// course, so the bearing off the bow and the compass bearing change alike.
// The pair is moved by the encounter player's kinematics, and the range
// always closes: a steady bearing is then Rule 7(d)(i)'s risk of collision.

import { pair, ship } from '../data/encounterPresets';
import { aspectPool } from './aspect';
import type { AspectScene } from './aspect';
import { steadySpeed } from './encounterQuiz';
import { situationAt } from './kinematics';
import { mulberry32, shuffle } from './quiz';
import type { FactRecord } from './types';
import { wrapDegrees } from './situation';

/** Two looks each, so ten scenes in a drill, as in the first step. */
export const BEARING_PAIRS = 5;
/** How long each look lasts, ms. */
export const LOOK_MS = 2000;
/** The dark between the two looks, ms: without it the eye sees her jump. */
export const GAP_MS = 700;
/** Time at sea between the two looks, minutes. */
export const INTERVAL_MIN = 3;
/** The bearing changes by at least this, or does not change, degrees. */
export const MIN_DRIFT_DEG = 8;
const MAX_DRIFT_DEG = 30;
/** Draws tried for one pair before giving up, so an unsatisfiable pool throws. */
const ATTEMPTS = 400;
/** Both looks are this far off the bow, degrees: ahead of the beam, and clear
 * of the bow, where a bearing drawing ahead would cross to the other side. */
export const OFF_BOW: readonly [number, number] = [10, 85];

export const DRIFTS = ['ahead', 'steady', 'aft'] as const;
/** Her bearing draws toward own ship's bow, holds, or draws toward the stern. */
export type Drift = (typeof DRIFTS)[number];

export interface Look {
  /** where she bears off own ship's bow, degrees, starboard positive */
  bearing: number;
  /** own ship's bearing off her bow, 0-359, as the scene draws her */
  theta: number;
  rangeM: number;
}

export interface BearingPair extends Omit<AspectScene, 'theta'> {
  looks: [Look, Look];
  drift: Drift;
}

const NM = 1852;
const signed = (d: number) => ((wrapDegrees(d) + 180) % 360) - 180;

/** What the bearing did between two looks, or null where it is too small a
 * change to ask about, or too large a one to be a question. */
export function driftOf(first: number, second: number): Drift | null {
  const change = Math.abs(second) - Math.abs(first);
  // the kinematics round a bearing to a tenth of a degree
  if (Math.abs(change) <= 0.1) return 'steady';
  if (Math.abs(change) < MIN_DRIFT_DEG || Math.abs(change) > MAX_DRIFT_DEG) return null;
  return change < 0 ? 'ahead' : 'aft';
}

/** Speeds a vessel is given, kn, by what she is. */
function speedsOf(facts: FactRecord): [number, number] {
  if (facts['fact:propulsion'] === 'propulsion:oars') return [2, 4];
  const plain =
    facts['fact:propulsion'] === 'propulsion:power' && facts['fact:activity'] === 'activity:none';
  const top = facts['fact:max_speed_kn'];
  const most = plain ? 18 : 8;
  return [3, typeof top === 'number' ? Math.min(top, most) : most];
}

/** Vessels moving under their own way: a stopped one, or one in tow, has no
 * course and speed of her own to set. */
const moves = (s: { facts: FactRecord }) =>
  s.facts['fact:making_way'] !== false && s.facts['fact:activity'] !== 'activity:being_towed';

function samplePair(
  rng: () => number,
  pool: ReturnType<typeof aspectPool>,
  want: Drift,
): BearingPair | null {
  const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const vessel = pool[Math.floor(rng() * pool.length)]!;
  const side = rng() < 0.5 ? -1 : 1;
  const bearing = side * Math.round(between(OFF_BOW[0], OFF_BOW[1]));
  const theta = Math.floor(rng() * 360);
  const ownSog = Math.round(between(5, 14));
  const [slowest, fastest] = speedsOf(vessel.facts);
  const sog =
    want === 'steady' ? steadySpeed(wrapDegrees(bearing), theta, ownSog) : between(slowest, fastest);
  if (sog === null || sog < slowest || sog > fastest) return null;
  const targetHeading = wrapDegrees(bearing + 180 - theta);
  const rangeM = Math.round(between(1, 2) * NM);
  const start = pair({
    own: ship(15),
    target: vessel.facts,
    ownHeading: 0,
    targetHeading,
    relativeBearing: wrapDegrees(bearing),
    rangeM,
    ownSog,
    targetSog: sog,
  });
  const then = situationAt(start, [], INTERVAL_MIN * 60);
  const later = signed(then.self.geo!['geo:rel_bearing_deg'] as number);
  const laterRange = then.pair!.geo!['geo:range_m'] as number;
  const off = Math.abs(later);
  if (Math.sign(later) !== side || off < OFF_BOW[0] || off > OFF_BOW[1]) return null;
  if (laterRange >= rangeM || laterRange < NM / 4) return null;
  if (driftOf(bearing, later) !== want) return null;
  return {
    ...vessel,
    drift: want,
    looks: [
      { bearing, theta, rangeM },
      { bearing: later, theta: wrapDegrees(later + 180 - targetHeading), rangeM: laterRange },
    ],
  };
}

/** A drill's pairs, a pure function of the seed: each answer at least once. */
export function bearingPairs(
  seed: number,
  jurisdiction: string,
  n: number = BEARING_PAIRS,
): BearingPair[] {
  const pool = aspectPool(jurisdiction).filter(moves);
  if (pool.length === 0) return [];
  const rng = mulberry32(seed);
  const wanted = shuffle(
    Array.from({ length: n }, (_, i) => DRIFTS[i] ?? DRIFTS[Math.floor(rng() * DRIFTS.length)]!),
    rng,
  );
  return wanted.map((want) => {
    for (let i = 0; i < ATTEMPTS; i++) {
      const p = samplePair(rng, pool, want);
      if (p) return p;
    }
    throw new Error(`could not draw a ${want} pair from seed ${seed} under ${jurisdiction}`);
  });
}
