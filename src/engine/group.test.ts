// Tows and pushed groups (searoom#90): each vessel of a group is evaluated
// from her own record, and the group reads as the Rules light it.

import { describe, expect, it } from 'vitest';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { evaluateSignalsIn } from './evaluate';
import {
  BARGE_LENGTH_M,
  bargeFor,
  evaluateMembers,
  groupOf,
  leadRecord,
  retie,
} from './group';
import type { DisplayLight, FactRecord } from './types';

const tug = (towM: number): FactRecord => ({
  'fact:propulsion': 'propulsion:power',
  'fact:activity': 'activity:towing',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 30,
  'fact:tow_length_m': towM,
});

const pusher = (composite: boolean): FactRecord => ({
  'fact:propulsion': 'propulsion:power',
  'fact:activity': 'activity:pushing',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 25,
  'fact:composite_unit': composite,
});

/** light id -> how many of it the display shows */
function counts(lights: DisplayLight[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of lights) {
    const id = l.spec.light;
    out[id] = (out[id] ?? 0) + (l.spec.count ?? 1);
  }
  return out;
}

describe('a tow', () => {
  it('a tug towing two barges over 200 m: three masthead lights on the tug, sidelights and a sternlight on each barge', () => {
    const lead = tug(250);
    const group = [bargeFor(lead), bargeFor(lead)];
    const tugDisplay = evaluateSignalsIn(BASE_JURISDICTION, leadRecord(lead, group).facts)
      .displays[0];
    expect(counts(tugDisplay.lights)['light:masthead']).toBe(3);
    const barges = evaluateMembers(BASE_JURISDICTION, lead, group);
    expect(barges).toHaveLength(2);
    for (const b of barges) {
      const c = counts(b.displays[0].lights);
      expect(c['light:sidelights']).toBe(1);
      expect(c['light:sternlight']).toBe(1);
      expect(c['light:masthead']).toBeUndefined();
    }
  });

  it('two masthead lights at or under the threshold', () => {
    const lead = tug(200);
    const tugDisplay = evaluateSignalsIn(BASE_JURISDICTION, lead).displays[0];
    expect(counts(tugDisplay.lights)['light:masthead']).toBe(2);
  });

  it('a barge joins on a line astern of a tug, pushed ahead of a pusher', () => {
    expect(bargeFor(tug(150))['fact:tow_rigidity']).toBe('tow_rigidity:line');
    expect(bargeFor(pusher(false))['fact:tow_rigidity']).toBe(
      'tow_rigidity:pushed_ahead',
    );
    expect(bargeFor(tug(150))['fact:length_m']).toBe(BARGE_LENGTH_M);
    const group = [bargeFor(tug(150))];
    expect(retie(pusher(false), group)[0]['fact:tow_rigidity']).toBe(
      'tow_rigidity:pushed_ahead',
    );
  });

  it('a vessel that neither tows nor pushes leads no group', () => {
    const lone: FactRecord = { ...tug(150), 'fact:activity': 'activity:none' };
    expect(groupOf(lone, [bargeFor(tug(150))])).toEqual([]);
    expect(evaluateMembers(BASE_JURISDICTION, lone, [bargeFor(tug(150))])).toEqual([]);
  });
});

describe('a pushed group', () => {
  it('each vessel pushed ahead shows her own 24(f)(i) sidelights', () => {
    const lead = pusher(false);
    const [barge] = evaluateMembers(BASE_JURISDICTION, lead, [bargeFor(lead)]);
    expect(barge.displays[0].entries).toContain('rule:24f_i');
  });

  it('a composite unit is lit as one power-driven vessel of the unit length (24(b))', () => {
    const lead = pusher(true);
    const group = [bargeFor(lead)];
    const unit = leadRecord(lead, group);
    expect(unit.facts['fact:length_m']).toBe(25 + BARGE_LENGTH_M);
    expect(unit.lengthM).toBe(25);
    const d = evaluateSignalsIn(BASE_JURISDICTION, unit.facts).displays[0];
    expect(d.entries).toContain('rule:24b');
    // 85 m: two masthead lights under 23(a)(ii), where the 25 m pusher alone
    // would be lit as a pushing vessel under 24(c)
    expect(counts(d.lights)['light:masthead']).toBe(2);
    expect(leadRecord(pusher(false), group).facts).toEqual(pusher(false));
  });

  it('only a vessel pushed ahead is of the unit; one alongside keeps her own lights', () => {
    const lead = pusher(true);
    const ahead = bargeFor(lead);
    const alongside = {
      ...bargeFor(lead),
      'fact:tow_rigidity': 'tow_rigidity:alongside',
    } as FactRecord;
    const group = [ahead, alongside];
    expect(leadRecord(lead, group).facts['fact:length_m']).toBe(25 + BARGE_LENGTH_M);
    const [, own] = evaluateMembers(BASE_JURISDICTION, lead, group);
    expect(counts(own.displays[0].lights)['light:sidelights']).toBe(1);
    expect(own.displays[0].entries).toContain('rule:24f_ii');
  });
});
