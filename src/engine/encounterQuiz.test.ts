// The encounter quiz (searoom#130), against its done-when: fifty seeded
// questions replay, each answer worked out again from the pair itself by
// evaluateCircumstances, and twenty checked by hand against the rule text.
import { describe, expect, it } from 'vitest';
import type { CircumstancesEvaluation } from 'colregs-engine';
import { DEFAULT_CORPUS_ID, corpusById } from '../data/corpusText';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { deserialize, serialize, stateWith } from '../state/urlState';
import { citeOf } from './encounter';
import {
  BEARING_SECTORS,
  ENCOUNTER_KINDS,
  citesOf,
  makeEncounterQuestion,
  optionId,
  sightedVerdicts,
  steadySpeed,
} from './encounterQuiz';
import type { ActionId, EncounterKind, EncounterQuestion } from './encounterQuiz';
import fixturesJson from './encounterQuiz.fixtures.json';
import { evaluateCircumstancesIn, evaluateSignalsIn } from './evaluate';
import { visibleSignature } from './quiz';
import { ship, yacht } from '../data/encounterPresets';
import type { Situation } from './situation';

interface Fixture {
  kind: EncounterKind;
  seed: number;
  stage?: string;
  answer: string;
  options: string[];
  encounter: string;
}
const fixtures = fixturesJson as Fixture[];

const situationIn = (hash: string): Situation => deserialize(hash).encounters.situation;
const link = (situation: Situation) =>
  serialize(stateWith({ mode: 'encounters', encounters: { situation, direct: [] } }));

/** Own ship's part in the encounter and the Rule that gives it, read from the
 * evaluation alone: none of the quiz's own code. */
function partIn(ev: CircumstancesEvaluation, s: Situation): { rule: string; part: string } {
  if (s.pair!.geo!['geo:in_sight'] === false) return { rule: '19', part: 'each' };
  if (ev.situation === 'situation:head-on') return { rule: '14', part: 'each' };
  const role = ev.roles.self.find((r) => /give-way|stand-on/.test(r.role))!;
  return { rule: citeOf(role.by).split('(')[0]!, part: role.role.slice('role:'.length) };
}
const RULE: Record<string, string> = {
  sail: '12',
  overtaking: '13',
  'head-on': '14',
  crossing: '15',
  between: '18',
  restricted: '19',
};
/** What an action question may ask at each part, and its one right answer. */
const RIGHT_AT: Record<string, [part: string, answer: RegExp]> = {
  giveWay: ['give-way', /^(astern|clear)\.(port|starboard)$/],
  headOn: ['each', /^portToPort$/],
  restricted: ['each', /^turn\.(port|starboard)$/],
  early: ['stand-on', /^hold$/],
  mayAct: ['stand-on', /^toPort$/],
  mustAct: ['stand-on', /^bestAid$/],
};

describe('fifty seeded encounter questions', () => {
  it('are fifty, of every kind', () => {
    expect(fixtures).toHaveLength(50);
    expect(new Set(fixtures.map((f) => f.kind))).toEqual(new Set(ENCOUNTER_KINDS));
  });

  it.each(fixtures.map((f) => [`${f.kind} ${f.seed}`, f] as const))('%s replays', (_, f) => {
    const q = makeEncounterQuestion(f.kind, f.seed);
    expect(q.options.map((_, i) => optionId(q, i))).toEqual(f.options);
    expect(optionId(q, q.answerIndex)).toBe(f.answer);
    expect(link(q.situation)).toBe(f.encounter);
  });

  it.each(fixtures.map((f) => [`${f.kind} ${f.seed}`, f] as const))(
    '%s: the engine gives that answer',
    (_, f) => {
      const s = situationIn(f.encounter);
      const { rule, part } = partIn(evaluateCircumstancesIn(BASE_JURISDICTION, s), s);
      if (f.kind === 'action') {
        const [asked, answer] = RIGHT_AT[f.stage!]!;
        expect(part).toBe(asked);
        expect(f.answer).toMatch(answer);
        return;
      }
      const idOf = (o: string) => o.split('.').slice(-2) as [string, string];
      const [type, role] = idOf(f.answer);
      expect([RULE[type], role]).toEqual([rule, part]);
      if (f.kind === 'verdict')
        // no other option names both the Rule and the part
        expect(
          f.options.filter((o) => RULE[idOf(o)[0]] === rule && idOf(o)[1] === part),
        ).toEqual([f.answer]);
    },
  );
});

describe('every question', () => {
  const many = ENCOUNTER_KINDS.flatMap((kind) =>
    Array.from({ length: 80 }, (_, i) => makeEncounterQuestion(kind, 1000 + i)),
  );

  it('has four options, no two alike, and the same ones from the same seed', () => {
    for (const q of many) {
      const ids = q.options.map((_, i) => optionId(q, i));
      expect(new Set(ids).size, `${q.kind} ${q.seed}`).toBe(4);
      const again = makeEncounterQuestion(q.kind, q.seed);
      expect(again.options.map((_, i) => optionId(again, i))).toEqual(ids);
    }
  });

  it('puts the right answer in each place', () => {
    for (const kind of ENCOUNTER_KINDS)
      expect(new Set(many.filter((q) => q.kind === kind).map((q) => q.answerIndex)).size).toBe(4);
  });

  it('is on a steady bearing, closing', () => {
    for (const q of many) {
      const { self, other } = q.situation;
      const own = self.geo!['geo:rel_bearing_deg']!;
      const hers = other!.geo!['geo:rel_bearing_deg']!;
      const across = (deg: number, kn: number) => Math.sin((deg * Math.PI) / 180) * kn;
      const drift = across(own, self.kin!['kin:sog_kn']!) + across(hers, other!.kin!['kin:sog_kn']!);
      expect(Math.abs(drift), `${q.kind} ${q.seed}`).toBeLessThan(0.1);
    }
  });

  it('that shows lights has no wrong vessel that would show them too', () => {
    for (const q of many) {
      if (q.kind !== 'sighting') continue;
      const { display, options, answerIndex, theta } = q;
      const shown = visibleSignature(q.situation.other!.fact, display, theta);
      const answer = options[answerIndex]!;
      options.forEach((o, i) => {
        if (i === answerIndex) return;
        const alike = evaluateSignalsIn(BASE_JURISDICTION, o.facts).displays.some(
          (d) => visibleSignature(o.facts, d, o.theta) === shown,
        );
        // the vessel shown stands among the wrong options only with the other part
        if (alike)
          expect([o.facts, o.theta, o.verdict.role !== answer.verdict.role]).toEqual([
            answer.facts,
            theta,
            true,
          ]);
      });
    }
  });

  it('about action has one option of its kind: the rest are all contrary, or all allowed', () => {
    for (const q of many) {
      if (q.kind !== 'action') continue;
      const answer = q.options[q.answerIndex]!;
      expect(answer.lawful).toBe(q.stage !== 'mayAct');
      expect(q.options.filter((o) => o.lawful === answer.lawful)).toEqual([answer]);
    }
  });
});

// ---------------------------------------------------------------------------
const { paragraphs } = corpusById(DEFAULT_CORPUS_ID)!;

describe('conduct called contrary, against the words that say so', () => {
  const AGAINST: Partial<Record<ActionId, [cite: string, words: string][]>> = {
    ahead: [['15(a)', 'avoid crossing ahead of the other vessel']],
    hold: [
      ['16', 'take early and substantial action to keep well clear'],
      ['17(b)', 'she shall take such action as will best aid to avoid collision'],
    ],
    signal: [
      ['16', 'take early and substantial action to keep well clear'],
      ['17(b)', 'she shall take such action as will best aid to avoid collision'],
    ],
    leaveIt: [['17(b)', 'collision cannot be avoided by the action of the give-way vessel alone']],
    small: [['8(b)', 'a succession of small alterations of course and/or speed should be avoided']],
    pastBeam: [['13(d)', 'shall not make the overtaking vessel a crossing vessel']],
    early: [['17(a)(i)', 'shall keep her course and speed']],
    slacken: [['17(a)(i)', 'shall keep her course and speed']],
    toPort: [['17(c)', 'not alter course to port for a vessel on her own port side']],
    starboardToStarboard: [['14(a)', 'each shall pass on the port side of the other']],
    eachHold: [['14(a)', 'each shall alter her course to starboard']],
    turn: [
      ['19(d)(i)', 'An alteration of course to port for a vessel forward of the beam'],
      ['19(d)(ii)', 'toward a vessel abeam or abaft the beam'],
    ],
    asInSight: [['19(d)', 'she shall take avoiding action in ample time']],
  };

  it('each has the words it is contrary to', () => {
    for (const grounds of Object.values(AGAINST))
      for (const [cite, words] of grounds) expect(paragraphs[cite]?.text, cite).toContain(words);
  });

  it('and every contrary option cites one of its grounds', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const q = makeEncounterQuestion('action', seed);
      if (q.kind !== 'action') continue;
      for (const o of q.options)
        if (!o.lawful)
          expect(
            o.cites.every((c) => AGAINST[o.id]?.some(([cite]) => cite === c)),
            `${o.id} cites ${o.cites.join(', ')}`,
          ).toBe(true);
    }
  });
});

/** Read by hand against the paragraph each answer rests on: the question by
 * kind and seed, its answer, and the words that settle it. */
const HAND_CHECKED: [EncounterKind, number, answer: string, [cite: string, words: string][]][] = [
  ['verdict', 1, 'sail.stand-on', [['12(a)(ii)', 'when both have the wind on the same side, the vessel which is to windward shall keep out of the way']]],
  ['verdict', 2, 'crossing.stand-on', [['15(a)', 'the vessel which has the other on her own starboard side shall keep out of the way']]],
  ['verdict', 4, 'overtaking.give-way', [['13(b)', 'more than 22.5 degrees abaft her beam'], ['13(a)', 'any vessel overtaking any other shall keep out of the way']]],
  ['verdict', 7, 'between.stand-on', [['18(a)', 'A power-driven vessel underway shall keep out of the way of'], ['18(a)(iv)', 'a sailing vessel']]],
  ['verdict', 9, 'overtaking.stand-on', [['13(b)', 'more than 22.5 degrees abaft her beam'], ['17(a)(i)', 'the other shall keep her course and speed']]],
  ['verdict', 11, 'head-on.each', [['14(a)', 'each shall alter her course to starboard']]],
  ['verdict', 12, 'restricted.each', [['11', 'vessels in sight of one another'], ['19(a)', 'vessels not in sight of one another']]],
  ['sighting', 1, 'none.60@314.crossing.give-way', [['15(a)', 'the vessel which has the other on her own starboard side shall keep out of the way']]],
  ['sighting', 2, 'none.30@317.overtaking.stand-on', [['13(b)', 'more than 22.5 degrees abaft her beam'], ['17(a)(i)', 'the other shall keep her course and speed']]],
  ['sighting', 6, 'nuc.30@273.between.give-way', [['27(a)', 'two all-round red lights in a vertical line'], ['18(a)(i)', 'a vessel not under command']]],
  ['sighting', 8, 'none.15@0.head-on.each', [['14(b)', 'both sidelights']]],
  ['sighting', 14, 'ram.60@310.between.give-way', [['18(b)', 'A sailing vessel underway shall keep out of the way of'], ['18(b)(ii)', 'a vessel restricted in her ability to maneuver']]],
  ['sighting', 15, 'none.60@149.overtaking.give-way', [['13(b)', 'she would be able to see only the sternlight of that vessel'], ['13(a)', 'any vessel overtaking any other shall keep out of the way']]],
  ['action', 1, 'astern.starboard', [['16', 'take early and substantial action to keep well clear'], ['15(a)', 'avoid crossing ahead of the other vessel']]],
  ['action', 3, 'clear.starboard', [['12(a)(ii)', 'the vessel which is to windward shall keep out of the way'], ['16', 'take early and substantial action to keep well clear']]],
  ['action', 4, 'turn.starboard', [['19(d)', 'she shall take avoiding action in ample time'], ['19(d)(i)', 'An alteration of course to port for a vessel forward of the beam']]],
  ['action', 7, 'clear.starboard', [['13(d)', 'shall not make the overtaking vessel a crossing vessel'], ['16', 'take early and substantial action to keep well clear']]],
  ['action', 9, 'toPort', [['17(c)', 'not alter course to port for a vessel on her own port side']]],
  ['action', 10, 'bestAid', [['17(b)', 'she shall take such action as will best aid to avoid collision']]],
  ['action', 16, 'clear.starboard', [['18(b)', 'A sailing vessel underway shall keep out of the way of'], ['18(b)(i)', 'a vessel not under command']]],
];

describe('twenty questions checked by hand against the rule text', () => {
  it('are twenty', () => expect(HAND_CHECKED).toHaveLength(20));

  const textOf = (cite: string) =>
    Object.entries(paragraphs)
      .filter(([c]) => c === cite || c.startsWith(`${cite}(`))
      .map(([, p]) => p.text)
      .join(' ');

  it.each(HAND_CHECKED)('%s %i: %s', (kind, seed, answer, grounds) => {
    const q: EncounterQuestion = makeEncounterQuestion(kind, seed);
    expect(optionId(q, q.answerIndex)).toBe(answer);
    for (const [cite, words] of grounds) expect(textOf(cite), cite).toContain(words);
    // what the player is shown is where those words are
    const shown = citesOf(q);
    expect(grounds.some(([cite]) => shown.some((c) => c.startsWith(cite)))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('the speed that holds a bearing steady', () => {
  it('is equal for two vessels as far off each other’s bow', () => {
    expect(steadySpeed(45, 315, 10)).toBeCloseTo(10);
  });
  it('is none when both would cross the line the same way, or draw apart', () => {
    expect(steadySpeed(45, 45, 10)).toBeNull();
    expect(steadySpeed(150, 200, 10)).toBeNull();
  });
  it('is none on parallel courses, which never close', () => {
    for (let b = 95; b < 180; b += 5) expect(steadySpeed(b, b + 180, 8), `${b}`).toBeNull();
  });
});

describe('Identify’s third step: a vessel seen, on a steady bearing', () => {
  const parts = (...args: Parameters<typeof sightedVerdicts>) =>
    sightedVerdicts(...args).map((v) =>
      typeof v.verdict === 'string' ? v.verdict : `${v.verdict.cite} ${v.verdict.role}`,
    );

  it('a power-driven vessel showing red on the starboard bow: own ship gives way', () => {
    expect(parts(ship(60), [315], 'starboard-bow', 'power')).toEqual(['15(a) give-way']);
  });
  it('the same vessel from a sailing vessel: own ship stands on', () => {
    expect(parts(ship(60), [315], 'starboard-bow', 'sail')).toEqual(['18(a)(iv) stand-on']);
  });
  it('showing green there, her bearing would change', () => {
    expect(parts(ship(60), [45], 'starboard-bow', 'power')).toEqual([]);
  });
  it('coming up from astern: own ship is overtaken, and stands on', () => {
    expect(parts(ship(60), [0], 'astern', 'power')).toEqual(['13(a) stand-on']);
  });
  it('on one bearing name, never two parts: the sectors split at 13(b)’s line', () => {
    expect(parts(ship(60), [315], 'starboard-beam', 'power')).toEqual(['15(a) give-way']);
    expect(parts(ship(60), [315], 'starboard-quarter', 'power')).toEqual(['13(a) stand-on']);
    // lights seen from all round, a vessel making way and one stopped
    const round = Array.from({ length: 72 }, (_, i) => i * 5);
    const stopped = ship(60, { 'fact:making_way': false });
    for (const facts of [ship(60), stopped, yacht])
      for (const sector of Object.keys(BEARING_SECTORS) as (keyof typeof BEARING_SECTORS)[])
        for (const own of ['power', 'sail'] as const) {
          const from = sightedVerdicts(facts, round, sector, own).flatMap((v) => v.thetas);
          expect(new Set(from).size, `${sector}, own ship under ${own}`).toBe(from.length);
        }
  });
  it('a stopped vessel holds a steady bearing from right ahead alone', () => {
    const stopped = ship(60, { 'fact:activity': 'activity:nuc', 'fact:making_way': false });
    expect(parts(stopped, [90], 'ahead', 'power')).toEqual(['18(a)(i) give-way']);
    expect(parts(stopped, [90], 'starboard-bow', 'power')).toEqual([]);
  });
  it('two sailing vessels: the wind decides', () => {
    expect(parts(yacht, [315], 'starboard-bow', 'sail')).toEqual(['wind']);
  });
  it('each verdict comes with a pair the engine gives it on', () => {
    for (const sector of Object.keys(BEARING_SECTORS) as (keyof typeof BEARING_SECTORS)[])
      for (const v of sightedVerdicts(ship(60), [0, 45, 90, 135, 180, 225, 270, 315], sector, 'power')) {
        if (typeof v.verdict === 'string') continue;
        const ev = evaluateCircumstancesIn(BASE_JURISDICTION, v.situation);
        expect(partIn(ev, v.situation).part).toBe(v.verdict.role);
      }
  });
});
