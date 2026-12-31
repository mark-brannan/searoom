// Manoeuvre guidance (searoom#129): from the engine's verdict, the manoeuvre
// the Rules ask of a vessel, the one they bar, and for the vessel standing on
// the three stages of Rule 17. Every line names the paragraphs it is read
// from. What a paragraph leaves open is never filled in as if it were the
// Rule: the sizes below are this app's, chosen to have something to draw.

import type { EffectRole } from 'colregs-engine';
import { citeOf, strongestRole, swapped } from './encounter';
import type { Encounter, Seat } from './encounter';
import { evaluateCircumstancesIn } from './evaluate';
import { motion, pairScene, sightingOf, withRestricted, wrapDegrees } from './situation';
import type { Situation } from './situation';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { ruleOf } from '../data/cites';

const NM = 1852;
/** The least alteration drawn. 8(b) says "large enough to be readily
 * apparent" and gives no number. */
export const LEAST_ALTERATION_DEG = 30;
/** The passing distance drawn for, or half the present range when that is
 * less. 8(d) says "a safe distance" and gives no number. */
export const PASSING_DISTANCE_M = 0.5 * NM;
/** How near the wind a vessel under sail is drawn heading. No Rule says. */
const CLOSEST_TO_WIND_DEG = 45;
const ALTERATIONS = [30, 45, 60, 75, 90, 105, 120];

export type Modality = 'shall' | 'may';

/** One statement of the guidance: its catalog id is
 * `encounters.manoeuvre.line.<id>`, its paragraphs the ones it rests on. */
export interface Line {
  id: string;
  cites: string[];
}

export interface Course {
  seat: Seat;
  /** degrees to starboard, negative to port; 0 is her course kept */
  alterDeg: number;
  heading: number;
}

export interface Manoeuvre extends Line, Course {
  /** what the paragraph makes of it; read for a lawful one */
  modality: Modality;
  /** the closest the two come from here on, and when; absent where the
   * drawing cannot stand for the distance the paragraph speaks of */
  cpa?: { cpaM: number; tcpaS: number };
  /** whether she crosses ahead of the other vessel */
  ahead: boolean;
  /** the other vessel's own manoeuvre it assumes, when she is to act too */
  with?: Course;
  /** Rule 34's signals for it, as colregs entry ids */
  signals: string[];
  /** Inland, where the signal states an intention rather than an action: its
   * paragraph, and the side she means to leave the other vessel on */
  intent?: Intent;
}

export interface Intent {
  cite: '34(a)(i)' | '34(c)(i)';
  leaves: 'port' | 'starboard';
}

export interface Step {
  /** the paragraph this stage is: 14(a), 16, 17(a)(i), 8(f)(i) ... */
  cite: string;
  lawful: Manoeuvre;
  /** null where no paragraph bars a particular manoeuvre at this stage */
  prohibited: Manoeuvre | null;
  notes: Line[];
}

export interface Guidance {
  /** whose manoeuvre it is: own ship's, or the other's when only she has a
   * duty to act */
  seat: Seat;
  duty: EffectRole | 'situation:head-on' | 'visibility:restricted';
  steps: Step[];
  /** the signals the notes name: 34(a) astern, 34(d) doubt */
  astern: string[];
  doubt: string[];
}

/** Why there is no guidance: the lines were not read against that
 * jurisdiction's paragraphs, no paragraph gives a duty to act, or the record
 * cannot be drawn. */
export type NoGuidance = { none: 'jurisdiction' | 'duty' | 'geometry' };

const RAD = Math.PI / 180;
/** The angle between two directions, 0 to 180. */
const between = (a: number, b: number) => Math.abs(wrapDegrees(a - b + 180) - 180);

interface Pair {
  heading: number;
  sog: number;
  otherHeading: number;
  otherSog: number;
  /** true bearing of the other vessel */
  bearing: number;
  rangeM: number;
}

function pairOf(s: Situation): Pair | null {
  const scene = pairScene(s);
  const sog = s.self.kin?.['kin:sog_kn'];
  const otherSog = s.other?.kin?.['kin:sog_kn'];
  if (!scene || sog === undefined || otherSog === undefined) return null;
  return {
    heading: scene.ownHeading,
    sog,
    otherHeading: scene.targetHeading,
    otherSog,
    bearing: wrapDegrees(scene.ownHeading + scene.relativeBearing),
    rangeM: scene.rangeM,
  };
}

/** What comes of her altering, the other holding on unless she alters too. */
function outcome(p: Pair, alterDeg: number, otherAlterDeg = 0) {
  const heading = wrapDegrees(p.heading + alterDeg);
  const otherHeading = wrapDegrees(p.otherHeading + otherAlterDeg);
  const m = motion({
    ownHeading: heading,
    ownSog: p.sog,
    targetHeading: otherHeading,
    targetSog: p.otherSog,
    relativeBearing: wrapDegrees(p.bearing - heading),
    rangeM: p.rangeM,
  });
  // a closest point already past leaves the present range the closest
  const cpa = m.tcpaS > 0 ? { cpaM: m.cpaM, tcpaS: m.tcpaS } : { cpaM: p.rangeM, tcpaS: 0 };
  return { alterDeg, heading, otherHeading, cpa, ahead: crossesAhead(p, heading, otherHeading) };
}

/** The side she has the other vessel on when they are closest. */
function leaves(p: Pair, o: Outcome): Intent['leaves'] {
  const k = (NM / 3600) * o.cpa.tcpaS;
  const at = (trig: (r: number) => number) =>
    p.rangeM * trig(p.bearing * RAD) +
    k * (p.otherSog * trig(o.otherHeading * RAD) - p.sog * trig(o.heading * RAD));
  const bearing = Math.atan2(at(Math.sin), at(Math.cos)) / RAD;
  return wrapDegrees(bearing - o.heading) < 180 ? 'starboard' : 'port';
}

/** Whether her track crosses the other's ahead of where the other then is. */
function crossesAhead(p: Pair, heading: number, otherHeading: number): boolean {
  const u = [Math.sin(otherHeading * RAD), Math.cos(otherHeading * RAD)];
  // her place and motion as the other vessel sees them, m and m/s
  const k = NM / 3600;
  const x = -p.rangeM * Math.sin(p.bearing * RAD);
  const y = -p.rangeM * Math.cos(p.bearing * RAD);
  const vx = (p.sog * Math.sin(heading * RAD) - p.otherSog * u[0]!) * k;
  const vy = (p.sog * Math.cos(heading * RAD) - p.otherSog * u[1]!) * k;
  // the time she is on the other's track line, and how far along it
  const across = vx * u[1]! - vy * u[0]!;
  if (Math.abs(across) < 1e-9) return false;
  const t = -(x * u[1]! - y * u[0]!) / across;
  return t > 0 && (x + vx * t) * u[0]! + (y + vy * t) * u[1]! > 1;
}

type Outcome = ReturnType<typeof outcome>;

/** The true direction the wind comes from, as near as the record says: it
 * holds the side each vessel has the wind on, and which is to windward, never
 * a direction. The middle of the directions that agree with all of it, and
 * how far to either side they reach. */
export function windFrom(s: Situation): { fromDeg: number; spreadDeg: number } | null {
  const sides = [s.self, s.other].map((v) => {
    const side = v?.kin?.['kin:wind_side'];
    const heading = v?.kin?.['kin:heading_deg'];
    if (v?.fact['fact:propulsion'] !== 'propulsion:sail' || heading === undefined) return null;
    if (side === 'wind_side:port') return wrapDegrees(heading - 90);
    return side === 'wind_side:starboard' ? wrapDegrees(heading + 90) : null;
  });
  if (sides.some((x) => x === null)) return null;
  const middles = sides as number[];
  const scene = pairScene(s);
  if (scene) {
    const toOther = wrapDegrees(scene.ownHeading + scene.relativeBearing);
    if (s.self.geo?.['geo:windward'] === true) middles.push(wrapDegrees(toOther + 180));
    else if (s.other?.geo?.['geo:windward'] === true) middles.push(toOther);
  }
  // each statement leaves half the compass; what is left is one arc
  const open = Array.from({ length: 360 }, (_, d) => d).filter((d) =>
    middles.every((m) => between(d, m) < 90),
  );
  if (open.length === 0) return null;
  const e = open.reduce((n, d) => n + Math.sin(d * RAD), 0);
  const n = open.reduce((t, d) => t + Math.cos(d * RAD), 0);
  return { fromDeg: wrapDegrees(Math.round(Math.atan2(e, n) / RAD)), spreadDeg: open.length / 2 };
}

const passing = (p: Pair) => Math.min(PASSING_DISTANCE_M, p.rangeM / 2);

/** The least alteration that keeps clear and does not cross ahead; failing
 * that, the one that comes nearest to it. */
function clearing(p: Pair, sides: readonly (1 | -1)[], wind: number | undefined): Outcome {
  const all = ALTERATIONS.flatMap((a) => sides.map((side) => outcome(p, side * a)));
  const sailable = all.filter(
    (o) => wind === undefined || between(o.heading, wind) >= CLOSEST_TO_WIND_DEG,
  );
  const open = sailable.length > 0 ? sailable : all;
  const astern = open.filter((o) => !o.ahead);
  const pool = astern.length > 0 ? astern : open;
  const clear = pool.filter((o) => o.cpa.cpaM >= passing(p));
  const byCpa = (a: Outcome, b: Outcome) => b.cpa.cpaM - a.cpa.cpaM;
  if (clear.length === 0) return [...pool].sort(byCpa)[0]!;
  return clear.sort(
    (a, b) => Math.abs(a.alterDeg) - Math.abs(b.alterDeg) || byCpa(a, b),
  )[0]!;
}

/** An alteration that takes her across ahead of the other, if there is one:
 * her present course when that does, else the least, to port first. */
function crossingAhead(p: Pair): Outcome | undefined {
  return [0, ...ALTERATIONS.flatMap((a) => [-a, a])]
    .map((a) => outcome(p, a))
    .find((o) => o.ahead);
}

/** Holding on; where holding on already clears, the turn that closes most. */
function notClearing(p: Pair): Outcome {
  const hold = outcome(p, 0);
  if (hold.cpa.cpaM < passing(p)) return hold;
  return ALTERATIONS.flatMap((a) => [outcome(p, a), outcome(p, -a)]).sort(
    (a, b) => a.cpa.cpaM - b.cpa.cpaM,
  )[0]!;
}

type Act = NonNullable<Situation['self']['act']>;

/** Rule 34's signals for an act of the vessel in the record's own seat, as
 * the engine reads them: 34(a) is a power-driven vessel's alone. 34(b)'s
 * light supplements 34(a)'s whistle, so without the one there is no other. */
function signalsFor(s: Situation, act: Act): string[] {
  const { applied } = evaluateCircumstancesIn(BASE_JURISDICTION, {
    ...s,
    self: { ...s.self, act },
  });
  const signals = applied.filter((id) => ruleOf(citeOf(id)) === '34');
  return signals.some((id) => citeOf(id) === '34(a)')
    ? signals
    : signals.filter((id) => citeOf(id) !== '34(b)');
}

/** Inland 34(a) and 34(c)(i): two power-driven vessels in sight of one
 * another, one short blast for leaving the other to port and two for leaving
 * her to starboard, whichever way she turns to do it. colregs carries the
 * International signals only; the blasts and flashes are the same, so theirs
 * are played. 34(b)'s light supplements 34(a) alone. */
function inlandSignals(
  s: Situation,
  situation: string | undefined,
  act: Act,
): { cite: Intent['cite']; signals: string[] } | null {
  const whistled = (v: Situation | undefined) =>
    v !== undefined && signalsFor(v, act).some((id) => citeOf(id) === '34(a)');
  if (!whistled(s) || !whistled(swapped(s))) return null;
  const signals = signalsFor(s, act);
  if (situation === 'situation:head-on' || situation === 'situation:crossing')
    return { cite: '34(a)(i)', signals };
  if (situation === 'situation:overtaking')
    return { cite: '34(c)(i)', signals: signals.filter((id) => citeOf(id) === '34(a)') };
  return null;
}

const turnAct = (alterDeg: number): Act | null =>
  alterDeg === 0
    ? null
    : { 'act:alter_course': alterDeg > 0 ? 'alter_course:starboard' : 'alter_course:port' };

const STILL_BOUND: Line = { id: 'stillBound', cites: ['8(f)(ii)'] };
/** 33 CFR part 83. Its paragraphs say what these lines do, but for 14(a),
 * 14(d), 15(b) and 34, which the panel states beside them. */
export const INLAND = 'us/inland';

const RULE_8: Line[] = [
  { id: 'apparent', cites: ['8(b)'] },
  { id: 'alone', cites: ['8(c)'] },
  { id: 'distance', cites: ['8(d)'] },
  { id: 'speed', cites: ['8(e)'] },
];

/** Why neither vessel gives way or stands on in restricted visibility. */
export const NO_ROLES: Line = { id: 'noRoles', cites: ['11', '19(a)'] };

/** Whether own ship is overtaking the other, which 19(d)(i) excepts. Rule 13
 * says what overtaking is, for vessels in sight, so the engine is asked about
 * the same pair in sight. */
function isOvertaking(jurisdiction: string, s: Situation): boolean {
  const { roles } = evaluateCircumstancesIn(jurisdiction, withRestricted(s, false));
  return roles.self.some((r) => citeOf(r.by) === '13(a)');
}

/** Rule 19 for own ship. Every duty in it falls on both vessels alike, so
 * there is no give-way vessel whose manoeuvre is drawn instead. */
function restrictedGuidance(
  jurisdiction: string,
  s: Situation,
  { evaluation }: Encounter,
): Guidance | NoGuidance {
  const p = pairOf(s);
  if (!p) return { none: 'geometry' };
  const rel = wrapDegrees(p.bearing - p.heading);
  const forward = rel < 90 || rel > 270;
  const overtaking = forward && isOvertaking(jurisdiction, s);
  // the sides 19(d) leaves open: not to port for a vessel forward of the beam,
  // nor toward one abeam or abaft it; right astern, either side is toward her
  const sides: readonly (1 | -1)[] = forward
    ? overtaking
      ? [1, -1]
      : [1]
    : rel === 180
      ? []
      : [rel < 180 ? -1 : 1];
  const barred = forward
    ? overtaking
      ? null
      : -1
    : rel === 180
      ? null
      : rel < 180
        ? 1
        : -1;
  const course = (o: Outcome): Omit<Manoeuvre, 'id' | 'cites' | 'cpa'> => ({
    seat: 'self',
    modality: 'shall',
    signals: [],
    alterDeg: o.alterDeg,
    heading: o.heading,
    ahead: o.ahead,
  });
  const sail = s.self.fact['fact:propulsion'] === 'propulsion:sail';
  const open =
    sides.length > 0 ? clearing(p, sides, sail ? windFrom(s)?.fromDeg : undefined) : outcome(p, 0);
  const impeding = evaluation.roles.self.find((r) => r.role === 'role:shall-not-impede');
  const impeded = evaluation.roles.other.find((r) => r.role === 'role:shall-not-impede');
  return {
    seat: 'self',
    duty: 'visibility:restricted',
    steps: [
      {
        cite: '19(d)',
        lawful: { ...course(open), id: 'radarAlone', cites: ['19(d)'], cpa: open.cpa },
        // barred whatever distance it passes at
        prohibited:
          barred === null
            ? null
            : {
                ...course(outcome(p, barred * LEAST_ALTERATION_DEG)),
                ...(forward
                  ? { id: 'portForward', cites: ['19(d)(i)'] }
                  : { id: 'towardAbaft', cites: ['19(d)(ii)'] }),
              },
        notes: [
          ...(overtaking ? [{ id: 'overtakenExcepted', cites: ['19(d)(i)', '13(b)'] }] : []),
          ...(rel === 180 ? [{ id: 'rightAstern', cites: ['19(d)(ii)'] }] : []),
          ...(forward ? [{ id: 'leastSpeed', cites: ['19(e)'] }] : []),
          { id: 'safeSpeed', cites: ['19(b)'] },
          ...(s.self.fact['fact:propulsion'] === 'propulsion:power'
            ? [{ id: 'engines', cites: ['19(b)'] }]
            : []),
          { id: 'dueRegard', cites: ['19(c)'] },
          ...(impeding
            ? [
                { id: 'seaRoom', cites: ['8(f)(i)', citeOf(impeding.by)] },
                STILL_BOUND,
              ]
            : impeded
              ? [{ id: 'notStandOn', cites: ['8(f)(iii)'] }]
              : []),
          ...RULE_8,
        ],
      },
    ],
    // Rule 34's signals are for vessels in sight of one another
    astern: [],
    doubt: [],
  };
}

/** The guidance for one encounter, or why there is none. `trueWind` is given
 * where the record's own wind side is older than its headings. */
export function guidanceFor(
  jurisdiction: string,
  situation: Situation,
  encounter: Encounter,
  trueWind = windFrom(situation),
): Guidance | NoGuidance {
  if (jurisdiction !== BASE_JURISDICTION && jurisdiction !== INLAND)
    return { none: 'jurisdiction' };
  if (sightingOf(situation) === 'restricted')
    return restrictedGuidance(jurisdiction, situation, encounter);
  const { evaluation } = encounter;
  const headOn = evaluation.situation === 'situation:head-on';
  const own = strongestRole(evaluation.roles.self);
  const hers = strongestRole(evaluation.roles.other);
  // her manoeuvre is read as own ship's is, from a record with the seats
  // exchanged
  const seat: Seat = own || headOn || !hers ? 'self' : 'other';
  const held = own ?? (headOn ? undefined : hers);
  if (!held && !headOn) return { none: 'duty' };
  const s = seat === 'self' ? situation : swapped(situation)!;
  const p = pairOf(s);
  if (!p) return { none: 'geometry' };

  const make = (
    o: Outcome,
    line: { id: string; cites: string[]; modality?: Modality },
  ): Manoeuvre => ({
    seat,
    modality: 'shall',
    signals: [],
    ...line,
    alterDeg: o.alterDeg,
    heading: o.heading,
    cpa: o.cpa,
    ahead: o.ahead,
  });
  const lawful = (o: Outcome, line: Parameters<typeof make>[1]): Manoeuvre => {
    const act = turnAct(o.alterDeg);
    if (!act) return make(o, line);
    if (jurisdiction !== INLAND) return { ...make(o, line), signals: signalsFor(s, act) };
    const side = leaves(p, o);
    const given = inlandSignals(s, evaluation.situation, turnAct(side === 'port' ? 1 : -1)!);
    if (!given) return make(o, line);
    return {
      ...make(o, line),
      signals: given.signals,
      intent: { cite: given.cite, leaves: side },
    };
  };
  const asternSignals = (): string[] => {
    const act: Act = { 'act:astern_propulsion': true };
    if (jurisdiction !== INLAND) return signalsFor(s, act);
    const given = inlandSignals(s, evaluation.situation, act);
    // three blasts are 34(a)'s; 34(c)(i) has none for overtaking
    return given?.cite === '34(a)(i)' ? given.signals : [];
  };
  const guidance = (duty: Guidance['duty'], steps: Step[]): Guidance => ({
    seat,
    duty,
    steps,
    astern: asternSignals(),
    doubt: signalsFor(s, { 'act:doubt': true }),
  });

  if (!held) {
    const both = ALTERATIONS.map((a) => outcome(p, a, a));
    const turn = both.find((o) => o.cpa.cpaM >= passing(p)) ?? both[both.length - 1]!;
    const other: Course = {
      seat: 'other',
      alterDeg: turn.alterDeg,
      heading: wrapDegrees(p.otherHeading + turn.alterDeg),
    };
    const cites = ['14(a)'];
    return guidance('situation:head-on', [
      {
        cite: '14(a)',
        lawful: { ...lawful(turn, { id: 'headOn', cites }), with: other },
        prohibited: {
          ...make(outcome(p, -turn.alterDeg, turn.alterDeg), { id: 'headOnPort', cites }),
          with: other,
        },
        notes: [{ id: 'headOnDoubt', cites: ['14(c)'] }, ...RULE_8],
      },
    ]);
  }

  const by = citeOf(held.by);
  const sail = s.self.fact['fact:propulsion'] === 'propulsion:sail';
  const wind = sail ? trueWind?.fromDeg : undefined;
  // two power-driven vessels meeting head-on turn to starboard, whatever
  // else one of them owes the other
  const sides: readonly (1 | -1)[] = headOn ? [1] : [1, -1];
  const meeting = headOn ? ['14(a)'] : [];
  // where a turn is barred whatever distance it passes at, or at a range the
  // drawing does not show, the distance drawn says nothing
  const undistanced = (m: Manoeuvre): Manoeuvre => ({ ...m, cpa: undefined });
  const impeding = evaluation.roles[seat].find((r) => r.role === 'role:shall-not-impede');
  const seaRoom = (cite: string): Step => ({
    cite: '8(f)(i)',
    lawful: lawful(clearing(p, sides, wind), {
      id: 'seaRoom',
      cites: ['8(f)(i)', cite, ...meeting],
    }),
    prohibited: make(crossingAhead(p) ?? notClearing(p), { id: 'impede', cites: [cite] }),
    notes: [STILL_BOUND, { id: 'notStandOn', cites: ['8(f)(iii)'] }, ...RULE_8],
  });

  if (held.role === 'role:give-way') {
    const overtaking = evaluation.situation === 'situation:overtaking';
    const ahead = by === '15(a)' ? crossingAhead(p) : undefined;
    return guidance(held.role, [
      {
        cite: '16',
        lawful: lawful(clearing(p, sides, wind), {
          id: 'giveWay',
          cites: ['16', by, ...meeting],
        }),
        prohibited: ahead
          ? make(ahead, { id: 'ahead', cites: [by] })
          : make(notClearing(p), { id: 'notClear', cites: ['16', by] }),
        notes: [
          ...(overtaking ? [{ id: 'pastAndClear', cites: ['13(d)'] }] : []),
          ...RULE_8,
        ],
      },
    ]);
  }

  if (held.role === 'role:stand-on') {
    // 17(c) is for two power-driven vessels crossing, the other to port
    const barsPort =
      evaluation.situation === 'situation:crossing' && wrapDegrees(p.bearing - p.heading) > 180;
    const act = clearing(p, barsPort ? [1] : sides, wind);
    const relief: Line = { id: 'notRelieved', cites: ['17(d)'] };
    const doubt: Line = { id: 'doubt', cites: ['34(d)'] };
    return guidance(held.role, [
      // a vessel can be both: 8(f)(ii) keeps the duty not to impede alive
      ...(impeding ? [seaRoom(citeOf(impeding.by))] : []),
      {
        cite: '17(a)(i)',
        lawful: lawful(outcome(p, 0), { id: 'hold', cites: ['17(a)(i)', by] }),
        prohibited: impeding
          ? null
          : undistanced(
              make(outcome(p, -LEAST_ALTERATION_DEG), {
                id: 'alterEarly',
                cites: ['17(a)(i)'],
              }),
            ),
        notes: [...(impeding ? [STILL_BOUND] : []), doubt, relief],
      },
      {
        cite: '17(a)(ii)',
        lawful: lawful(act, { id: 'ownAction', cites: ['17(a)(ii)'], modality: 'may' }),
        prohibited: barsPort
          ? undistanced(
              make(outcome(p, -LEAST_ALTERATION_DEG), {
                id: 'toPort',
                cites: ['17(c)'],
              }),
            )
          : null,
        notes: [
          ...(barsPort ? [] : [{ id: 'noSide', cites: ['17(c)'] }]),
          doubt,
          relief,
          ...RULE_8,
        ],
      },
      {
        cite: '17(b)',
        lawful: undistanced(lawful(act, { id: 'bestAid', cites: ['17(b)'] })),
        prohibited: undistanced(make(outcome(p, 0), { id: 'holdTooLong', cites: ['17(b)'] })),
        notes: [{ id: 'anyAction', cites: ['17(b)'] }, relief],
      },
    ]);
  }

  if (impeding) return guidance(held.role, [seaRoom(by)]);

  // a seaplane or a WIG craft keeping well clear
  return guidance(held.role, [
    {
      cite: by,
      lawful: lawful(clearing(p, sides, wind), { id: 'keepClear', cites: [by, ...meeting] }),
      prohibited: make(notClearing(p), { id: 'notKeepingClear', cites: [by] }),
      notes: RULE_8,
    },
  ]);
}

/** The stage to open on: the paragraph the engine finds her under now, else
 * the first. */
export function currentStep(g: Guidance, encounter: Encounter): string {
  const phase = encounter.phases[g.seat];
  return g.steps.find((x) => x.cite === phase)?.cite ?? g.steps[0]!.cite;
}
