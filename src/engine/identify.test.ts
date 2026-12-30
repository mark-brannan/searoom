// Arrangement-aware Identify (#118): order matters, masthead differs from
// all-round, and the matcher reads the same visible lights as the reverse quiz.

import { describe, expect, it } from 'vitest';
import {
  ambiguities,
  candidatePool,
  identifyByAnswers,
  identifyCandidates,
  matchesAnswers,
  matchesSeen,
} from './identify';
import type { Answers, Candidate, SeenLight } from './identify';
import { evaluateSignalsIn } from './evaluate';
import { makeReverse, placedVisibility, visibleLights } from './quiz';
import type { VisibleLight } from './quiz';
import { bearingLabel } from 'nav-wright';
import { isLawfulView } from './unlawful';
import { BASE_JURISDICTION } from '../data/jurisdictions';

const w: SeenLight = { color: 'white', flashing: false };
const r: SeenLight = { color: 'red', flashing: false };

const activities = (cs: Candidate[]) =>
  new Set(cs.map((c) => c.facts['fact:activity']));

describe('identify: vertical order', () => {
  it('white over red is the pilot vessel, not the fishing vessel', () => {
    const cs = identifyCandidates([w, r], undefined, 'vertical');
    expect(activities(cs).has('activity:pilot')).toBe(true);
    // bow-on, an aground vessel's fore anchor light sits over its 30(d) reds
    const afloat = activities(
      cs.filter((c) => c.facts['fact:position'] !== 'position:aground'),
    );
    expect(afloat.has('activity:fishing')).toBe(false);
    expect(afloat.has('activity:trawling')).toBe(false);
  });

  it('red over white is the fishing vessel', () => {
    const a = activities(identifyCandidates([r, w], undefined, 'vertical'));
    expect(a.has('activity:fishing')).toBe(true);
  });

  it('two whites in a vertical line cannot be told from the towing cases', () => {
    const cs = identifyCandidates([w, w], undefined, 'vertical');
    const tows = cs.filter(
      (c) => c.facts['fact:activity'] === 'activity:towing',
    );
    expect(tows.length).toBeGreaterThan(0);
    expect(cs.length).toBeGreaterThan(tows.length);
  });

  it('the free build still ignores order (white + red finds fishing)', () => {
    const a = activities(identifyCandidates([w, r]));
    expect(a.has('activity:fishing')).toBe(true);
  });
});

describe('identify: masthead versus all-round', () => {
  it('one white all-round is an anchored vessel; one white masthead is not', () => {
    const allRound = identifyCandidates([{ ...w, kind: 'all_round' }]);
    const mast = identifyCandidates([{ ...w, kind: 'masthead' }]);
    const anchored = (cs: Candidate[]) =>
      cs.some((c) => c.facts['fact:position'] === 'position:anchored');
    expect(anchored(allRound)).toBe(true);
    expect(anchored(mast)).toBe(false);
  });

  it('an unspecified kind matches both', () => {
    const any = identifyCandidates([w]).length;
    const a = identifyCandidates([{ ...w, kind: 'all_round' }]).length;
    const m = identifyCandidates([{ ...w, kind: 'masthead' }]).length;
    expect(any).toBeGreaterThanOrEqual(Math.max(a, m));
  });
});

describe('identify agrees with the reverse quiz', () => {
  for (let seed = 1; seed <= 10; seed++) {
    it(`seed ${seed}: the quiz scene is among the candidates for what it shows`, () => {
      const q = makeReverse(seed);
      const seen: SeenLight[] = visibleLights(q.facts, q.display, q.theta).map(
        (l) => ({ color: l.color as SeenLight['color'], flashing: l.flashing }),
      );
      const cs = identifyCandidates(seen);
      expect(
        cs.some(
          (c) =>
            c.thetas.includes(q.theta) &&
            c.facts['fact:activity'] === q.facts['fact:activity'] &&
            c.facts['fact:position'] === q.facts['fact:position'],
        ),
      ).toBe(true);
    });
  }
});

describe('identify: a vertical line is one line as seen from the bearing', () => {
  it('two whites in a vertical line are not an anchored vessel seen on the beam', () => {
    const anchoredAtBeam = identifyCandidates(
      [w, w],
      undefined,
      'vertical',
    ).some(
      (c) =>
        c.facts['fact:activity'] === 'activity:none' &&
        c.facts['fact:position'] === 'position:anchored' &&
        c.thetas.includes(90),
    );
    expect(anchoredAtBeam).toBe(false);
  });

  it('fore and aft lights still line up from dead ahead', () => {
    const anchoredAhead = identifyCandidates(
      [w, w],
      undefined,
      'vertical',
    ).some(
      (c) =>
        c.facts['fact:position'] === 'position:anchored' &&
        c.thetas.includes(0),
    );
    expect(anchoredAhead).toBe(true);
  });
});

const g: SeenLight = { color: 'green', flashing: false };
const at = (cs: Candidate[], theta: number) =>
  cs.filter((c) => c.thetas.includes(theta));

describe('identify: a horizontal pair, left to right as seen', () => {
  it('green left of red is a sailing vessel head-on', () => {
    const cs = at(identifyCandidates([g, r], undefined, 'horizontal'), 0);
    expect(
      cs.some((c) => c.facts['fact:propulsion'] === 'propulsion:sail'),
    ).toBe(true);
  });

  it('red left of green, head-on, is only a combined lantern', () => {
    const cs = at(identifyCandidates([r, g], undefined, 'horizontal'), 0);
    expect(cs.length).toBeGreaterThan(0);
    for (const c of cs) {
      expect(c.display.lights.some((l) => l.spec.combined)).toBe(true);
    }
  });

  it('lawful colours in an order no vessel shows find nothing, so the verdict is the order', () => {
    // a power vessel over 50 m head-on shows green, white, white, red; red on
    // the left is shown from no bearing, though the colours are lawful
    const wrong = [r, w, w, g];
    expect(isLawfulView(wrong, BASE_JURISDICTION)).toBe(true);
    expect(identifyCandidates(wrong, undefined, 'horizontal')).toEqual([]);
    expect(
      identifyCandidates([g, w, w, r], undefined, 'horizontal').length,
    ).toBeGreaterThan(0);
  });
});

describe('identify: two masthead lights, order unknown', () => {
  const mast = { ...w, kind: 'masthead' } as const;
  const power60 = (cs: Candidate[]) =>
    at(cs, 90).some(
      (c) =>
        c.facts['fact:propulsion'] === 'propulsion:power' &&
        c.facts['fact:activity'] === 'activity:none' &&
        Number(c.facts['fact:length_m']) >= 50,
    );

  it('two masthead lights on the beam, nothing said of fore and aft, is a power vessel over 50 m', () => {
    // the observer sees only colour, flashing and placement; the app infers
    // which of the two is forward
    const cs = identifyCandidates([mast, mast, g]);
    expect(power60(cs)).toBe(true);
  });
});

describe("identify: the what's-at-the-masthead questions", () => {
  const ask = (a: Partial<Answers>) =>
    activities(
      identifyByAnswers({ masthead: [], sidelights: 'none', others: [], ...a }),
    );

  it('white over red at the masthead, both sidelights, is the pilot vessel', () => {
    const a = ask({ masthead: [w, r], sidelights: 'both' });
    expect(a.has('activity:pilot')).toBe(true);
    expect(a.has('activity:fishing')).toBe(false);
  });

  it('red over white at the masthead, both sidelights, is fishing', () => {
    const a = ask({ masthead: [r, w], sidelights: 'both' });
    expect(a.has('activity:fishing')).toBe(true);
    expect(a.has('activity:pilot')).toBe(false);
  });

  it('one white all-round and nothing else is the anchored vessel', () => {
    const cs = identifyByAnswers({
      masthead: [],
      sidelights: 'none',
      others: [w],
    });
    expect(
      cs.some((c) => c.facts['fact:position'] === 'position:anchored'),
    ).toBe(true);
  });

  it('a masthead white, both sidelights and another white is a power vessel of 50 m or more', () => {
    const cs = identifyByAnswers({
      masthead: [w],
      sidelights: 'both',
      others: [w],
    });
    expect(
      cs.some(
        (c) =>
          c.facts['fact:propulsion'] === 'propulsion:power' &&
          c.facts['fact:activity'] === 'activity:none' &&
          Number(c.facts['fact:length_m']) >= 50,
      ),
    ).toBe(true);
  });

  it('a combined lantern answers as red and green sidelights', () => {
    const cs = identifyByAnswers({
      masthead: [],
      sidelights: 'both',
      others: [w],
    });
    expect(
      cs.some((c) => JSON.stringify(c.display).includes('light:sidelights')),
    ).toBe(true);
  });

  it('the whole foremast line finds a vessel whose aft masthead light stands among it in height', () => {
    // on the beam of a 60 m vessel the aft masthead light is between the
    // foremast's lights in height, but on another mast
    const diving = ask({
      masthead: [w, r, w, r],
      sidelights: 'green',
      others: [w, r, g, r, g],
    });
    expect(diving.has('activity:diving')).toBe(true);
    const mines = ask({
      masthead: [w, g],
      sidelights: 'green',
      others: [w, g, g],
    });
    expect(mines.has('activity:mine')).toBe(true);
  });

  it('a stern light under a mast further forward is not at the masthead', () => {
    // a fishing vessel from abaft the beam: red over white, and a stern light
    const fishing = (a: Partial<Answers>) => ask(a).has('activity:fishing');
    expect(fishing({ masthead: [r, w], others: [w] })).toBe(true);
    expect(fishing({ masthead: [w], others: [r, w] })).toBe(false);
  });

  it('every vessel is reached by the whole line on any of her masts', () => {
    const asSeen = (v: VisibleLight): SeenLight => ({
      color: v.color as SeenLight['color'],
      flashing: v.flashing,
    });
    const lost: string[] = [];
    let asked = 0;
    for (const facts of candidatePool(BASE_JURISDICTION)) {
      for (const display of evaluateSignalsIn(BASE_JURISDICTION, facts)
        .displays) {
        const visibleAt = placedVisibility(facts, display);
        // off the bow, abeam and off the quarter, where the masts stand apart
        for (const theta of [45, 90, 135, 225, 270, 315]) {
          const visible = visibleAt(theta);
          const isSide = (v: VisibleLight) =>
            v.lightId.startsWith('light:sidelight');
          const side = visible.filter(isSide).map((v) => v.color);
          const sidelights =
            side.length === 2 ? 'both' : ((side[0] ?? 'none') as 'red');
          const rest = visible.filter((v) => !isSide(v));
          const atMast = rest.filter(
            (v) =>
              v.centreline &&
              !['light:sternlight', 'light:towing'].includes(v.lightId),
          );
          for (const along of new Set(atMast.map((v) => v.along))) {
            const line = atMast
              .filter((v) => v.along === along)
              .sort((a, b) => b.z - a.z);
            const answers: Answers = {
              masthead: line.map(asSeen),
              sidelights,
              others: rest.filter((v) => !line.includes(v)).map(asSeen),
            };
            asked++;
            if (
              !matchesAnswers(answers, visible) ||
              !matchesSeen(answers.masthead, visible, 'vertical')
            )
              lost.push(`${JSON.stringify(facts)} from ${theta}`);
          }
        }
      }
    }
    expect(asked).toBeGreaterThan(0);
    expect(lost).toEqual([]);
  });

  it('nothing answered yet is no candidates', () => {
    expect(
      identifyByAnswers({ masthead: [], sidelights: 'none', others: [] }),
    ).toEqual([]);
  });
});

describe('identify: what stays indistinguishable, and why', () => {
  it('two whites in a vertical line: the note names the towing cases beside the others', () => {
    const groups = ambiguities(
      identifyCandidates([w, w], undefined, 'vertical'),
    );
    const withTow = groups.find(
      (gr) =>
        gr.members.some(
          (m) => m.facts['fact:activity'] === 'activity:towing',
        ) &&
        gr.members.some((m) => m.facts['fact:activity'] !== 'activity:towing'),
    );
    expect(withTow).toBeDefined();
    expect(withTow!.differ).toContain('activity');
    // another aspect tells them apart: the sidelights, the towing light
    expect(withTow!.partedFrom.length).toBeGreaterThan(0);
  });

  it('a fact one record leaves unset does not read as a difference', () => {
    const [c] = identifyCandidates([w, r], undefined, 'vertical').filter(
      (m) => m.facts['fact:making_way'] === true,
    );
    const { ['fact:making_way']: _, ...unset } = c.facts;
    expect(ambiguities([c, { ...c, facts: unset }])).toEqual([]);
  });

  it('every group looks alike from each aspect it names', () => {
    const looksAt = (m: Candidate, aspect: string) => {
      const at = placedVisibility(m.facts, m.display);
      return new Set(
        m.thetas
          .filter((t) => bearingLabel(t) === aspect)
          .map((t) =>
            at(t)
              .map((l) => `${l.color}${l.flashing ? '!' : ''}`)
              .sort()
              .join(),
          ),
      );
    };
    let checked = 0;
    for (const seen of [[w, w], [w, r], [r, r]]) {
      for (const arrangement of ['free', 'vertical'] as const) {
        const found = identifyCandidates(seen, undefined, arrangement);
        for (const { members, aspects } of ambiguities(found)) {
          for (const aspect of aspects) {
            const [first, ...rest] = members.map((m) => looksAt(m, aspect));
            const shared = [...first].filter((v) =>
              rest.every((o) => o.has(v)),
            );
            expect(shared.length).toBeGreaterThan(0);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('records that differ only in the time of day are one situation', () => {
    const g: SeenLight = { color: 'green', flashing: false };
    // mine clearance with no time set and by day, lit the same
    const found = identifyCandidates([g, g, g, w, w]);
    expect(found.map((m) => m.facts['fact:time'])).toEqual([
      undefined,
      'time:day',
    ]);
    expect(ambiguities(found)).toEqual([]);
  });

  it('one situation from one aspect is no ambiguity', () => {
    expect(
      ambiguities(
        identifyCandidates([w, r], undefined, 'vertical').slice(0, 1),
      ),
    ).toEqual([]);
  });
});
