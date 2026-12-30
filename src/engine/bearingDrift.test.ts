import { describe, expect, it } from 'vitest';
import {
  BEARING_PAIRS,
  DRIFTS,
  GAP_MS,
  LOOK_MS,
  MIN_DRIFT_DEG,
  bearingPairs,
  driftOf,
} from './bearingDrift';
import type { Look } from './bearingDrift';
import { ANSWER_MS } from './aspect';
import { JURISDICTIONS } from '../data/jurisdictions';

const drawn = Array.from({ length: 200 }, (_, i) => bearingPairs(i + 1, 'intl')).flat();
const RAD = Math.PI / 180;
/** Her position from own ship at a look, own ship heading north. */
const at = (l: Look) => [
  l.rangeM * Math.sin(l.bearing * RAD),
  l.rangeM * Math.cos(l.bearing * RAD),
];

describe('the bearing step of the aspect trainer', () => {
  it.each([
    [40, 30, 'ahead'],
    [-40, -30, 'ahead'],
    [40, 52, 'aft'],
    [-40, -52, 'aft'],
    [40, 40, 'steady'],
    [40, 44, null],
    [-40, -36, null],
  ])('a bearing from %i to %i off the bow: %s', (a, b, drift) => {
    expect(driftOf(a, b)).toBe(drift);
  });

  it('a drill is reproducible from its seed and asks for every answer', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const pairs = bearingPairs(seed, 'intl');
      expect(pairs).toHaveLength(BEARING_PAIRS);
      expect(new Set(pairs.map((p) => p.drift))).toEqual(new Set(DRIFTS));
    }
    expect(bearingPairs(7, 'intl')).toEqual(bearingPairs(7, 'intl'));
  });

  it.each(JURISDICTIONS.map((j) => j.id))('draws a full drill under %s', (id) => {
    expect(bearingPairs(3, id)).toHaveLength(BEARING_PAIRS);
  });

  it('she closes, stays on her side ahead of the beam, and changes by enough to see', () => {
    for (const { looks: [a, b], drift } of drawn) {
      expect(b.rangeM).toBeLessThan(a.rangeM);
      expect(Math.sign(b.bearing)).toBe(Math.sign(a.bearing));
      for (const l of [a, b]) expect(Math.abs(l.bearing)).toBeLessThan(90);
      const change = Math.abs(b.bearing) - Math.abs(a.bearing);
      if (drift === 'steady') expect(Math.abs(change)).toBeLessThanOrEqual(0.11);
      else expect(Math.sign(change) * (drift === 'aft' ? 1 : -1)).toBe(1);
      if (drift !== 'steady') expect(Math.abs(change)).toBeGreaterThanOrEqual(MIN_DRIFT_DEG - 0.01);
    }
  });

  it('both vessels hold their course: her aspect turns exactly as her bearing does', () => {
    for (const { looks: [a, b] } of drawn) {
      const turned = ((b.theta - a.theta - (b.bearing - a.bearing)) % 360 + 540) % 360 - 180;
      expect(turned).toBeCloseTo(0, 6);
    }
  });

  it('run on, a steady bearing ends in collision and a drawing one does not', () => {
    for (const { looks: [a, b], drift } of drawn) {
      // the closest she comes on the straight line through both looks
      const [[x1, y1], [x2, y2]] = [at(a), at(b)] as [[number, number], [number, number]];
      const cpa = Math.abs(x1 * y2 - x2 * y1) / Math.hypot(x2 - x1, y2 - y1);
      if (drift === 'steady') expect(cpa).toBeLessThan(60);
      else expect(cpa).toBeGreaterThan(100);
    }
  });

  it('draws no vessel that is stopped or in tow', () => {
    for (const p of drawn) {
      expect(p.facts['fact:making_way']).not.toBe(false);
      expect(p.facts['fact:activity']).not.toBe('activity:being_towed');
    }
  });

  it('a drill fits in under a minute, even unanswered', () => {
    expect(BEARING_PAIRS * (2 * LOOK_MS + GAP_MS + ANSWER_MS)).toBeLessThan(60_000);
  });
});
