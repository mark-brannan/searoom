// searoom#96 items 3-4: a trace in the engine's own shape replays as it
// stands, with the verdicts it was recorded with, and the phases of 13(d) and
// 17 arrive with time.
import { describe, expect, it } from 'vitest';
import { evaluateCompliance } from 'colregs-engine';
import fixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { SCRIPTED_RUNS } from '../data/scriptedRuns';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { encounterIn } from './encounter';
import { runLength } from './kinematics';
import type { HelmOrder } from './kinematics';
import type { Situation } from './situation';
import { phaseHistory, phasesAt, readTrace, recordRun, sampleAt, traceLength } from './trace';
import type { Trace } from './trace';

const J = BASE_JURISDICTION;
const record = (start: Situation, orders: HelmOrder[], lengthS = runLength(start, orders)) =>
  recordRun(J, start, orders, lengthS)!;
const replayed = (trace: Trace): Trace => {
  const read = readTrace(J, JSON.stringify(trace));
  if (!('trace' in read)) throw new Error(JSON.stringify(read));
  return read.trace;
};
const line = (trace: Trace, seat: 'self' | 'other') =>
  phaseHistory(J, trace)!
    .filter((s) => s.seat === seat)
    .map((s) => s.phase);

// colregs-engine ships no trace file: its compliance tests (test/compliance.test.ts)
// build theirs from these colregs fixtures, as here
const cases = (fixturesJson as unknown as { cases: { name: string; situation: Situation }[] })
  .cases;
const fixture = (name: string) => cases.find((c) => c.name.startsWith(name))!.situation;
const crossing = fixture('crossing: self power-driven');
const turning: Situation = {
  ...crossing,
  other: { ...crossing.other!, kin: { ...crossing.other!.kin, 'kin:rot_deg_min': 5 } },
};

describe("the engine's own conduct traces replay unedited", () => {
  const traces: [string, Trace][] = [
    ['one sample', { samples: [{ t_s: 10, situation: crossing }] }],
    [
      'a stand-on vessel that alters course',
      { samples: [{ t_s: 0, situation: crossing }, { t_s: 60, situation: turning }] },
    ],
    ['the 13(d) latch', { samples: [{ t_s: 0, situation: fixture('13(d) latch') }] }],
  ];
  for (const [name, trace] of traces)
    it(name, () => {
      const back = replayed(trace);
      expect(back).toEqual(trace);
      const start = trace.samples[0]!.t_s;
      const history = phaseHistory(J, back)!;
      // the changes are the engine's, on its own data and no app-side option
      expect(
        history.map((s) => ({ subject: s.seat, phase: s.phase, at_s: s.from + start })),
      ).toEqual(evaluateCompliance(trace).phases);
      for (const s of trace.samples) {
        const shown = sampleAt(back, s.t_s - start);
        expect(shown).toEqual(s.situation);
        expect(encounterIn(J, shown)).toEqual(encounterIn(J, s.situation));
      }
    });

  it('names the phases the engine test pins: 16, 17(a)(i), then 17(a)(ii)', () => {
    const trace = traces[1]![1];
    expect(line(trace, 'self')).toEqual(['16']);
    expect(line(trace, 'other')).toEqual(['17(a)(i)', '17(a)(ii)']);
  });
});

describe('a recorded crossing gives the same verdicts when replayed', () => {
  for (const p of ENCOUNTER_PRESETS)
    it(p.id, () => {
      const orders = [{ atS: 65.4, headingDeg: 30 }];
      const trace = record(p.situation, orders);
      const back = replayed(trace);
      expect(traceLength(back)).toBe(runLength(p.situation, orders));
      for (const s of trace.samples)
        expect(encounterIn(J, sampleAt(back, s.t_s))).toEqual(encounterIn(J, s.situation));
      expect(phaseHistory(J, back)).toEqual(phaseHistory(J, trace));
    });
});

describe('phases as they arrive', () => {
  const script = (id: string) => {
    const s = SCRIPTED_RUNS.find((r) => r.id === id)!;
    return record(s.start, s.orders, s.lengthS);
  };

  it('the give-way vessel acts early: 16 against 17(a)(i) throughout', () => {
    expect(line(script('give-way-early'), 'self')).toEqual(['16']);
    expect(line(script('give-way-early'), 'other')).toEqual(['17(a)(i)']);
  });

  it('the stand-on vessel holds, acts for herself, then holds again', () => {
    const t = script('stand-on-acts');
    expect(line(t, 'self')).toEqual(['17(a)(i)', '17(a)(ii)', '17(a)(i)']);
    expect(line(t, 'other')).toEqual(['16']);
    const acts = phaseHistory(J, t)!.find((s) => s.phase === '17(a)(ii)')!;
    // ordered at 4:00, 40° at a degree a second
    expect(acts.from).toBeGreaterThanOrEqual(240);
    expect(acts.from).toBeLessThanOrEqual(241);
    expect(acts.to).toBeGreaterThanOrEqual(280);
    expect(acts.to).toBeLessThanOrEqual(282);
  });

  it('the overtaking vessel stays one to the end (13(d)), past the sector', () => {
    const t = script('overtaking-stays');
    expect(line(t, 'self')).toEqual(['16', '13(d)']);
    const end = sampleAt(t, traceLength(t));
    const aspect = end.other!.geo!['geo:rel_bearing_deg']!;
    // forward of 22.5° abaft her beam: no longer 13(b)'s sector
    expect(aspect < 112.5 || aspect > 247.5).toBe(true);
  });

  it('phasesAt gives nothing before a phase arrives and the last at the end', () => {
    const t = script('stand-on-acts');
    const h = phaseHistory(J, t)!;
    expect(phasesAt(h, 0)).toEqual({ self: '17(a)(i)', other: '16' });
    expect(phasesAt(h, 260).self).toBe('17(a)(ii)');
    expect(phasesAt(h, traceLength(t))).toEqual({ self: '17(a)(i)', other: '16' });
  });

  it('a sample with no phase ends the one before it', () => {
    const fog: Situation = {
      ...crossing,
      pair: { geo: { ...crossing.pair!.geo, 'geo:in_sight': false } },
    };
    const trace: Trace = {
      samples: [
        { t_s: 0, situation: crossing },
        { t_s: 10, situation: fog },
        { t_s: 20, situation: crossing },
        { t_s: 30, situation: fog },
      ],
    };
    const h = phaseHistory(J, trace)!;
    expect(h.filter((s) => s.seat === 'self')).toEqual([
      { seat: 'self', phase: '16', from: 0, to: 10 },
      { seat: 'self', phase: '16', from: 20, to: 30 },
    ]);
    expect(phasesAt(h, 15)).toEqual({});
    expect(phasesAt(h, 30)).toEqual({});
  });
});

describe('a file that cannot replay says why', () => {
  const problem = (text: string) => {
    const r = readTrace(J, text);
    return 'problem' in r ? r.problem : undefined;
  };
  it.each([
    ['not JSON', 'samples', 'json'],
    ['no samples', '{"samples":[]}', 'refused'],
    ['another JSON file', '{"cases":[]}', 'refused'],
    ['a bare null', 'null', 'refused'],
    [
      'one vessel alone',
      JSON.stringify({ samples: [{ t_s: 0, situation: { self: crossing.self } }] }),
      'alone',
    ],
  ])('%s', (_, text, kind) => {
    expect(problem(text)?.kind).toBe(kind);
  });
  it("a refusal carries the engine's own words", () => {
    let engines: string | undefined;
    try {
      evaluateCompliance({ samples: [] });
    } catch (e) {
      engines = (e as Error).message;
    }
    expect(problem('{"samples":[]}')?.detail).toBe(engines);
  });
});
