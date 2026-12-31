// Encounter playback (searoom#96 items 1-2): the two vessels moved through
// time, own ship under the learner's helm, the situation record recomputed
// at every step. The target holds her course and speed. A run is its start
// record plus the helm orders given so far, so any moment of it is replayed
// from the start: scrubbing back and forth lands on the same record. So does
// Rule 13(d)'s history: a vessel found overtaking at any step keeps
// `hist:was_overtaking` for the rest of the run.

import { applicability } from '../data/colregs';
import { windFrom } from './manoeuvre';
import { pairScene, withDerived, wrapDegrees } from './situation';
import type { Situation } from './situation';

/** One helm order on own ship, given `atS` seconds into the run. */
export interface HelmOrder {
  atS: number;
  headingDeg?: number;
  sogKn?: number;
}

/** The integration step, s. */
export const STEP_S = 1;
/** Own ship's rate of turn while she answers a course order, deg/min,
 * positive to starboard as `kin:rot_deg_min` is. */
export const TURN_RATE_DEG_MIN = 60;

const KN_TO_MPS = 1852 / 3600;
const RAD = Math.PI / 180;
const EARTH_M = 6_371_008.8;
/** The shortest turn from `a` to `b`, deg, positive to starboard. */
const turn = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));
/** 13(a)'s sector, read from colregs' entry: where the overtaking vessel
 * bears from the one she comes up with, deg. */
const ASTERN = (
  applicability.entries.find((e) => e.id === 'rule:13a') as unknown as {
    when: { any_of: [{ 'other:geo:rel_bearing_deg': { gt: number; lt: number } }] };
  }
).when.any_of[0]['other:geo:rel_bearing_deg'];
const astern = (bearing: number) => wrapDegrees(bearing) > ASTERN.gt && wrapDegrees(bearing) < ASTERN.lt;

interface EastNorth {
  e: number;
  n: number;
}

const velocity = (headingDeg: number, sogKn: number): EastNorth => ({
  e: sogKn * KN_TO_MPS * Math.sin(headingDeg * RAD),
  n: sogKn * KN_TO_MPS * Math.cos(headingDeg * RAD),
});

/** A position moved by a small east/north offset, m. */
function moved(p: { latitude: number; longitude: number }, d: EastNorth) {
  return {
    latitude: p.latitude + d.n / EARTH_M / RAD,
    longitude: p.longitude + d.e / (EARTH_M * Math.cos(p.latitude * RAD)) / RAD,
  };
}

/** Whether a situation holds what a run needs: both headings and speeds,
 * the bearing and the range. */
export function canPlay(s: Situation): boolean {
  const scene = pairScene(s);
  return !!scene && scene.ownSpeedMps !== undefined && scene.targetSpeedMps !== undefined;
}

/**
 * The record `tS` seconds into a run from `start`, own ship obeying `orders`.
 * Each step moves both vessels along their headings; own ship turns toward
 * an ordered course at `TURN_RATE_DEG_MIN` and takes an ordered speed at
 * once. Until a course order she turns at the rate the start states. While
 * she turns, the record says so (`kin:rot_deg_min`,
 * `act:alter_course`). The range and bearing follow the motion (the
 * positions, where both are stated), and the CPA, TCPA and bearing rate are
 * derived afresh, whatever the start set directly. A vessel the run has
 * found overtaking (13(a)) has `hist:was_overtaking` set, and it stays set:
 * colregs carries no "past and clear", so only a new run clears it. `start`
 * itself when the record cannot play.
 */
export function situationAt(
  start: Situation,
  orders: readonly HelmOrder[],
  tS: number,
): Situation {
  const scene = pairScene(start);
  const ownSog0 = start.self.kin?.['kin:sog_kn'];
  const targetSog = start.other?.kin?.['kin:sog_kn'];
  if (!scene || ownSog0 === undefined || targetSog === undefined || !start.other) return start;

  const sorted = [...orders].sort((a, b) => a.atS - b.atS);
  const vt = velocity(scene.targetHeading, targetSog);
  const b0 = (scene.ownHeading + scene.relativeBearing) * RAD;
  // the target from own ship, and how far each has gone, east and north
  const rel: EastNorth = { e: scene.rangeM * Math.sin(b0), n: scene.rangeM * Math.cos(b0) };
  const ownRun: EastNorth = { e: 0, n: 0 };
  let heading = scene.ownHeading;
  let sog = ownSog0;
  let ordered = heading;
  // until a course order, own ship's rate of turn and alteration are the start's
  const startRot = start.self.kin?.['kin:rot_deg_min'] ?? 0;
  let steered = false;
  let next = 0;
  const obey = (t: number) => {
    for (; next < sorted.length && sorted[next]!.atS <= t; next++) {
      const o = sorted[next]!;
      if (o.headingDeg !== undefined) {
        ordered = wrapDegrees(o.headingDeg);
        steered = true;
      }
      if (o.sogKn !== undefined) sog = Math.max(0, o.sogKn);
    }
  };
  // 13(d): who has been overtaking so far, and so stays it
  let ownWas = start.self.hist?.['hist:was_overtaking'] === true;
  let targetWas = start.other.hist?.['hist:was_overtaking'] === true;
  const inSight =
    start.pair?.geo?.['geo:in_sight'] === true &&
    [start.self, start.other].every((v) => v.fact['fact:position'] === 'position:underway');
  const latch = () => {
    if (!inSight || ownWas || targetWas) return;
    // the CPA is still ahead: the pair is closing
    const vo = velocity(heading, sog);
    if (rel.e * (vt.e - vo.e) + rel.n * (vt.n - vo.n) >= 0) return;
    const bearing = Math.atan2(rel.e, rel.n) / RAD;
    ownWas = astern(bearing + 180 - scene.targetHeading);
    targetWas = astern(bearing - heading);
  };
  const end = Math.max(0, tS);
  for (let t = 0; t < end; ) {
    obey(t);
    latch();
    const dt = Math.min(STEP_S, end - t);
    const left = turn(heading, ordered);
    const swing = steered
      ? Math.sign(left) * Math.min(Math.abs(left), (TURN_RATE_DEG_MIN * dt) / 60)
      : (startRot * dt) / 60;
    // along the mean heading of the step, so a turn bends the track
    const vo = velocity(heading + swing / 2, sog);
    rel.e += (vt.e - vo.e) * dt;
    rel.n += (vt.n - vo.n) * dt;
    ownRun.e += vo.e * dt;
    ownRun.n += vo.n * dt;
    heading = wrapDegrees(heading + swing);
    t += dt;
  }
  obey(end);
  latch();
  // nothing has moved and nothing been ordered: the start as it was stated
  if (end === 0 && next === 0) return start;

  const turning = Math.abs(turn(heading, ordered)) > 1e-9;
  const side = turn(heading, ordered) > 0 ? 'alter_course:starboard' : 'alter_course:port';
  const { 'act:alter_course': _, ...acts } = start.self.act ?? {};
  const rangeM = Math.hypot(rel.e, rel.n);
  const ownPos = start.self.kin?.['kin:position'];
  const targetPos = start.other.kin?.['kin:position'];
  const both = ownPos && targetPos;

  const out: Situation = {
    ...start,
    self: {
      ...start.self,
      kin: {
        ...start.self.kin,
        'kin:heading_deg': round(heading, 0.1) % 360,
        'kin:sog_kn': sog,
        'kin:rot_deg_min': !steered
          ? startRot
          : turning
            ? Math.sign(turn(heading, ordered)) * TURN_RATE_DEG_MIN
            : 0,
        ...(both ? { 'kin:position': moved(ownPos, ownRun) } : {}),
      },
      geo: {
        ...start.self.geo,
        'geo:rel_bearing_deg':
          round(wrapDegrees(Math.atan2(rel.e, rel.n) / RAD - heading), 0.1) % 360,
      },
      act: !steered ? start.self.act : turning ? { ...acts, 'act:alter_course': side } : acts,
    },
    other: both
      ? {
          ...start.other,
          kin: {
            ...start.other.kin,
            'kin:position': moved(targetPos, { e: vt.e * end, n: vt.n * end }),
          },
        }
      : { ...start.other },
    pair: {
      ...start.pair,
      geo: { ...start.pair?.geo, 'geo:range_m': round(rangeM, 1) },
    },
  };
  if (Object.keys(out.self.act ?? {}).length === 0) delete out.self.act;
  if (ownWas) out.self.hist = { ...out.self.hist, 'hist:was_overtaking': true };
  if (targetWas) out.other!.hist = { ...out.other!.hist, 'hist:was_overtaking': true };
  // nothing derivable is held as the start set it: the motion moves all of it
  return withDerived(underWind(out, start));
}

/** Each sailing vessel's wind side, and which is to windward, after the pair
 * has moved: the wind holds where the start's statements put it. As stated
 * where they put it nowhere. */
function underWind(s: Situation, start: Situation): Situation {
  const from = windFrom(start)?.fromDeg;
  const scene = pairScene(s);
  if (from === undefined || !scene || !s.other) return s;
  const side = (heading: number) =>
    wrapDegrees(from - heading) < 180 ? 'wind_side:starboard' : 'wind_side:port';
  // windFrom answers only when every vessel that states a side is under sail
  const vessel = (v: Situation['self'], heading: number): Situation['self'] => ({
    ...v,
    kin: { ...v.kin, 'kin:wind_side': side(heading) },
  });
  const self = vessel(s.self, scene.ownHeading);
  const other = vessel(s.other, scene.targetHeading);
  // Rule 12(a)(ii) asks who is to windward only of two on the same tack
  const stated = s.self.geo?.['geo:windward'] !== undefined;
  if (!stated && self.kin!['kin:wind_side'] !== other.kin!['kin:wind_side'])
    return { ...s, self, other };
  const otherUpwind = Math.cos((from - scene.ownHeading - scene.relativeBearing) * RAD) > 0;
  return {
    ...s,
    self: { ...self, geo: { ...self.geo, 'geo:windward': !otherUpwind } },
    other: { ...other, geo: { ...other.geo, 'geo:windward': otherUpwind } },
  };
}

/** The longest a course order takes to carry out: the half circle, s. */
const LONGEST_TURN_S = (180 / TURN_RATE_DEG_MIN) * 60;

/** How long a run lasts, s: twice the time to CPA, so the passing is seen
 * as well as the approach, within ten minutes and an hour. Helm orders move
 * the CPA, so the run stretches to the one they lead to, and never ends
 * before the last order is carried out. It hangs on the orders alone, not
 * on the moment shown, so it holds still while the run plays. */
export function runLength(start: Situation, orders: readonly HelmOrder[] = []): number {
  const tcpa = (s: Situation) => s.pair?.geo?.['geo:tcpa_s'] ?? 0;
  let wanted = Math.max(600, 2 * tcpa(start));
  if (orders.length > 0) {
    const settled = Math.max(...orders.map((o) => o.atS)) + LONGEST_TURN_S;
    const passing = settled + tcpa(situationAt(start, orders, settled));
    wanted = Math.max(wanted, settled, 2 * passing);
  }
  return Math.min(3600, Math.ceil(wanted / 60) * 60);
}

/** The orders a new one replaces: any given later than `atS`, since the run
 * from here on is the new order's. */
export const withOrder = (orders: readonly HelmOrder[], order: HelmOrder): HelmOrder[] => [
  ...orders.filter((o) => o.atS <= order.atS),
  order,
];
