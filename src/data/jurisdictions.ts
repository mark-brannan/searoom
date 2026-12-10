// A jurisdiction is a merge patch over `intl` — colregs ADR 0018 for the
// entries, ADR 0020 for the paragraph skeleton. colregs-engine resolves the
// entry patch itself (`EvaluateOptions.jurisdiction`, colregs-engine #123);
// searoom resolves it here too, for the views that read entries without
// evaluating — the Rules reference and the quiz's entry lists — and for the
// paragraph skeleton, which the engine does not read.

import { applicability, editions, rules } from './colregs';
import type { SkeletonTree } from './colregs';
import { mergePatch } from './mergePatch';
import type { Entry, Paragraph } from '../engine/types';

/** The base every delta patches. */
export const BASE_JURISDICTION = 'intl';

export interface JurisdictionMeta {
  id: string;
  /** label key in the message catalog */
  labelKey: string;
  /** the instrument this jurisdiction is, from colregs' edition registry */
  instrument: string;
  /** the edition the skeleton consolidates, e.g. `us/inland@2014` */
  skeleton: string;
  /** the amendment the edition consolidates, per REQ-LANG-10 */
  amendedThrough: string;
}

/** One skeleton path a jurisdiction's source does not spell (ADR 0020). */
export interface PathSuppression {
  path: string;
  why: string;
}

/** One inherited entry a jurisdiction tombstones (ADR 0018). */
export interface EntrySuppression {
  jurisdiction: string;
  suppresses: string;
  cite: string;
  why: string;
}

const skeletons = rules.skeletons;
const baseParagraphs = skeletons[BASE_JURISDICTION].paragraphs;

/** True when a tree's `inherits` chain ends at the base. */
function descendsFromBase(id: string): boolean {
  const seen = new Set<string>();
  for (let t = skeletons[id]; t?.inherits; t = skeletons[t.inherits]) {
    if (t.inherits === BASE_JURISDICTION) return true;
    if (seen.has(t.inherits)) return false;
    seen.add(t.inherits);
  }
  return false;
}

/**
 * The skeleton deltas over the base, keyed by jurisdiction. Another root in
 * the forest (CEVNI, with its own article grammar) is not a delta and is not
 * offered here: every view reads paths in the base's grammar.
 */
const deltas: Record<string, SkeletonTree> = Object.fromEntries(
  Object.entries(skeletons).filter(([id]) => descendsFromBase(id)),
);
const entrySuppressions = (applicability.suppressions ??
  []) as EntrySuppression[];

/**
 * Every jurisdiction the data actually carries: the base, plus one per
 * skeleton delta. A jurisdiction with entries but no skeleton delta still
 * counts — the delta tables are independent (ADR 0018 landed before 0020).
 */
export const JURISDICTIONS: JurisdictionMeta[] = (() => {
  const ids = new Set<string>([BASE_JURISDICTION]);
  for (const id of Object.keys(deltas)) ids.add(id);
  for (const e of applicability.entries) ids.add(e.jurisdiction);
  for (const s of entrySuppressions) ids.add(s.jurisdiction);
  return [...ids].sort(byBaseFirst).map((id) => {
    const reg = editions.jurisdictions[id];
    const skeleton = reg?.skeleton ?? '';
    return {
      id,
      labelKey: `jurisdiction.${id}`,
      instrument: reg?.instrument ?? id,
      skeleton,
      amendedThrough: reg?.editions?.[skeleton]?.amended_through ?? '',
    };
  });
})();

function byBaseFirst(a: string, b: string): number {
  if (a === BASE_JURISDICTION) return -1;
  if (b === BASE_JURISDICTION) return 1;
  return a.localeCompare(b);
}

export const JURISDICTION_IDS: string[] = JURISDICTIONS.map((j) => j.id);

export function isJurisdiction(id: string): boolean {
  return JURISDICTION_IDS.includes(id);
}

export function jurisdictionMeta(id: string): JurisdictionMeta | undefined {
  return JURISDICTIONS.find((j) => j.id === id);
}

// ---------------------------------------------------------------- entries

/** The tombstones a jurisdiction lays over inherited entries. */
export function entrySuppressionsFor(id: string): EntrySuppression[] {
  return entrySuppressions.filter((s) => s.jurisdiction === id);
}

/**
 * The merge-patch document of ADR 0018 point 1, keyed by entry id: a
 * jurisdiction's own entries as present keys, its tombstones as `null`.
 */
function entryPatch(id: string): Record<string, Entry | null> {
  const patch: Record<string, Entry | null> = {};
  for (const s of entrySuppressionsFor(id)) patch[s.suppresses] = null;
  for (const e of applicability.entries) {
    if (e.jurisdiction === id) patch[e.id] = e;
  }
  return patch;
}


/** The resolved entry list, in the base's document order. */
export function resolveEntries(id: string): Entry[] {
  const base: Record<string, Entry> = {};
  const order: string[] = [];
  for (const e of applicability.entries) {
    if (e.jurisdiction !== BASE_JURISDICTION) continue;
    base[e.id] = e;
    order.push(e.id);
  }
  if (id === BASE_JURISDICTION) return order.map((k) => base[k]);
  const patch = entryPatch(id);
  const merged = mergePatch(
    base as never,
    patch as never,
  ) as unknown as Record<string, Entry>;
  // base order first, then this jurisdiction's own additions in data order
  const own = Object.keys(patch).filter((k) => patch[k] !== null && !base[k]);
  return [...order.filter((k) => k in merged), ...own].map((k) => merged[k]);
}

// --------------------------------------------------------------- skeleton

/** The paths a jurisdiction's source does not spell at all (ADR 0020). */
export function pathSuppressionsFor(id: string): PathSuppression[] {
  return deltas[id]?.suppressions ?? [];
}

/**
 * The paths a jurisdiction restates — its text differs from the base, or it
 * has no base counterpart (ADR 0020 point 3). What the Rules reference marks
 * as "reads differently here".
 */
export function restatedPathsFor(id: string): string[] {
  return Object.keys(deltas[id]?.paragraphs ?? {});
}

/** True when the path exists only under this jurisdiction. */
export function isJurisdictionOnly(id: string, path: string): boolean {
  return (
    path in (deltas[id]?.paragraphs ?? {}) && !(path in baseParagraphs)
  );
}

const skeletonCache = new Map<string, Record<string, Paragraph>>();

/**
 * A jurisdiction's resolved skeleton: its own rows, suppressed paths gone,
 * an unmentioned path inherited whole, a restated path merged field by field
 * so it keeps the base figure it says nothing about (ADR 0020 point 2).
 */
export function resolveSkeleton(id: string): Record<string, Paragraph> {
  const hit = skeletonCache.get(id);
  if (hit) return hit;
  let resolved: Record<string, Paragraph>;
  const delta = deltas[id];
  if (!delta?.inherits) {
    resolved = baseParagraphs;
  } else {
    const patch: Record<string, Paragraph | null> = { ...delta.paragraphs };
    for (const s of delta.suppressions ?? []) patch[s.path] = null;
    resolved = mergePatch(
      resolveSkeleton(delta.inherits) as never,
      patch as never,
    ) as unknown as Record<string, Paragraph>;
  }
  skeletonCache.set(id, resolved);
  return resolved;
}
