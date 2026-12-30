// Replays colregs' fixtures/applicability-fixtures.json once per jurisdiction
// colregs ships: a case verbatim under the jurisdiction it names, and an
// `intl` case again under each jurisdiction that inherits it. This is colregs'
// cross-implementation contract (REQ-VERIFY-1), exercised here by its second
// real implementation, and it is the statement that searoom's app-side
// merge-patch resolution agrees with the package's own (colregs ADR 0018,
// ADR 0020). The list of jurisdictions is colregs' data, so a new one is
// replayed by bumping the dependency.

import { describe, expect, it } from 'vitest';
import fixturesJson from 'colregs/fixtures/applicability-fixtures.json';
import { editions } from '../data/colregs';
import { BASE_JURISDICTION, JURISDICTION_IDS } from '../data/jurisdictions';
import { evaluateSignalsIn } from './evaluate';
import { SHIPPED_JURISDICTIONS, casesUnder, comparison } from './fixtureReplay';
import type { ReplayCase } from './fixtureReplay';
import type { FactRecord } from './types';

interface FixtureCase extends ReplayCase {
  facts: FactRecord;
}

const fixtures = fixturesJson as unknown as {
  jurisdiction: string;
  cases: FixtureCase[];
};

describe('the jurisdictions replayed', () => {
  it('has the full fixture set', () => {
    expect(fixtures.cases.length).toBeGreaterThanOrEqual(160);
  });

  it('include every one the app offers', () => {
    expect(SHIPPED_JURISDICTIONS).toEqual(expect.arrayContaining(JURISDICTION_IDS));
    expect(SHIPPED_JURISDICTIONS.length).toBeGreaterThan(1);
  });

  // the engine reads an id it does not know as the base, so a case filed under
  // a misspelt one would otherwise go unreplayed, or pass as `intl`
  it('are ones colregs knows, wherever a case names one', () => {
    const strays = fixtures.cases.filter(
      (c) => !((c.jurisdiction ?? fixtures.jurisdiction) in editions.jurisdictions),
    );
    expect(strays.map((c) => `${c.name} [${c.jurisdiction}]`)).toEqual([]);
  });
});

describe.each(SHIPPED_JURISDICTIONS)('applicability fixtures under %s', (jurisdiction) => {
  const replayed = casesUnder(jurisdiction, fixtures);

  it('has cases to replay', () => {
    expect(replayed.length).toBeGreaterThan(0);
  });

  for (const { case: c, owner } of replayed) {
    const inherited = owner !== jurisdiction;
    it(`${c.name}${inherited ? ' (inherited)' : ''}`, () => {
      const result = evaluateSignalsIn(jurisdiction, c.facts);
      const { got, want } = comparison(jurisdiction, owner, c, result.applied);
      expect(got).toEqual(want);
      if (inherited) return;
      for (const e of c.expect) {
        if (typeof e === 'string' || e.modality === undefined) continue;
        expect(result.modalities[e.entry]).toBe(e.modality);
      }
    });
  }
});

// The replay is only worth its name if the jurisdiction reaches the engine.
describe('a planted wrong jurisdiction', () => {
  const own = (j: string) => fixtures.cases.filter((c) => c.jurisdiction === j);
  const deltas = SHIPPED_JURISDICTIONS.filter(
    (j) => j !== BASE_JURISDICTION && own(j).length > 0,
  );

  it.each(deltas)("fails %s's own cases when they are read as the base", (jurisdiction) => {
    const failing = own(jurisdiction).filter((c) => {
      const { applied } = evaluateSignalsIn(BASE_JURISDICTION, c.facts);
      const { got, want } = comparison(BASE_JURISDICTION, BASE_JURISDICTION, c, applied);
      return got.join() !== want.join();
    });
    expect(failing.length).toBeGreaterThan(0);
  });
});
