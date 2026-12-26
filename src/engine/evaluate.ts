// The one seam between searoom and colregs-engine; every evaluation in the
// app goes through here. For signals the engine resolves a jurisdiction
// itself (colregs ADR 0018, colregs-engine #123): it takes the unresolved
// rule set through `EvaluateOptions.data` and the jurisdiction through
// `EvaluateOptions.jurisdiction`. Its circumstances and compliance verbs
// read `data` whole and never the jurisdiction, so those two are handed the
// entries already resolved, the same list the elimination probes.

import {
  evaluateCircumstances as engineEvaluateCircumstances,
  evaluateCompliance as engineEvaluateCompliance,
  evaluateSignals as engineEvaluateSignals,
} from 'colregs-engine';
import type {
  CircumstancesEvaluation,
  ComplianceEvaluation,
  CompliancePhaseChange,
  Situation,
  Trace,
} from 'colregs-engine';
import { applicability, colregsVersion } from '../data/colregs';
import { resolveEntries } from '../data/jurisdictions';
import type { ApplicabilityData, DisplayEvaluation, FactRecord } from './types';

// colregs-engine exports `ApplicabilityData` from its generated schema but
// types `EvaluateOptions.data` against its own internal narrowing of the
// same shape, and the two aren't mutually assignable. One cast, here,
// rather than at every call site.
type EngineData = Parameters<typeof engineEvaluateSignals>[1] extends {
  data?: infer D;
}
  ? D
  : never;

function options(jurisdiction: string, data: ApplicabilityData = applicability) {
  return {
    data: data as unknown as EngineData,
    jurisdiction,
    // the engine throws unless the data we patched is the release it would
    // have read itself, so a stale colregs copy can't be evaluated silently
    dataVersion: colregsVersion,
  };
}

const resolvedCache = new Map<string, ApplicabilityData>();

/** The rule set with only the entries in force under one jurisdiction: its
 * own laid over the base's, its tombstones applied. */
function resolvedData(jurisdiction: string): ApplicabilityData {
  let data = resolvedCache.get(jurisdiction);
  if (!data) {
    data = {
      ...applicability,
      entries: resolveEntries(jurisdiction),
      suppressions: [],
    } as ApplicabilityData;
    resolvedCache.set(jurisdiction, data);
  }
  return data;
}

/** Every lawful display for `facts` under one jurisdiction. */
export function evaluateSignalsIn(
  jurisdiction: string,
  facts: FactRecord,
): DisplayEvaluation {
  return engineEvaluateSignals(facts, options(jurisdiction));
}

/** The encounter a two-vessel situation is, under one jurisdiction: the
 * scope, classification and precedence entries it selects, with roles. */
export function evaluateCircumstancesIn(
  jurisdiction: string,
  situation: Situation,
): CircumstancesEvaluation {
  return engineEvaluateCircumstances(
    situation,
    options(jurisdiction, resolvedData(jurisdiction)),
  );
}

/** The ids of `data`'s entries whose predicates hold for `situation`, read
 * by the engine's own matcher: the elimination asks it about one clause of
 * an entry at a time (see encounter.ts), so the app never keeps a second
 * reading of colregs' predicate grammar. */
export function circumstancesAppliedIn(
  jurisdiction: string,
  situation: Situation,
  data: ApplicabilityData,
): string[] {
  return engineEvaluateCircumstances(situation, options(jurisdiction, data)).applied;
}

/** What each vessel did over a recording: the engine's compliance verb, whose
 * phases are computed and whose verdicts are still `pending`. Throws on a
 * trace the engine refuses. */
export function evaluateComplianceIn(jurisdiction: string, trace: Trace): ComplianceEvaluation {
  return engineEvaluateCompliance(trace, options(jurisdiction, resolvedData(jurisdiction)));
}

/** The Rule 13(d)/17 phase each vessel is in at this instant: the engine's
 * compliance verb over a window of one sample, which names the paragraph a
 * role puts its holder under (16, 17(a)(i), 17(a)(ii) once a stand-on vessel
 * is turning, 13(d) on the overtaking latch). */
export function phasesIn(
  jurisdiction: string,
  situation: Situation,
): CompliancePhaseChange[] {
  return evaluateComplianceIn(jurisdiction, { samples: [{ t_s: 0, situation }] }).phases;
}
