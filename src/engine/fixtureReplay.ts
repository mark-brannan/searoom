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

function inheritsFrom(jurisdiction: string, base: string): boolean {
  const parent = rules.skeletons[jurisdiction]?.inherits;
  return parent !== undefined && (parent === base || inheritsFrom(parent, base));
}

/** The cases one jurisdiction replays: its own, and every case of a
 * jurisdiction it inherits from (colregs ADR 0018). */
export function casesUnder<C extends ReplayCase>(
  jurisdiction: string,
  fixtures: { jurisdiction: string; cases: C[] },
): { case: C; inherited: boolean }[] {
  const ownerOf = (c: C) => c.jurisdiction ?? fixtures.jurisdiction;
  return fixtures.cases
    .filter((c) => ownerOf(c) === jurisdiction || inheritsFrom(jurisdiction, ownerOf(c)))
    .map((c) => ({ case: c, inherited: ownerOf(c) !== jurisdiction }));
}

/**
 * What `applied` should be and what it is, as two lists to compare. A case's
 * own jurisdiction selects exactly what the case says. Inherited, it selects
 * the same less the entries this jurisdiction suppresses; the entries it adds
 * are its own cases' to pin, so they are left out here.
 */
export function comparison(
  jurisdiction: string,
  c: ReplayCase,
  inherited: boolean,
  applied: string[],
): { got: string[]; want: string[] } {
  const want = c.expect.map(entryOf);
  if (!inherited) return { got: [...applied].sort(), want: want.sort() };
  const gone = new Set(entrySuppressionsFor(jurisdiction).map((s) => s.suppresses));
  const added = new Set(
    applicability.entries.filter((e) => e.jurisdiction === jurisdiction).map((e) => e.id),
  );
  return {
    got: applied.filter((id) => !added.has(id)).sort(),
    want: want.filter((id) => !gone.has(id)).sort(),
  };
}
