// Unlawful displays (#212): every one the quiz shows is unlawful by the
// engine's own account, and every "why" counted right really mends it.

import { describe, expect, it } from 'vitest';
import { identifyCandidates } from './identify';
import type { SeenLight } from './identify';
import { visibleLights } from './quiz';
import { questionFor } from './quizProgress';
import type { ReverseQuestion } from './quiz';
import {
  UNLAWFUL_SHARE,
  explainOrder,
  isLawfulLayout,
  explainUnlawful,
  isLawfulView,
  oneChange,
} from './unlawful';
import { BASE_JURISDICTION } from '../data/jurisdictions';

const J = BASE_JURISDICTION;
const asSeen = (ls: { color: string; flashing: boolean }[]): SeenLight[] =>
  ls.map((l) => ({
    color: l.color as SeenLight['color'],
    flashing: l.flashing,
  }));

const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);
const questions = SEEDS.map(
  (s) => questionFor(s, true, J, 'extreme') as ReverseQuestion,
);
const unlawful = questions.filter((q) => q.unlawful);
const byColour = unlawful.filter((q) => q.unlawful!.reason.kind !== 'place');
const byPlace = unlawful.filter((q) => q.unlawful!.reason.kind === 'place');
const named = (qs: ReverseQuestion[]) =>
  qs.map((q) => [q.fixtureName, q] as const);

describe('judged questions', () => {
  it('about one in five shows an unlawful display', () => {
    const share = unlawful.length / questions.length;
    expect(share).toBeGreaterThan(UNLAWFUL_SHARE - 0.08);
    expect(share).toBeLessThan(UNLAWFUL_SHARE + 0.08);
  });

  it.each(named(byColour))(
    '%s: no lawful vessel in scope shows the scene from any bearing',
    (_, q) => {
      const shown = visibleLights(q.facts, q.unlawful!.shown, q.theta);
      expect(shown.length).toBeGreaterThan(0);
      expect(isLawfulView(shown, J)).toBe(false);
      // Identify, matching independently, finds no candidate either
      expect(identifyCandidates(asSeen(shown), J)).toEqual([]);
    },
  );

  it.each(named(byColour))(
    '%s: one change from the lawful display; the right "why" answers are the kinds that mend it',
    (_, q) => {
      const before = visibleLights(q.facts, q.display, q.theta);
      const after = visibleLights(q.facts, q.unlawful!.shown, q.theta);
      expect(oneChange(before, after)).toEqual(q.unlawful!.reason);
      expect(q.unlawful!.mends).toContain(q.unlawful!.reason.kind);
      const kinds = new Set(explainUnlawful(after, J).map((e) => e.kind));
      expect(new Set(q.unlawful!.mends)).toEqual(kinds);
    },
  );

  it.each(named(byPlace))(
    '%s: the same lights, in an order no lawful vessel shows from any bearing',
    (_, q) => {
      const before = visibleLights(q.facts, q.display, q.theta);
      const after = visibleLights(q.facts, q.unlawful!.shown, q.theta);
      expect(oneChange(before, after)).toBeNull();
      expect(isLawfulView(after, J)).toBe(true);
      expect(isLawfulLayout(after, J)).toBe(false);
      expect(q.unlawful!.mends).toContain('place');
    },
  );

  // Lawful scenes already overlap in projection (sidelights from ahead), so
  // the change must add no overlap of its own, or a light is drawn unseen.
  it.each(named(unlawful))('%s: the change puts no light on top of another', (_, q) => {
    const overlaps = (vs: { across: number; z: number }[]) => {
      const spots = vs.map((v) => `${v.across.toFixed(3)},${v.z.toFixed(3)}`);
      return spots.length - new Set(spots).size;
    };
    const before = visibleLights(q.facts, q.display, q.theta);
    const after = visibleLights(q.facts, q.unlawful!.shown, q.theta);
    expect(overlaps(after)).toBeLessThanOrEqual(overlaps(before));
  });

  it('some questions move a light rather than change one', () => {
    expect(byPlace.length).toBeGreaterThan(0);
  });

  it('a lawful question keeps a scene that Identify can explain', () => {
    for (const q of questions.filter((q) => !q.unlawful)) {
      const shown = visibleLights(q.facts, q.display, q.theta);
      expect(isLawfulView(shown, J)).toBe(true);
    }
  });

  it('the same seed gives the same question', () => {
    expect(questionFor(7, true, J)).toEqual(questionFor(7, true, J));
  });
});

describe('explainOrder', () => {
  const r: SeenLight = { color: 'red', flashing: false };
  const g: SeenLight = { color: 'green', flashing: false };

  it('green over red is red over green the wrong way up', () => {
    const [e, ...rest] = explainOrder([g, r], J, 'vertical');
    expect(rest).toEqual([]);
    expect(e.kind).toBe('place');
    expect(identifyCandidates([r, g], J, 'vertical').length).toBeGreaterThan(0);
  });

  it('says nothing of a lawful order, or of lights in any order', () => {
    expect(explainOrder([r, g], J, 'vertical')).toEqual([]);
    expect(explainOrder([g, r], J, 'free')).toEqual([]);
  });

  it('offers no swap when more than one light is out of place', () => {
    const line = [g, r, g, r];
    expect(identifyCandidates(line, J, 'vertical')).toEqual([]);
    expect(explainOrder(line, J, 'vertical')).toEqual([]);
  });

  it('explains a swap even when the colours are not a lawful whole view', () => {
    const y: SeenLight = { color: 'yellow', flashing: false };
    const fixes = explainOrder([y, r], J, 'vertical');
    expect(fixes).toHaveLength(1);
    expect(fixes[0].kind).toBe('place');
  });

  it('gives no swap for a line one dropped light would mend, so Identify says swap-only', () => {
    const line = [g, r, g];
    expect(identifyCandidates(line, J, 'vertical')).toEqual([]);
    expect(explainOrder(line, J, 'vertical')).toEqual([]);
  });
});

describe('explainUnlawful', () => {
  const w = { color: 'white', flashing: false };
  const r = { color: 'red', flashing: false };
  const g = { color: 'green', flashing: false };

  it('a power vessel head-on is lawful and needs no reason', () => {
    expect(isLawfulView([w, r, g], J)).toBe(true);
    expect(explainUnlawful([w, r, g], J)).toEqual([]);
  });

  it('every reason it gives mends the view into a lawful one', () => {
    const lights = [w, g, g, g, g];
    expect(isLawfulView(lights, J)).toBe(false);
    const reasons = explainUnlawful(lights, J);
    expect(reasons.length).toBeGreaterThan(0);
    for (const e of reasons) {
      const ex = visibleLights(
        e.example.facts,
        e.example.display,
        e.example.theta,
      );
      expect(isLawfulView(ex, J)).toBe(true);
      expect(oneChange(ex, lights)?.kind).toBe(e.kind);
    }
  });
});
