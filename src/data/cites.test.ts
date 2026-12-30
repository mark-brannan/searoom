// Acceptance bar: every entry id in the applicability data is fired by a
// colregs fixture, under that fixture's own jurisdiction. Where the fixture is
// a fact record, the rules-mode entry chip links to it in the sandbox.

import { describe, expect, it } from 'vitest';
import { applicability } from './colregs';
import situationFixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import { evaluateCircumstancesIn, evaluateSignalsIn } from '../engine/evaluate';
import type { ReplayCase } from '../engine/fixtureReplay';
import type { Situation } from '../engine/situation';
import {
  BASE_JURISDICTION,
  entrySuppressionsFor,
} from './jurisdictions';
import { factsForEntry, jurisdictionForEntry, paragraphsForCite } from './cites';

interface SituationCase extends ReplayCase {
  status: 'binding' | 'illustrative';
  situation: Situation;
}
const situations = situationFixturesJson as unknown as {
  jurisdiction: string;
  cases: SituationCase[];
};

/** The first binding situation fixture that expects the entry. */
const situationFor = (id: string) =>
  situations.cases.find(
    (c) => c.status === 'binding' && c.expect.some((e) => (typeof e === 'string' ? e : e.entry) === id),
  );

describe('entry reachability', () => {
  // An entry about one vessel is fired by a fact record. One about an
  // encounter (who gives way, the 34(a)-(d) sound signals) reads a Situation.
  for (const entry of applicability.entries) {
    const facts = factsForEntry(entry.id);
    if (facts) {
      it(`${entry.id} has a fixture fact record that fires it`, () => {
        const jurisdiction = jurisdictionForEntry(entry.id) ?? entry.jurisdiction;
        expect(evaluateSignalsIn(jurisdiction, facts).applied).toContain(entry.id);
      });
      continue;
    }
    it(`${entry.id} has a fixture situation that fires it`, () => {
      const c = situationFor(entry.id);
      expect(c, 'no fixture of either kind expects this entry').toBeDefined();
      const jurisdiction = c!.jurisdiction ?? situations.jurisdiction;
      expect(evaluateCircumstancesIn(jurisdiction, c!.situation).applied).toContain(entry.id);
    });
  }

  it('every entry cite resolves to at least one paragraph in its own jurisdiction', () => {
    for (const entry of applicability.entries) {
      const paras = paragraphsForCite(entry.cite, entry.jurisdiction);
      expect(
        paras.length > 0,
        `cite ${entry.cite} (${entry.id}) resolves to nothing under ${entry.jurisdiction}`,
      ).toBe(true);
    }
  });

  it('a tombstoned entry still resolves its cite at the base', () => {
    // ADR 0018 point 6 wants both sides visible: the entry is in force under
    // `intl`, so the Rules reference must still be able to reach its text.
    for (const s of entrySuppressionsFor('us/inland')) {
      expect(
        paragraphsForCite(s.cite, BASE_JURISDICTION).length > 0,
        `suppressed cite ${s.cite} resolves to nothing at the base`,
      ).toBe(true);
    }
  });
});
