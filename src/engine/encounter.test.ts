// The roles panel's reasoning (searoom#128) against colregs'
// fixtures/situation-fixtures.json and the Encounters presets: the verdict
// is the engine's, the elimination agrees with it entry for entry, and the
// phase each vessel is in is the one the compliance verb names.
import { describe, expect, it, vi } from 'vitest';
import fixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import type { VesselRole } from 'colregs-engine';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { PRESETS } from '../data/presets';
import { ruleOf } from '../data/cites';
import { JURISDICTION_IDS } from '../data/jurisdictions';
import {
  ENCOUNTER_RULES,
  citeOf,
  decidingEntry,
  eliminate,
  encounterIn,
  latchChanges,
  unlessRefusal,
  verdictOf,
  withLatch,
} from './encounter';
import { withVesselFacts } from './situation';
import type { Situation } from './situation';
import type { FactRecord } from './types';

interface Case {
  name: string;
  status: 'binding' | 'illustrative';
  situation: Situation;
  roles?: { self: VesselRole[]; other: VesselRole[] };
}
const fixtures = fixturesJson as unknown as { jurisdiction: string; cases: Case[] };
const binding = fixtures.cases.filter((c) => c.status === 'binding');
const J = fixtures.jurisdiction;
const preset = (id: string) => ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;
const sloop = PRESETS.find((p) => p.id === 'sloop')!.facts;
const underPower: FactRecord = { ...sloop, 'fact:propulsion': 'propulsion:power' };

// the panel runs under whichever jurisdiction the reader picked, so the
// verdict and the elimination are held to the engine under each of them
for (const jurisdiction of JURISDICTION_IDS)
  describe(jurisdiction, () => {
  describe('every fixture situation has a verdict', () => {
    for (const c of binding)
      it(c.name, () => {
        const e = encounterIn(jurisdiction, c.situation)!;
        expect(e).not.toBeNull();
        // where the case states roles, they are the ones the panel shows
        if (c.roles) {
          expect(e.evaluation.roles.self).toEqual(c.roles.self);
          expect(e.evaluation.roles.other).toEqual(c.roles.other);
        }
        // the deciding paragraph is the entry behind a role, or the
        // classification that named the encounter
        const by = decidingEntry(e.evaluation);
        const roleBy = [...e.evaluation.roles.self, ...e.evaluation.roles.other].map(
          (r) => r.by,
        );
        if (roleBy.length > 0) expect(roleBy).toContain(by);
        else if (e.evaluation.situation) expect(e.evaluation.applied).toContain(by);
        else expect(by).toBeUndefined();
      });
  });

  describe('the elimination agrees with the engine', () => {
    for (const c of binding)
      it(c.name, () => {
        const { evaluation } = encounterIn(jurisdiction, c.situation)!;
        const { checks, derived } = eliminate(jurisdiction, c.situation, evaluation);
      // each vessel's Rule 18 class is read, whatever the jurisdiction
      expect(Object.keys(derived)).toContain('self:fact:rule18_class');
        expect(checks.map((x) => x.rule)).toEqual([...ENCOUNTER_RULES]);
        for (const check of checks) {
          // a Rule the engine applied, or gave a role by, is one that holds
          const engine = new Set([
            ...evaluation.applied,
            ...evaluation.roles.self.map((r) => r.by),
            ...evaluation.roles.other.map((r) => r.by),
          ]);
          const fired = [...engine].filter((id) => ruleOf(citeOf(id)) === check.rule);
          for (const id of fired) expect(check.holds).toContain(id);
          // and nothing holds that the engine did not apply, or set aside
          const aside = new Set(evaluation.overridden.map((o) => o.id));
          for (const id of check.holds) expect(engine.has(id) || aside.has(id)).toBe(true);
          if (check.holds.length === 0) {
            expect(check.nearest.length).toBeGreaterThan(0);
            for (const m of check.nearest) expect(m.failing.length).toBeGreaterThan(0);
          }
        }
      });
  });
  });

// the presets' cites and entry ids are the fixtures' own jurisdiction's;
// the jurisdiction loop above holds the verdict and elimination elsewhere
describe('the presets', () => {
  const at = (id: string) => {
    const s = preset(id);
    const e = encounterIn(J, s)!;
    return { s, e, v: verdictOf(e.evaluation) };
  };

  it('crossing from starboard: own ship gives way by 15(a), the other stands on', () => {
    const { e, v } = at('crossing-starboard');
    expect(v.situation).toBe('situation:crossing');
    expect(v.self?.role).toBe('role:give-way');
    expect(v.other?.role).toBe('role:stand-on');
    expect(citeOf(v.by!)).toBe('15(a)');
    expect(e.phases).toEqual({ self: '16', other: '17(a)(i)' });
  });

  it('crossing from port: she gives way, own ship stands on', () => {
    const { e, v } = at('crossing-port');
    expect(v.self?.role).toBe('role:stand-on');
    expect(v.other?.role).toBe('role:give-way');
    expect(e.phases.self).toBe('17(a)(i)');
  });

  it('a stand-on vessel that is turning has moved to 17(a)(ii)', () => {
    const s = preset('crossing-port');
    const turning = { ...s, self: { ...s.self, kin: { ...s.self.kin, 'kin:rot_deg_min': 5 } } };
    expect(encounterIn(J, turning)!.phases.self).toBe('17(a)(ii)');
  });

  it('head-on: Rule 14 names the encounter and confers no roles', () => {
    const { v } = at('head-on');
    expect(v.situation).toBe('situation:head-on');
    expect(v.self).toBeUndefined();
    expect(citeOf(v.by!)).toBe('14(b)');
  });

  it('overtaking: own ship keeps out of the way by 13(a)', () => {
    const { v } = at('overtaking');
    expect(v.situation).toBe('situation:overtaking');
    expect(v.self?.role).toBe('role:give-way');
    expect(v.by).toBe('rule:13a');
  });

  it('sail on opposite tacks is 12(a)(i), same tack to windward 12(a)(ii)', () => {
    expect(at('sail-opposite-tacks').v.by).toBe('rule:12a_i');
    expect(at('sail-same-tack-windward').v.by).toBe('rule:12a_ii');
  });

  it('crossing, not overtaking: 13(b) fails on the bearing, more than 22.5° abaft the beam', () => {
    const { s, e } = at('crossing-starboard');
    const r13 = eliminate(J, s, e.evaluation).checks.find((x) => x.rule === '13')!;
    expect(r13.holds).toEqual([]);
    const b = r13.nearest.find((m) => m.id === 'rule:13b')!;
    expect(b).toBeDefined();
    expect(b.failing).toHaveLength(1);
    expect(b.failing[0]).toHaveProperty('anyOf');
  });

  it('sail on sail: Rule 15 fails on propulsion, and Rule 12 holds', () => {
    const { s, e } = at('sail-opposite-tacks');
    const { checks } = eliminate(J, s, e.evaluation);
    expect(checks.find((x) => x.rule === '12')!.holds).toEqual(['rule:12a_i']);
    const r15 = checks.find((x) => x.rule === '15')!;
    expect(r15.holds).toEqual([]);
    const keys = r15.nearest.flatMap((m) => m.failing.map((f) => ('key' in f ? f.key : '')));
    expect(keys).toContain('self:fact:propulsion');
  });

  it('switching the sloop to power flips power-meets-sail to crossing', () => {
    const { s, v } = at('power-sail');
    expect(v.by).toBe('rule:18a_iv');
    expect(v.situation).toBeUndefined();
    const flipped = withVesselFacts(s, 'other', underPower);
    const e = encounterIn(J, flipped)!;
    const after = verdictOf(e.evaluation);
    expect(after.situation).toBe('situation:crossing');
    expect(after.by).toBe('rule:15a:keep_out_of_the_way');
    expect(after.self?.role).toBe('role:give-way');
    // the reason: 18(a)(iv) now fails on her Rule 18 class
    const r18 = eliminate(J, flipped, e.evaluation).checks.find((x) => x.rule === '18')!;
    const miss = r18.nearest.find((m) => m.id === 'rule:18a_iv')!;
    expect(miss.failing).toEqual([
      { key: 'other:fact:rule18_class', condition: 'rule18_class:sail' },
    ]);
  });

  it("reads each vessel's Rule 18 class as the engine derives it", () => {
    const { s, e } = at('power-sail');
    expect(eliminate(J, s, e.evaluation).derived).toEqual({
      'self:fact:rule18_class': 'rule18_class:power',
      'other:fact:rule18_class': 'rule18_class:sail',
    });
  });

  it('two sloops both under power: the sail-on-sail verdict becomes crossing', () => {
    const s = preset('sail-opposite-tacks');
    const both = withVesselFacts(withVesselFacts(s, 'self', underPower), 'other', underPower);
    expect(verdictOf(encounterIn(J, both)!.evaluation).situation).toBe('situation:crossing');
  });

  it('the 13(d) latch: had own ship been overtaking, she still is', () => {
    const { s, e } = at('crossing-starboard');
    const changes = latchChanges(J, s, e.evaluation);
    const own = changes.find((c) => c.seat === 'self')!;
    expect(own.latched).toBe(true);
    expect(own.verdict.situation).toBe('situation:overtaking');
    expect(own.verdict.by).toBe('rule:13a');
    // and the latched record, read whole, agrees
    const latched = encounterIn(J, withLatch(s, 'self', true))!;
    expect(latched.phases.self).toBe('13(d)');
  });
});

describe('a refusal and a fault', () => {
  it('logs a fault, never an engine refusal', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    unlessRefusal(new Error('unknown self key'));
    expect(log).not.toHaveBeenCalled();
    const fault = new TypeError("cannot read properties of undefined (reading 'when')");
    unlessRefusal(fault);
    expect(log).toHaveBeenCalledWith(fault);
    log.mockRestore();
  });
});
