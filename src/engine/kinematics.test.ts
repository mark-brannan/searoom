// searoom#96 items 1-2: the pair moved through time, the record recomputed
// each step, and a helm on own ship whose alteration opens the CPA.
import { describe, expect, it } from 'vitest';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { encounterIn, verdictOf } from './encounter';
import { aspectOf, derivedValues, motion, withDerived } from './situation';
import type { Situation } from './situation';
import { canPlay, runLength, situationAt, TURN_RATE_DEG_MIN, withOrder } from './kinematics';

const preset = (id: string): Situation =>
  ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;
const geo = (s: Situation) => s.pair!.geo!;

describe('situationAt: the pair on steady courses', () => {
  it('at zero time the record is the start', () => {
    const s = preset('crossing-port');
    const at0 = situationAt(s, [], 0);
    expect(geo(at0)['geo:range_m']).toBe(geo(s)['geo:range_m']);
    expect(at0.self.geo!['geo:rel_bearing_deg']).toBe(s.self.geo!['geo:rel_bearing_deg']);
    expect(geo(at0)['geo:cpa_m']).toBe(geo(s)['geo:cpa_m']);
  });

  it('a start that states own ship altering plays as stated until a course order', () => {
    const base = preset('crossing-port');
    const s: Situation = {
      ...base,
      self: {
        ...base.self,
        kin: { ...base.self.kin, 'kin:rot_deg_min': 30 },
        act: { ...base.self.act, 'act:alter_course': 'alter_course:starboard' },
      },
    };
    expect(situationAt(s, [], 0)).toBe(s);
    const later = situationAt(s, [], 60);
    expect(later.self.kin!['kin:rot_deg_min']).toBe(30);
    // and she turns at it: 30° in the minute, until a course order
    expect(later.self.kin!['kin:heading_deg']).toBeCloseTo(s.self.kin!['kin:heading_deg']! + 30, 6);
    expect(later.self.act!['act:alter_course']).toBe('alter_course:starboard');
    const ordered = situationAt(s, [{ atS: 0, headingDeg: s.self.kin!['kin:heading_deg'] }], 60);
    expect(ordered.self.kin!['kin:rot_deg_min']).toBe(0);
    expect(ordered.self.act?.['act:alter_course']).toBeUndefined();
  });

  it('the crossing preset closes on a steady bearing to CPA at its TCPA', () => {
    const s = preset('crossing-starboard');
    const tcpa = geo(s)['geo:tcpa_s']!;
    expect(tcpa).toBeGreaterThan(0);
    const mid = situationAt(s, [], tcpa / 2);
    // a steady bearing and a closing range: risk of collision (7(b))
    expect(mid.self.geo!['geo:rel_bearing_deg']).toBeCloseTo(45, 0);
    expect(geo(mid)['geo:range_m']).toBeCloseTo(geo(s)['geo:range_m']! / 2, -1);
    expect(Math.abs(geo(mid)['geo:bearing_change_deg_min']!)).toBeLessThan(0.05);
    const atCpa = situationAt(s, [], tcpa);
    expect(geo(atCpa)['geo:range_m']).toBeLessThanOrEqual(geo(s)['geo:cpa_m']! + 2);
    expect(Math.abs(geo(atCpa)['geo:tcpa_s']!)).toBeLessThanOrEqual(1);
  });

  it('the range at every step is what the closed-form motion predicts', () => {
    const s = preset('crossing-port');
    const p = withDerived(s);
    const m = motion({
      ownHeading: 0,
      ownSog: 12,
      targetHeading: 90,
      targetSog: 12,
      relativeBearing: 315,
      rangeM: geo(p)['geo:range_m']!,
    });
    // the CPA the start derives is the range the run reaches at the TCPA
    const atCpa = situationAt(s, [], m.tcpaS);
    expect(geo(atCpa)['geo:range_m']).toBeCloseTo(m.cpaM, -1);
  });

  it('every step agrees with itself: the derived keys are what the record derives', () => {
    const s = preset('head-on');
    for (const t of [0, 30, 125.5, 300]) {
      const at = situationAt(s, [], t);
      const d = derivedValues(at);
      expect(geo(at)['geo:cpa_m']).toBe(d['pair:geo:cpa_m']);
      expect(geo(at)['geo:tcpa_s']).toBe(d['pair:geo:tcpa_s']);
      expect(geo(at)['geo:bearing_change_deg_min']).toBe(d['pair:geo:bearing_change_deg_min']);
      // the aspect still agrees with the headings
      expect(at.other!.geo!['geo:rel_bearing_deg']).toBeCloseTo(aspectOf(at)!, 6);
    }
  });

  it('the TCPA counts down by the time run, and goes negative past CPA', () => {
    const s = preset('overtaking');
    const t0 = geo(s)['geo:tcpa_s']!;
    expect(geo(situationAt(s, [], 60))['geo:tcpa_s']).toBeCloseTo(t0 - 60, -1);
    expect(geo(situationAt(s, [], t0 + 120))['geo:tcpa_s']).toBeLessThan(0);
  });

  it('a CPA the start set directly does not hold the run back', () => {
    const s = { ...preset('crossing-starboard') };
    const stated: Situation = { ...s, pair: { geo: { ...geo(s), 'geo:cpa_m': 999 } } };
    expect(geo(situationAt(stated, [], 10))['geo:cpa_m']).toBeLessThan(10);
  });

  it('stated positions move with the vessels, and the range follows them', () => {
    const base = preset('head-on');
    const s = withDerived({
      ...base,
      self: { ...base.self, kin: { ...base.self.kin, 'kin:position': { latitude: 60, longitude: 25 } } },
      other: {
        ...base.other!,
        kin: { ...base.other!.kin, 'kin:position': { latitude: 60 + 2 / 60, longitude: 25 } },
      },
    });
    expect(geo(s)['geo:range_m']).toBeCloseTo(3706, -1);
    const at = situationAt(s, [], 150);
    // 24 knots of closing speed for 150 s is a nautical mile
    expect(geo(at)['geo:range_m']).toBeCloseTo(3706 - 1852, -1);
    expect(at.self.kin!['kin:position']!.latitude).toBeGreaterThan(60);
    expect(at.other!.kin!['kin:position']!.latitude).toBeLessThan(60 + 2 / 60);
  });

  it('is the record itself when it cannot play', () => {
    const s = { ...preset('head-on'), pair: {} };
    expect(canPlay(s)).toBe(false);
    expect(situationAt(s, [], 60)).toBe(s);
    expect(canPlay(preset('head-on'))).toBe(true);
  });
});

describe('situationAt: the helm', () => {
  it('altering to starboard on the crossing preset opens the CPA', () => {
    const s = preset('crossing-starboard');
    expect(geo(s)['geo:cpa_m']).toBeLessThan(10);
    const orders = withOrder([], { atS: 60, headingDeg: 60 });
    const after = situationAt(s, orders, 180);
    expect(after.self.kin!['kin:heading_deg']).toBe(60);
    expect(geo(after)['geo:cpa_m']).toBeGreaterThan(500);
    // her bearing draws aft: own ship now sees it move
    expect(Math.abs(geo(after)['geo:bearing_change_deg_min']!)).toBeGreaterThan(1);
  });

  it('she turns at the rate of turn, and the record says she is altering', () => {
    const s = preset('head-on');
    const orders = [{ atS: 0, headingDeg: 90 }];
    const during = situationAt(s, orders, 30);
    expect(during.self.kin!['kin:heading_deg']).toBeCloseTo((TURN_RATE_DEG_MIN * 30) / 60, 6);
    expect(during.self.kin!['kin:rot_deg_min']).toBe(TURN_RATE_DEG_MIN);
    expect(during.self.act!['act:alter_course']).toBe('alter_course:starboard');
    const done = situationAt(s, orders, 120);
    expect(done.self.kin!['kin:heading_deg']).toBe(90);
    expect(done.self.kin!['kin:rot_deg_min']).toBe(0);
    expect(done.self.act?.['act:alter_course']).toBeUndefined();
  });

  it('takes the short way round, to port when that is shorter', () => {
    const at = situationAt(preset('head-on'), [{ atS: 0, headingDeg: 330 }], 10);
    expect(at.self.act!['act:alter_course']).toBe('alter_course:port');
    expect(at.self.kin!['kin:heading_deg']).toBeCloseTo(350, 6);
  });

  it('a speed order takes at once', () => {
    const at = situationAt(preset('head-on'), [{ atS: 20, sogKn: 4 }], 21);
    expect(at.self.kin!['kin:sog_kn']).toBe(4);
  });

  it('replays the same record however the run got there', () => {
    const s = preset('crossing-port');
    const orders = [
      { atS: 40, headingDeg: 300 },
      { atS: 200, sogKn: 6 },
    ];
    const once = situationAt(s, orders, 400);
    situationAt(s, orders, 100);
    expect(situationAt(s, orders, 400)).toEqual(once);
    // orders out of order are the same orders
    expect(situationAt(s, [...orders].reverse(), 400)).toEqual(once);
  });

  it('a new order drops the ones given later in the run', () => {
    const orders = withOrder([{ atS: 10, headingDeg: 20 }, { atS: 300, headingDeg: 40 }], {
      atS: 100,
      headingDeg: 90,
    });
    expect(orders).toEqual([
      { atS: 10, headingDeg: 20 },
      { atS: 100, headingDeg: 90 },
    ]);
  });
});

describe('situationAt: under sail', () => {
  it('a turn through the wind puts her on the other tack, and says who is to windward', () => {
    const s = preset('sail-opposite-tacks');
    expect(s.self.kin!['kin:wind_side']).toBe('wind_side:port');
    const at = situationAt(s, [{ atS: 0, headingDeg: 315 }], 120);
    expect(at.self.kin!['kin:wind_side']).toBe('wind_side:starboard');
    expect(at.other!.kin!['kin:wind_side']).toBe('wind_side:starboard');
    // Rule 12(a)(ii) now applies, so both statements are there and disagree
    expect(at.self.geo!['geo:windward']).toBe(!at.other!.geo!['geo:windward']);
  });
});

describe('situationAt: 13(d)', () => {
  const verdict = (s: Situation) =>
    verdictOf(encounterIn(BASE_JURISDICTION, s)!.evaluation);

  it('the overtaking preset run past her leaves own ship still giving way', () => {
    const s = preset('overtaking');
    const past = situationAt(s, [], geo(s)['geo:tcpa_s']! + 600);
    expect(geo(past)['geo:tcpa_s']).toBeLessThan(0);
    expect(past.self.hist!['hist:was_overtaking']).toBe(true);
    expect(past.other!.hist!['hist:was_overtaking']).toBe(false);
    const v = verdict(past);
    expect(v.situation).toBe('situation:overtaking');
    expect(v.self?.role).toBe('role:give-way');
    expect(v.other?.role).toBe('role:stand-on');
  });

  it('a crossing run past CPA latches neither vessel', () => {
    const s = preset('crossing-starboard');
    const past = situationAt(s, [], geo(s)['geo:tcpa_s']! + 600);
    expect(past.self.hist!['hist:was_overtaking']).toBe(false);
    expect(past.other!.hist!['hist:was_overtaking']).toBe(false);
  });

  it('the history is the run so far: none at the start, and the start record untouched', () => {
    const s = preset('overtaking');
    situationAt(s, [], 600);
    expect(situationAt(s, [], 0)).toBe(s);
    expect(s.self.hist!['hist:was_overtaking']).toBe(false);
  });
});

describe('runLength', () => {
  it('runs past the CPA, within ten minutes and an hour', () => {
    const s = preset('crossing-starboard');
    const len = runLength(s);
    expect(len).toBeGreaterThan(geo(s)['geo:tcpa_s']!);
    for (const p of ENCOUNTER_PRESETS) {
      expect(runLength(p.situation)).toBeGreaterThanOrEqual(600);
      expect(runLength(p.situation)).toBeLessThanOrEqual(3600);
    }
  });

  it('stretches to the CPA an alteration leads to', () => {
    const s = preset('crossing-starboard');
    // nearly parallel to her: the passing comes long after the start's run ends
    const orders = [{ atS: 30, headingDeg: 300 }];
    const passing = 180 + geo(situationAt(s, orders, 180))['geo:tcpa_s']!;
    expect(passing).toBeGreaterThan(runLength(s));
    expect(runLength(s, orders)).toBeGreaterThan(passing);
  });

  it('a late order is still carried out before the run ends', () => {
    const s = preset('crossing-starboard');
    expect(runLength(s, [{ atS: 880, headingDeg: 180 }])).toBeGreaterThanOrEqual(880 + 180);
  });
});
