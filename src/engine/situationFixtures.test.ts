// The situation controls (searoom#95) against colregs'
// fixtures/situation-fixtures.json: every binding case, rebuilt one key at a
// time through the setters the controls call, selects the entries the case
// expects, once under every jurisdiction colregs ships that the case holds
// in; its stated geometry is what the app derives from its kinematics;
// and the record survives the URL.
import { describe, expect, it } from 'vitest';
import fixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import factsJson from 'colregs/data/facts.json' with { type: 'json' };
import { evaluateCircumstancesIn } from './evaluate';
import { SHIPPED_JURISDICTIONS, casesUnder, comparison } from './fixtureReplay';
import type { ReplayCase } from './fixtureReplay';
import {
  DERIVABLE,
  SITUATION_KEYS,
  derivedValues,
  keyId,
  situationValue,
  withDerived,
  withSituationValue,
  withVesselFacts,
} from './situation';
import type { Derivable, Situation } from './situation';
import type { FactRecord } from './types';
import { deserialize, serialize, stateWith } from '../state/urlState';

interface Case extends ReplayCase {
  status: 'binding' | 'illustrative';
  situation: Situation;
}
const fixtures = fixturesJson as unknown as { jurisdiction: string; cases: Case[] };
const binding = fixtures.cases.filter((c) => c.status === 'binding');

/** The keys a case states that the app would otherwise derive: an exam
 * problem's "set directly". */
const statedDerivable = (s: Situation) =>
  DERIVABLE.filter((id) => {
    const k = SITUATION_KEYS.find((x) => keyId(x) === id)!;
    return situationValue(s, k) !== undefined && situationValue(s, k) !== null;
  });

/** The case's record as the controls build it: each vessel's fact record
 * (a preset, then its fact controls), then every key a control sets, from
 * an empty encounter, a null where the schema allows one included. */
function built(s: Situation): Situation {
  let out = { self: { fact: {} as FactRecord } } as Situation;
  out = withVesselFacts(out, 'self', s.self.fact);
  if (s.other) out = withVesselFacts(out, 'other', s.other.fact);
  for (const k of SITUATION_KEYS) {
    const v = situationValue(s, k);
    if (v !== undefined) out = withSituationValue(out, k, v);
  }
  return withDerived(out, statedDerivable(s));
}

describe('situation fixtures replay from UI-built records', () => {
  it('has binding cases to replay', () => {
    expect(binding.length).toBeGreaterThan(80);
  });
  const under = SHIPPED_JURISDICTIONS.map(
    (j) => [j, casesUnder(j, { ...fixtures, cases: binding })] as const,
  ).filter(([, replayed]) => replayed.length > 0);
  describe.each(under)('under %s', (jurisdiction, replayed) => {
    it.each(replayed.map((r) => [r.case.name, r] as const))('%s', (_, r) => {
      const { applied } = evaluateCircumstancesIn(jurisdiction, built(r.case.situation));
      const { got, want } = comparison(jurisdiction, r.case, r.inherited, applied);
      expect(got).toEqual(want);
    });
  });
});

describe('derived geometry reproduces what the fixtures state', () => {
  const tol = (
    factsJson as unknown as {
      situation: { geometry: { consistency: { tolerances: Record<string, number> } } };
    }
  ).situation.geometry.consistency.tolerances;
  const within = (stated: number, got: number, abs: number, frac = 0) =>
    Math.abs(stated - got) <= Math.max(abs, frac * Math.abs(stated));
  const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  const checks: [Derivable, (stated: number, got: number) => boolean][] = [
    ['pair:geo:range_m', (s, g) => within(s, g, tol.range_m!, tol.range_fraction)],
    ['self:geo:rel_bearing_deg', (s, g) => angle(s, g) <= tol.bearing_deg!],
    ['pair:geo:cpa_m', (s, g) => within(s, g, tol.cpa_m!, tol.cpa_fraction)],
    ['pair:geo:tcpa_s', (s, g) => within(s, g, tol.tcpa_s!, tol.tcpa_fraction)],
    [
      'pair:geo:bearing_change_deg_min',
      (s, g) => within(s, g, tol.bearing_change_deg_min!),
    ],
  ];
  let compared = 0;
  for (const c of fixtures.cases)
    for (const [id, ok] of checks) {
      const k = SITUATION_KEYS.find((x) => keyId(x) === id)!;
      const stated = situationValue(c.situation, k);
      // derive from what the case states, the quantity itself left out
      const rest = withSituationValue(c.situation, k, undefined);
      const got = derivedValues(rest, statedDerivable(rest))[id];
      if (typeof stated !== 'number' || got === undefined) continue;
      compared++;
      it(`${c.name}: ${id}`, () => {
        expect(ok(stated, got), `stated ${stated}, derived ${got}`).toBe(true);
      });
    }
  it('compares a real number of stated quantities', () => {
    expect(compared).toBeGreaterThan(20);
  });
});

/** The record with its empty class objects dropped. */
function withoutEmpty(s: Situation): Situation {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [subject, holder] of Object.entries(s))
    out[subject] = Object.fromEntries(
      Object.entries(holder as Record<string, unknown>).filter(
        ([cls, v]) => cls === 'fact' || Object.keys(v as object).length > 0,
      ),
    );
  return out as unknown as Situation;
}

describe('every fixture situation survives the URL', () => {
  for (const c of binding)
    it(c.name, () => {
      const s = built(c.situation);
      const direct = statedDerivable(c.situation);
      // the record as the controls built it is the case's own, key for key
      // (an empty class, `act: {}`, says nothing and is not built)
      expect(s).toEqual(withoutEmpty(withDerived(c.situation, direct)));
      const back = deserialize(
        serialize(stateWith({ mode: 'encounters', encounters: { situation: s, direct } })),
      ).encounters;
      expect(back.situation).toEqual(s);
      expect([...back.direct].sort()).toEqual([...direct].sort());
    });
});
