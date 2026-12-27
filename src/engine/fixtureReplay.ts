// Which colregs fixture cases replay under which jurisdiction, and what each
// must select there. Test support for fixtures.test.ts and
// situationFixtures.test.ts; nothing in the app imports it.

import corporaJson from 'colregs/data/corpora.json' with { type: 'json' };
import { applicability, editions, rules } from '../data/colregs';
import { entrySuppressionsFor, isJurisdiction } from '../data/jurisdictions';

/** A bare id asserts the entry applied; the object form also pins the
 * modality the engine resolved for it (colregs ADR 0021). */
export type ExpectItem = string | { entry: string; modality?: string };

export interface ReplayCase {
  name: string;
  expect: ExpectItem[];
  jurisdiction?: string;
}

const entryOf = (e: ExpectItem) => (typeof e === 'string' ? e : e.entry);

/** Every jurisdiction the app offers that colregs ships a rule text for: its
 * corpora, each read back to the jurisdiction whose edition it is. */
export const SHIPPED_JURISDICTIONS: string[] = [
  ...new Set(
    Object.values(corporaJson.corpora).map(({ edition }) => {
      const owner = Object.entries(editions.jurisdictions).find(
        ([, j]) => edition in j.editions,
      );
      if (!owner) throw new Error(`no jurisdiction has the edition ${edition}`);
      return owner[0];
    }),
  ),
]
  .sort()
  .filter(isJurisdiction);

/** The jurisdiction and everything it inherits from, nearest first. */
function lineage(jurisdiction: string): string[] {
  const parent = rules.skeletons[jurisdiction]?.inherits;
  return parent === undefined ? [jurisdiction] : [jurisdiction, ...lineage(parent)];
}

/** The cases one jurisdiction replays: its own, and every case of a
 * jurisdiction it inherits from (colregs ADR 0018). `owner` is the one the
 * case is filed under. */
export function casesUnder<C extends ReplayCase>(
  jurisdiction: string,
  fixtures: { jurisdiction: string; cases: C[] },
): { case: C; owner: string }[] {
  const line = lineage(jurisdiction);
  return fixtures.cases
    .map((c) => ({ case: c, owner: c.jurisdiction ?? fixtures.jurisdiction }))
    .filter(({ owner }) => line.includes(owner));
}

/**
 * What `applied` should be and what it is, as two lists to compare. A case's
 * owner selects exactly what the case says. A jurisdiction that inherits the
 * case selects the same, less what it and those between suppress; the entries
 * they add or restate are their own cases' to pin, so both lists drop them.
 */
export function comparison(
  jurisdiction: string,
  owner: string,
  c: ReplayCase,
  applied: string[],
): { got: string[]; want: string[] } {
  const line = lineage(jurisdiction);
  const between = line.slice(0, line.indexOf(owner));
  const gone = new Set(between.flatMap(entrySuppressionsFor).map((s) => s.suppresses));
  const patched = new Set(
    applicability.entries.filter((e) => between.includes(e.jurisdiction)).map((e) => e.id),
  );
  return {
    got: applied.filter((id) => !patched.has(id)).sort(),
    want: c.expect
      .map(entryOf)
      .filter((id) => !gone.has(id) && !patched.has(id))
      .sort(),
  };
}
