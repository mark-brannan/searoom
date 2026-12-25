// The verdict on one encounter and the reasons for it (searoom#128). The
// engine says which encounter this is, who holds which role and by which
// entry, what was set aside and which phase each vessel is in; this module
// adds the elimination: for each of the Rules that decide roles (12, 13,
// 14, 15 and 18), either the entries that hold or the nearest miss and the
// clauses of its predicate the situation fails. Each clause is put to the
// engine's own matcher as an entry of its own, so the app never keeps a
// second reading of colregs' predicate grammar.

import type {
  CircumstancesEvaluation,
  EffectRole,
  Situation,
  VesselRole,
} from 'colregs-engine';
import { applicability, facts } from '../data/colregs';
import { ruleOf } from '../data/cites';
import { BASE_JURISDICTION, resolveEntries } from '../data/jurisdictions';
import {
  circumstancesAppliedIn,
  evaluateCircumstancesIn,
  evaluateSignalsIn,
  phasesIn,
} from './evaluate';
import type { ApplicabilityData, Entry, FactRecord } from './types';

export type Seat = 'self' | 'other';
export const SEATS: Seat[] = ['self', 'other'];

/** The Rules of Part B Section II that classify an encounter or decide
 * its roles: sail (12), overtaking (13), head-on (14), crossing (15) and the
 * responsibilities between vessels (18). */
export const ENCOUNTER_RULES = ['12', '13', '14', '15', '18'] as const;

export interface Encounter {
  evaluation: CircumstancesEvaluation;
  /** the paragraph each vessel is under now, as the engine's compliance
   * verb names it: 16, 17(a)(i), 17(a)(ii), 13(d), 8(f)(i), 18(f)(i) */
  phases: Partial<Record<Seat, string>>;
}

/** colregs-engine refuses a record with a plain Error and exports no type
 * for a refusal; anything else caught (a TypeError, a RangeError) is a
 * fault, logged so it never passes silently as a refusal. */
export function unlessRefusal(e: unknown): void {
  if (!(e instanceof Error && e.constructor === Error)) console.error(e);
}

/** The encounter a situation is; null for a record the engine refuses, as
 * a half-built one from the controls can be. */
export function encounterIn(jurisdiction: string, s: Situation): Encounter | null {
  let evaluation: CircumstancesEvaluation;
  try {
    evaluation = evaluateCircumstancesIn(jurisdiction, s);
  } catch (e) {
    unlessRefusal(e);
    return null;
  }
  const phases: Partial<Record<Seat, string>> = {};
  try {
    for (const p of phasesIn(jurisdiction, s)) phases[p.subject] = p.phase;
  } catch (e) {
    // a record the compliance verb refuses still has its verdict
    unlessRefusal(e);
  }
  return { evaluation, phases };
}

/** The strongest duty first, as the engine ranks a vessel holding several
 * roles at once: give-way outranks a mere shall-not-impede. */
const ROLE_RANK: EffectRole[] = [
  'role:give-way',
  'role:keep-clear',
  'role:stand-on',
  'role:shall-not-impede',
];

export function strongestRole(roles: VesselRole[]): VesselRole | undefined {
  for (const r of ROLE_RANK) {
    const held = roles.find((x) => x.role === r);
    if (held) return held;
  }
  return undefined;
}

/** The paragraphs a role puts its holder under, as colregs words each role
 * (applicability.json `effects.roles`): Rule 16 governs the give-way
 * vessel's action, Rule 17 the stand-on vessel's, 8(f) the duty not to
 * impede, and 18(f)(i) keeping well clear. */
export const ROLE_GOVERNS: Partial<Record<EffectRole, string>> = {
  'role:give-way': '16',
  'role:stand-on': '17',
  'role:shall-not-impede': '8(f)',
  'role:keep-clear': '18(f)(i)',
};

/** An encounter type that confers no role but still names a duty: head-on
 * puts both under 14(a), each altering to starboard. */
export const SITUATION_DUTY: Record<string, string> = {
  'situation:head-on': '14(a)',
};

const entryIndex = new Map(applicability.entries.map((e) => [e.id, e]));
export const citeOf = (id: string) => entryIndex.get(id)?.cite ?? id;

/** The entry that decides the encounter: the one behind own ship's
 * strongest role, else the other's, else the classification that named the
 * encounter type. */
export function decidingEntry(evaluation: CircumstancesEvaluation): string | undefined {
  const role = strongestRole(evaluation.roles.self) ?? strongestRole(evaluation.roles.other);
  if (role) return role.by;
  if (!evaluation.situation) return undefined;
  return evaluation.applied.find(
    (id) =>
      evaluation.categories[id] === 'category:classification' &&
      (entryIndex.get(id) as { effect?: { situation?: string } } | undefined)?.effect
        ?.situation === evaluation.situation,
  );
}

/** What Rule 35 has one vessel sound in or near restricted visibility. */
export interface FogSignals {
  /** the entries of the signals she shall give */
  entries: string[];
  /** 35(i) or 35(j), where it lets her make another sound signal instead */
  exempt?: string;
}

export function fogSignalsIn(jurisdiction: string, facts: FactRecord): FogSignals {
  try {
    const { applied, displays } = evaluateSignalsIn(jurisdiction, {
      ...facts,
      'fact:visibility': 'visibility:restricted',
    });
    return {
      entries: (displays[0]?.entries ?? []).filter((id) => ruleOf(citeOf(id)) === '35'),
      exempt: applied.map(citeOf).find((cite) => cite === '35(i)' || cite === '35(j)'),
    };
  } catch (e) {
    unlessRefusal(e);
    return { entries: [] };
  }
}

// --- the elimination -------------------------------------------------------

type When = Record<string, unknown>;

/** One clause of a predicate: one key and the condition on it, or the
 * predicate's `any_of`, a list of alternatives. */
export type Clause =
  | { key: string; condition: unknown }
  | { anyOf: When[] };

/** A predicate's top-level clauses, in its own order. */
export function clausesOf(when: When): Clause[] {
  return Object.entries(when).map(([key, condition]) =>
    key === 'any_of' ? { anyOf: condition as When[] } : { key, condition },
  );
}

const clauseWhen = (c: Clause): When =>
  'anyOf' in c ? { any_of: c.anyOf } : { [c.key]: c.condition };

/** An entry that does not hold, and why: the clauses it fails, read from
 * the seat that fails fewest. `other` means the entry read with the two
 * vessels' seats exchanged, as the engine reads every precedence entry. */
export interface Miss {
  id: string;
  seat: Seat;
  failing: Clause[];
}

export interface RuleCheck {
  rule: string;
  /** entries of this Rule that hold, from either seat */
  holds: string[];
  /** when none holds, the entries that come nearest, all tied */
  nearest: Miss[];
}

const READS = new Set(['category:classification', 'category:precedence']);

/** The in-force classification and precedence entries of the encounter
 * Rules, per jurisdiction, and their clauses posed as entries. */
const probeCache = new Map<
  string,
  { entries: Entry[]; data: ApplicabilityData }
>();
function probesFor(jurisdiction: string) {
  const hit = probeCache.get(jurisdiction);
  if (hit) return hit;
  const entries = resolveEntries(jurisdiction).filter(
    (e) =>
      READS.has(e.category ?? '') &&
      (ENCOUNTER_RULES as readonly string[]).includes(ruleOf(e.cite)),
  );
  const probes = entries.flatMap((e) =>
    clausesOf((e.when ?? {}) as When).map(
      (c, i) =>
        ({
          id: `${e.id}#${i}`,
          jurisdiction: e.jurisdiction,
          cite: e.cite,
          category: 'category:classification',
          modality: 'modality:shall',
          when: clauseWhen(c),
        }) as unknown as Entry,
    ),
  );
  // a fact the engine derives (fact:rule18_class) is in no record; one
  // probe per value it can take, per vessel, reads which one she has
  for (const [key, values] of derivedFacts())
    for (const subject of SEATS)
      for (const v of values)
        probes.push({
          id: `${DERIVED}${subject}:${key}=${v}`,
          jurisdiction: BASE_JURISDICTION,
          cite: '3',
          category: 'category:classification',
          modality: 'modality:shall',
          when: { [`${subject}:${key}`]: v },
        } as unknown as Entry);
  // the probes alone: nothing to suppress, nothing to override
  const data = { ...applicability, entries: probes, suppressions: [] } as ApplicabilityData;
  const out = { entries, data };
  probeCache.set(jurisdiction, out);
  return out;
}

const DERIVED = 'derived:';

/** facts.json's derived facts and the values each can take. */
function derivedFacts(): [string, string[]][] {
  const derived = (facts as { derived?: Record<string, { values?: string[] }> }).derived ?? {};
  return Object.entries(derived).flatMap(([k, d]) =>
    Array.isArray(d?.values) ? [[k, d.values] as [string, string[]]] : [],
  );
}

export const swapped = (s: Situation): Situation | undefined =>
  s.other ? { ...s, self: s.other, other: s.self } : undefined;

export interface Elimination {
  checks: RuleCheck[];
  /** the facts the engine derives for each vessel, by flat key:
   * `self:fact:rule18_class` */
  derived: Record<string, string>;
}

/** For each encounter Rule, what holds, or what comes nearest and why not. */
export function eliminate(
  jurisdiction: string,
  s: Situation,
  evaluation: CircumstancesEvaluation,
): Elimination {
  const { entries, data } = probesFor(jurisdiction);
  const held = new Set<string>([
    ...evaluation.applied,
    ...evaluation.roles.self.map((r) => r.by),
    ...evaluation.roles.other.map((r) => r.by),
  ]);
  const frames: [Seat, Situation][] = [['self', s]];
  const swap = swapped(s);
  if (swap) frames.push(['other', swap]);
  const passed = frames.map(
    ([seat, f]) =>
      [seat, new Set(circumstancesAppliedIn(jurisdiction, f, data))] as const,
  );
  const derived: Record<string, string> = {};
  for (const id of passed[0]![1])
    if (id.startsWith(DERIVED)) {
      const [key, v] = id.slice(DERIVED.length).split('=');
      derived[key!] = v!;
    }
  const checks = ENCOUNTER_RULES.map((rule) => {
    const mine = entries.filter((e) => ruleOf(e.cite) === rule);
    const misses: Miss[] = mine.map((e) => {
      const clauses = clausesOf((e.when ?? {}) as When);
      let best: Miss | undefined;
      // the seat as written is read first and wins a tie
      for (const [seat, ok] of passed) {
        // classification is about the encounter, not a seat
        if (seat === 'other' && e.category !== 'category:precedence') continue;
        const failing = clauses.filter((_, i) => !ok.has(`${e.id}#${i}`));
        if (!best || failing.length < best.failing.length) best = { id: e.id, seat, failing };
      }
      return best!;
    });
    // an entry set aside by another still holds: the overrides say so
    const holds = misses
      .filter((m) => held.has(m.id) || m.failing.length === 0)
      .map((m) => m.id);
    if (holds.length > 0) return { rule, holds, nearest: [] };
    const fewest = Math.min(...misses.map((m) => m.failing.length));
    return { rule, holds, nearest: misses.filter((m) => m.failing.length === fewest) };
  });
  return { checks, derived };
}

/** A flat key as written from `seat`, in the record's own seats: read from
 * her side, an entry's `self` is the other vessel. */
export function seatedKey(flatKey: string, seat: Seat): string {
  if (seat === 'self') return flatKey;
  const [subject, ...rest] = flatKey.split(':');
  const flip = subject === 'self' ? 'other' : subject === 'other' ? 'self' : subject;
  return [flip, ...rest].join(':');
}

/** The value a flat `<subject>:<class>:<key>` holds in a situation, read
 * from the seat given; a fact the engine derives from `derived`. */
export function flatValue(
  s: Situation,
  flatKey: string,
  seat: Seat = 'self',
  derived: Record<string, string> = {},
): unknown {
  const seated = seatedKey(flatKey, seat);
  const [subject, cls, ...rest] = seated.split(':');
  const holder = (s as unknown as Record<string, Record<string, Record<string, unknown>>>)[
    subject!
  ];
  return holder?.[cls!]?.[`${cls}:${rest.join(':')}`] ?? derived[seated];
}

/** The verdict as one line reads it: the encounter type, each vessel's
 * strongest role and the entry deciding it. */
export interface Verdict {
  situation?: string;
  self?: VesselRole;
  other?: VesselRole;
  by?: string;
}

export function verdictOf(evaluation: CircumstancesEvaluation): Verdict {
  return {
    situation: evaluation.situation,
    self: strongestRole(evaluation.roles.self),
    other: strongestRole(evaluation.roles.other),
    by: decidingEntry(evaluation),
  };
}

const sameVerdict = (a: Verdict, b: Verdict) =>
  a.situation === b.situation &&
  a.self?.role === b.self?.role &&
  a.other?.role === b.other?.role &&
  a.by === b.by;

/** The record with one vessel's 13(d) latch, `hist:was_overtaking`,
 * turned the other way. */
export function withLatch(s: Situation, seat: Seat, latched: boolean): Situation {
  const v = s[seat];
  if (!v) return s;
  return { ...s, [seat]: { ...v, hist: { ...v.hist, 'hist:was_overtaking': latched } } };
}

/** What the 13(d) latch changes: for each vessel, the verdict were her
 * `hist:was_overtaking` the other way, when it differs from this one. */
export function latchChanges(
  jurisdiction: string,
  s: Situation,
  evaluation: CircumstancesEvaluation,
): { seat: Seat; latched: boolean; verdict: Verdict }[] {
  const now = verdictOf(evaluation);
  const out: { seat: Seat; latched: boolean; verdict: Verdict }[] = [];
  for (const seat of SEATS) {
    if (!s[seat]) continue;
    const latched = s[seat]!.hist?.['hist:was_overtaking'] !== true;
    // the verdict alone: the phases encounterIn also reads go unused here
    let turned: CircumstancesEvaluation;
    try {
      turned = evaluateCircumstancesIn(jurisdiction, withLatch(s, seat, latched));
    } catch (e) {
      unlessRefusal(e);
      continue;
    }
    const verdict = verdictOf(turned);
    if (!sameVerdict(now, verdict)) out.push({ seat, latched, verdict });
  }
  return out;
}

/** facts.json's named situation constant for a bound in a predicate: one
 * declared for that key, with that value. A bound that is one of them is
 * glossed with its name (13(b)'s 112.5° is 22.5° abaft the beam). */
export function constantNamed(value: number, flatKey: string): string | undefined {
  const constants = (facts as { situation?: { constants?: Record<string, unknown> } })
    .situation?.constants;
  // `self:geo:rel_bearing_deg` is declared as `geo:rel_bearing_deg`
  const key = flatKey.split(':').slice(1).join(':');
  for (const [name, c] of Object.entries(constants ?? {})) {
    const { value: v, fact } = (c ?? {}) as { value?: unknown; fact?: unknown };
    if (v === value && typeof fact === 'string' && fact.includes(key)) return name;
  }
  return undefined;
}
