// Encounter recordings (searoom#96 items 3-4). A recording is colregs' Trace
// (ADR 0012 §2, schema/trace.schema.json): the situation record at each
// sampled second, the same input the engine's compliance verb reads, so a
// trace written for the engine replays here as it stands. A replay shows the
// sample last reached, word for word: nothing between two samples is made up,
// and nothing in one is derived afresh, so its verdict is the recording's.

import type { Trace, TraceSample } from 'colregs-engine';
import { SEATS, unlessRefusal } from './encounter';
import type { Encounter, Seat } from './encounter';
import { evaluateComplianceIn, phasesIn } from './evaluate';
import { TURN_RATE_DEG_MIN, canPlay, situationAt } from './kinematics';
import type { HelmOrder } from './kinematics';
import type { Situation } from './situation';

export type { Trace };

export type Phases = Encounter['phases'];

/** Why a file is not replayed: it is not JSON, the engine refuses it (its
 * own words in `detail`), or it holds one vessel and no encounter. */
export type TraceProblem = { kind: 'json' | 'refused' | 'alone'; detail?: string };

/** A recording read from a file's text, unedited, or why it cannot replay. */
export function readTrace(
  jurisdiction: string,
  text: string,
): { trace: Trace } | { problem: TraceProblem } {
  let trace: Trace;
  try {
    trace = JSON.parse(text) as Trace;
  } catch {
    return { problem: { kind: 'json' } };
  }
  try {
    evaluateComplianceIn(jurisdiction, trace);
  } catch (e) {
    unlessRefusal(e);
    return { problem: { kind: 'refused', detail: e instanceof Error ? e.message : String(e) } };
  }
  // the engine holds every sample to the same two vessels, so one tells
  if (!trace.samples[0]!.situation.other) return { problem: { kind: 'alone' } };
  return { trace };
}

/** A sample's time into the recording, s: `t_s` is on the recorder's clock,
 * and only differences are read. */
const into = (trace: Trace, s: TraceSample) => s.t_s - trace.samples[0]!.t_s;

/** How long a recording runs, s. */
export const traceLength = (trace: Trace) =>
  into(trace, trace.samples[trace.samples.length - 1]!);

/** The record `t` seconds into a recording: the sample last reached. */
export function sampleAt(trace: Trace, t: number): Situation {
  let at = trace.samples[0]!;
  for (const s of trace.samples) {
    if (into(trace, s) > t) break;
    at = s;
  }
  return at.situation;
}

/** A stretch of a recording one vessel spends under one paragraph, in seconds
 * into it. `to` is where it ends; a span still open when the recording ends has
 * none. */
export interface PhaseSpan {
  seat: Seat;
  phase: string;
  from: number;
  to?: number;
}

/**
 * Each vessel's Rule 13(d)/17 phases over a recording, as the engine's
 * compliance verb reads them from the whole of it. The verb lists the changes
 * and not the ends, so a sample where a vessel has no phase of her own ends
 * the one before it. Null for a recording the engine refuses.
 */
export function phaseHistory(jurisdiction: string, trace: Trace): PhaseSpan[] | null {
  try {
    const changes = new Map(
      evaluateComplianceIn(jurisdiction, trace).phases.map((p) => [
        `${p.subject}@${p.at_s}`,
        p.phase,
      ]),
    );
    const spans: PhaseSpan[] = [];
    const open: Partial<Record<Seat, PhaseSpan>> = {};
    for (const s of trace.samples) {
      const t = into(trace, s);
      const held = new Set(phasesIn(jurisdiction, s.situation).map((p) => p.subject));
      for (const seat of SEATS) {
        const phase = changes.get(`${seat}@${s.t_s}`);
        const current = open[seat];
        if (current && (phase || !held.has(seat))) {
          current.to = t;
          delete open[seat];
        }
        if (phase) spans.push((open[seat] = { seat, phase, from: t }));
      }
    }
    return spans;
  } catch (e) {
    unlessRefusal(e);
    return null;
  }
}

/** The phase each vessel is in `t` seconds into a recording. */
export function phasesAt(history: readonly PhaseSpan[], t: number): Phases {
  const out: Phases = {};
  for (const s of history)
    if (s.from <= t && (s.to === undefined || t < s.to)) out[s.seat] = s.phase;
  return out;
}

/** The seconds between two samples of a recorded run where nothing changes. */
export const SAMPLE_S = 10;

/**
 * A run recorded: a sample every `SAMPLE_S`, one at each helm order and where
 * its turn ends, and, where a vessel's phase changes between two of those, the
 * two whole seconds it changes across. Null for a run that cannot play or a
 * record the engine refuses.
 */
export function recordRun(
  jurisdiction: string,
  start: Situation,
  orders: readonly HelmOrder[],
  lengthS: number,
): Trace | null {
  if (!canPlay(start)) return null;
  const samples = new Map<number, Situation>();
  const phases = new Map<number, string>();
  const take = (t: number): string => {
    const known = phases.get(t);
    if (known !== undefined) return known;
    const situation = situationAt(start, orders, t);
    const key = phasesIn(jurisdiction, situation)
      .map((p) => `${p.subject}:${p.phase}`)
      .join(' ');
    samples.set(t, situation);
    phases.set(t, key);
    return key;
  };
  try {
    const times = new Set<number>([0, lengthS]);
    for (let t = SAMPLE_S; t < lengthS; t += SAMPLE_S) times.add(t);
    for (const o of orders) {
      times.add(o.atS);
      if (o.headingDeg === undefined) continue;
      const heading = situationAt(start, orders, o.atS).self.kin!['kin:heading_deg']!;
      const left = Math.abs(((((o.headingDeg - heading) % 360) + 540) % 360) - 180);
      times.add(Math.ceil(o.atS + (left / TURN_RATE_DEG_MIN) * 60));
    }
    const planned = [...times].filter((t) => t >= 0 && t <= lengthS).sort((a, b) => a - b);
    planned.forEach((t, i) => {
      const key = take(t);
      if (i === 0) return;
      let lo = planned[i - 1]!;
      let hi = t;
      if (take(lo) === key) return;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (mid <= lo) break;
        if (take(mid) === key) hi = mid;
        else lo = mid;
      }
      // the engine reads a heading unlike the last sample's as a turn, so the
      // second after one ends is what shows it over
      if (hi + 1 < lengthS) take(hi + 1);
    });
  } catch (e) {
    unlessRefusal(e);
    return null;
  }
  return {
    samples: [...samples]
      .sort(([a], [b]) => a - b)
      .map(([t_s, situation]) => ({ t_s, situation })),
  };
}
