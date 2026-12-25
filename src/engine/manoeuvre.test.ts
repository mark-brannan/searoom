// searoom#129's done-when: for each preset, the lawful manoeuvre and the
// prohibited one, each citing its paragraph, and the stand-on stages with
// what each permits. The last block ties every line the app can show to
// words of the paragraph it cites.
import { describe, expect, it } from 'vitest';
import fixturesJson from 'colregs/fixtures/situation-fixtures.json' with { type: 'json' };
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { paragraphsForCite } from '../data/cites';
import { DEFAULT_CORPUS_ID, corpusById } from '../data/corpusText';
import { flashesOf, signalByEntry } from '../data/soundSignals';
import { catalogs } from '../i18n';
import { citeOf, encounterIn } from './encounter';
import {
  INLAND,
  LEAST_ALTERATION_DEG,
  currentStep,
  guidanceFor,
  windFrom,
} from './manoeuvre';
import type { Guidance, Line } from './manoeuvre';
import { withDerived, withTargetHeading } from './situation';
import type { Situation } from './situation';

const J = 'intl';
const preset = (id: string): Situation => ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;
const guide = (s: Situation) => guidanceFor(J, s, encounterIn(J, s)!);
function guided(s: Situation): Guidance {
  const g = guide(s);
  if ('none' in g) throw new Error(`no guidance: ${g.none}`);
  return g;
}
const side = (deg: number) => (deg === 0 ? 'hold' : deg > 0 ? 'starboard' : 'port');
const stepOf = (g: Guidance, cite: string) => g.steps.find((s) => s.cite === cite)!;

describe('each preset: one lawful and one prohibited manoeuvre, each citing its paragraph', () => {
  type Turn = 'hold' | 'starboard' | 'port';
  const cases: [string, 'self' | 'other', [Turn, string[]], [Turn, string[]]][] = [
    ['crossing-starboard', 'self', ['starboard', ['16', '15(a)']], ['port', ['15(a)']]],
    ['crossing-port', 'self', ['hold', ['17(a)(i)', '15(a)']], ['port', ['17(a)(i)']]],
    ['head-on', 'self', ['starboard', ['14(a)']], ['port', ['14(a)']]],
    ['overtaking', 'self', ['port', ['16', '13(a)']], ['hold', ['16', '13(a)']]],
    ['power-sail', 'self', ['starboard', ['16', '18(a)(iv)']], ['hold', ['16', '18(a)(iv)']]],
    ['sail-opposite-tacks', 'self', ['starboard', ['16', '12(a)(i)']], ['hold', ['16', '12(a)(i)']]],
    ['sail-same-tack-windward', 'self', ['starboard', ['16', '12(a)(ii)']], ['hold', ['16', '12(a)(ii)']]],
    ['channel-sail-ship', 'self', ['starboard', ['8(f)(i)', '9(b)']], ['port', ['9(b)']]],
    ['tss-ferry-crossing', 'self', ['hold', ['17(a)(i)', '15(a)']], ['port', ['17(a)(i)']]],
    ['tss-fishing-lane', 'other', ['starboard', ['8(f)(i)', '10(i)']], ['hold', ['10(i)']]],
  ];

  it('covers every preset', () => {
    expect(cases.map(([id]) => id).sort()).toEqual(ENCOUNTER_PRESETS.map((p) => p.id).sort());
  });

  for (const [id, seat, [turn, cites], [barred, against]] of cases) {
    it(`${id}: lawful, ${turn}, under ${cites.join(' and ')}`, () => {
      const g = guided(preset(id));
      const { lawful } = g.steps[0]!;
      expect(g.seat).toBe(seat);
      expect(side(lawful.alterDeg)).toBe(turn);
      expect(lawful.cites).toEqual(cites);
    });

    it(`${id}: prohibited, ${barred}, contrary to ${against.join(' and ')}`, () => {
      const { prohibited } = guided(preset(id)).steps[0]!;
      expect(side(prohibited!.alterDeg)).toBe(barred);
      expect(prohibited!.cites).toEqual(against);
    });
  }
});

describe('the manoeuvre drawn does what its paragraph says', () => {
  it('15(a): the give-way vessel passes astern; the prohibited turn crosses ahead', () => {
    const [step] = guided(preset('crossing-starboard')).steps;
    expect(step!.lawful.ahead).toBe(false);
    expect(step!.prohibited!.ahead).toBe(true);
  });

  it('8(d): a give-way or shall-not-impede manoeuvre opens the passing distance', () => {
    for (const p of ENCOUNTER_PRESETS) {
      const g = guided(p.situation);
      if (g.duty === 'role:stand-on') continue;
      const { lawful, prohibited } = g.steps[0]!;
      const now = p.situation.pair!.geo!['geo:cpa_m']!;
      expect(lawful.cpa!.cpaM, p.id).toBeGreaterThan(now);
      expect(Math.abs(lawful.alterDeg), p.id).toBeGreaterThanOrEqual(LEAST_ALTERATION_DEG);
      if (prohibited!.id !== 'ahead')
        expect(prohibited!.cpa!.cpaM, p.id).toBeLessThan(lawful.cpa!.cpaM);
    }
  });

  it('14(a): both vessels turn to starboard', () => {
    const { lawful } = guided(preset('head-on')).steps[0]!;
    expect(lawful.with).toMatchObject({ seat: 'other', heading: 180 + lawful.alterDeg });
    expect(lawful.with!.alterDeg).toBeGreaterThan(0);
  });

  it('a give-way vessel in a head-on meeting is never drawn turning to port', () => {
    // a power-driven vessel meeting one engaged in fishing: Rule 18 gives way
    const base = preset('head-on');
    const s: Situation = {
      ...base,
      other: { ...base.other!, fact: { ...base.other!.fact, 'fact:activity': 'activity:trawling' } },
    };
    const { lawful } = guided(s).steps[0]!;
    expect(lawful.cites).toEqual(['16', '18(a)(iii)', '14(a)']);
    expect(lawful.alterDeg).toBeGreaterThan(0);
  });

  it('a vessel under sail is not drawn heading into the wind', () => {
    const { lawful } = guided(preset('sail-opposite-tacks')).steps[0]!;
    // the wind is from the north
    expect(Math.min(lawful.heading, 360 - lawful.heading)).toBeGreaterThanOrEqual(45);
  });
});

describe('the stand-on stages, Rule 17', () => {
  for (const id of ['crossing-port', 'tss-ferry-crossing'])
    it(`${id}: shall hold, may act, shall act`, () => {
      const g = guided(preset(id));
      expect(g.duty).toBe('role:stand-on');
      expect(g.steps.map((s) => [s.cite, s.lawful.modality])).toEqual([
        ['17(a)(i)', 'shall'],
        ['17(a)(ii)', 'may'],
        ['17(b)', 'shall'],
      ]);
      // 17(a)(i): course and speed kept, any alteration contrary
      const [hold, may, must] = g.steps;
      expect(hold!.lawful.alterDeg).toBe(0);
      expect(hold!.prohibited!.alterDeg).not.toBe(0);
      // 17(a)(ii): her manoeuvre alone, and 17(c) not to port
      expect(may!.lawful.alterDeg).toBeGreaterThan(0);
      expect(may!.prohibited).toMatchObject({ id: 'toPort', cites: ['17(c)'] });
      expect(may!.prohibited!.alterDeg).toBeLessThan(0);
      // 17(b): holding on is now what is contrary
      expect(must!.lawful.alterDeg).not.toBe(0);
      expect(must!.prohibited).toMatchObject({ alterDeg: 0, cites: ['17(b)'] });
      // the distance drawn is not the one 17(b) speaks of
      expect(must!.lawful.cpa).toBeUndefined();
    });

  it('17(c) bars nothing outside a crossing of power-driven vessels', () => {
    // the sloop's own side of Power meets sail
    const base = preset('power-sail');
    const s = { ...base, self: base.other!, other: base.self };
    const step = stepOf(guided(s), '17(a)(ii)');
    expect(step.prohibited).toBeNull();
    expect(step.notes).toContainEqual({ id: 'noSide', cites: ['17(c)'] });
  });

  it('opens at the stage the engine finds her in', () => {
    const base = preset('crossing-port');
    const at = (s: Situation) => currentStep(guided(s), encounterIn(J, s)!);
    expect(at(base)).toBe('17(a)(i)');
    const turning: Situation = {
      ...base,
      self: { ...base.self, kin: { ...base.self.kin, 'kin:rot_deg_min': 20 } },
    };
    expect(at(turning)).toBe('17(a)(ii)');
  });

  it('a stand-on vessel who also shall not impede keeps that duty (8(f)(ii))', () => {
    // under 20 m, in the lane, with the ship following it on her port side
    const base = preset('tss-ferry-crossing');
    const lane = withDerived(
      withTargetHeading(
        {
          ...base,
          self: { ...base.other!, fact: { ...base.other!.fact, 'fact:length_m': 15 } },
          other: base.self,
        } as Situation,
        0,
      ),
    );
    const s = withDerived({
      ...lane,
      self: {
        ...lane.self,
        kin: { ...lane.self.kin, 'kin:heading_deg': 270 },
        geo: { 'geo:rel_bearing_deg': 315 },
      },
    });
    const g = guided(s);
    expect(encounterIn(J, s)!.evaluation.roles.self.map((r) => r.role).sort()).toEqual([
      'role:shall-not-impede',
      'role:stand-on',
    ]);
    expect(g.steps.map((x) => x.cite)).toEqual(['8(f)(i)', '17(a)(i)', '17(a)(ii)', '17(b)']);
    // so altering early is not called contrary to 17(a)(i)
    expect(stepOf(g, '17(a)(i)').prohibited).toBeNull();
  });
});

describe('Rule 34, by the engine', () => {
  const blasts = (ids: string[]) =>
    ids.flatMap((id) => signalByEntry(id)?.pattern.elements.length ?? []);
  const flashes = (ids: string[]) => ids.flatMap((id) => flashesOf(id) ?? []);

  it('one short blast to starboard, two to port, three astern, five in doubt', () => {
    const starboard = guided(preset('crossing-starboard'));
    expect(blasts(starboard.steps[0]!.lawful.signals)).toEqual([1]);
    expect(flashes(starboard.steps[0]!.lawful.signals)).toEqual([1]);
    expect(blasts(guided(preset('overtaking')).steps[0]!.lawful.signals)).toEqual([2]);
    expect(blasts(starboard.astern)).toEqual([3]);
    expect(blasts(starboard.doubt)).toEqual([5]);
    expect(flashes(starboard.doubt)).toEqual([5]);
  });

  it('34(a) is a power-driven vessel’s: none under sail, but the doubt signal is anyone’s', () => {
    const g = guided(preset('sail-opposite-tacks'));
    expect(g.steps[0]!.lawful.signals).toEqual([]);
    expect(g.astern).toEqual([]);
    expect(g.doubt.map(citeOf)).toContain('34(d)');
  });

  it('keeping course and speed has no signal', () => {
    expect(stepOf(guided(preset('crossing-port')), '17(a)(i)').lawful.signals).toEqual([]);
  });
});

// 33 CFR 83.34: the paragraph, whether three blasts apply, and for each stage
// with a turn the side the other vessel is left on. A pair not listed is not
// two power-driven vessels, and has none.
const INLAND_SIGNALS: Record<string, [string, 0 | 1, ...('port' | 'starboard')[]]> = {
  'crossing-starboard': ['34(a)(i)', 1, 'port'],
  'crossing-port': ['34(a)(i)', 1, 'port', 'port'],
  'head-on': ['34(a)(i)', 1, 'port'],
  overtaking: ['34(c)(i)', 0, 'starboard'],
  'tss-ferry-crossing': ['34(a)(i)', 1, 'port', 'port'],
};

describe('under the Inland Rules', () => {
  for (const { id, situation } of ENCOUNTER_PRESETS)
    it(`${id}: the same manoeuvres, with its own Rule 34 signal`, () => {
      const inland = guidanceFor(INLAND, situation, encounterIn(INLAND, situation)!) as Guidance;
      const intl = guided(situation);
      const drawn = (g: Guidance) =>
        g.steps.map((s) => [s.cite, s.lawful.heading, s.prohibited?.heading]);
      expect(drawn(inland)).toEqual(drawn(intl));
      expect(inland.doubt).toEqual(intl.doubt);
      const [cite, astern, ...turns] = INLAND_SIGNALS[id] ?? [undefined, 0];
      expect(
        inland.steps.flatMap((s) => (s.lawful.intent ? [s.lawful.intent] : [])),
      ).toEqual(turns.map((leaves) => ({ cite, leaves })));
      // one blast for leaving her to port, two to starboard
      for (const { lawful } of inland.steps)
        expect(lawful.signals.map((x) => signalByEntry(x)?.id).filter(Boolean)).toEqual(
          lawful.intent
            ? [lawful.intent.leaves === 'port' ? '34a.starboard' : '34a.port']
            : [],
        );
      expect(inland.astern.map((x) => signalByEntry(x)?.id).filter(Boolean)).toEqual(
        astern ? ['34a.astern'] : [],
      );
    });
});

describe('when there is no guidance, it says why', () => {
  it('a jurisdiction whose paragraphs the lines were not read against', () => {
    const s = preset('crossing-starboard');
    expect(guidanceFor('xx', s, encounterIn(J, s)!)).toEqual({ none: 'jurisdiction' });
  });

  it('no role and no duty', () => {
    const s = preset('crossing-starboard');
    const unseen = { ...s, pair: { geo: { ...s.pair!.geo, 'geo:in_sight': false } } };
    expect(guide(unseen)).toEqual({ none: 'duty' });
  });

  it('no speed, so no track to draw', () => {
    const s = preset('crossing-starboard');
    const { 'kin:sog_kn': _, ...kin } = s.self.kin!;
    expect(guide({ ...s, self: { ...s.self, kin } })).toEqual({ none: 'geometry' });
  });
});

describe('the wind of a Rule 12 encounter, from the side each has it on', () => {
  it('opposite tacks, close-hauled: from the north', () => {
    expect(windFrom(preset('sail-opposite-tacks'))!.fromDeg).toBe(0);
  });

  it('agrees with each vessel’s tack and with who is to windward', () => {
    const { fromDeg } = windFrom(preset('sail-same-tack-windward'))!;
    // on the starboard side of both, own ship heading 300 and the other 315
    for (const h of [300, 315]) expect((fromDeg - h + 360) % 360).toBeLessThan(180);
    // own ship lies to the north-east of her: the wind reaches own ship first
    expect(Math.abs(fromDeg - 45)).toBeLessThan(90);
  });

  it('is not guessed for a power-driven vessel, or tacks no wind allows', () => {
    expect(windFrom(preset('power-sail'))).toBeNull();
    const s = preset('sail-opposite-tacks');
    // one course, and the wind on a different side of each
    const same = { ...s, other: { ...s.other!, kin: { ...s.other!.kin, 'kin:heading_deg': 45 } } };
    expect(windFrom(same)).toBeNull();
  });
});

describe('every colregs situation fixture', () => {
  const { cases } = fixturesJson as unknown as {
    cases: { name: string; status: string; situation: Situation }[];
  };
  const drawn = cases
    .filter((c) => c.status === 'binding')
    .map((c) => ({ name: c.name, g: guide(c.situation) }));

  it('is read without a fault, and cites only paragraphs the skeleton has', () => {
    for (const { name, g } of drawn) {
      if ('none' in g) continue;
      for (const step of g.steps)
        for (const line of [step.lawful, step.prohibited, ...step.notes])
          for (const cite of line?.cites ?? [])
            expect(paragraphsForCite(cite), `${name}: ${line!.id}`).toEqual([cite]);
    }
  });
});

describe('every line rests on words of the paragraph it cites', () => {
  /** line id, the paragraph, and what it says there, in the reference corpus */
  const GROUNDS: Record<string, [cite: string, words: string][]> = {
    headOn: [['14(a)', 'each shall alter her course to starboard so that each shall pass on the port side of the other']],
    headOnPort: [['14(a)', 'each shall alter her course to starboard']],
    headOnDoubt: [['14(c)', 'in any doubt as to whether such a situation exists she shall assume that it does exist and act accordingly']],
    giveWay: [['16', 'shall, so far as possible, take early and substantial action to keep well clear']],
    ahead: [['15(a)', 'shall, if the circumstances of the case admit, avoid crossing ahead of the other vessel']],
    notClear: [['16', 'take early and substantial action to keep well clear']],
    pastAndClear: [
      ['13(d)', 'shall not make the overtaking vessel a crossing vessel'],
      ['13(d)', 'until she is finally past and clear'],
    ],
    apparent: [
      ['8(b)', 'shall, if the circumstances of the case admit, be large enough to be readily apparent to another vessel observing visually or by radar'],
      ['8(b)', 'a succession of small alterations of course and/or speed should be avoided'],
    ],
    alone: [['8(c)', 'If there is sufficient sea room, alteration of course alone may be the most effective action to avoid a close-quarters situation provided that it is made in good time, is substantial and does not result in another close-quarters situation']],
    distance: [
      ['8(d)', 'such as to result in passing at a safe distance'],
      ['8(d)', 'carefully checked until the other vessel is finally past and clear'],
    ],
    speed: [['8(e)', 'If necessary to avoid collision or allow more time to assess the situation, a vessel shall slacken her speed or take all way off by stopping or reversing her means of propulsion']],
    hold: [['17(a)(i)', 'the other shall keep her course and speed']],
    alterEarly: [['17(a)(i)', 'shall keep her course and speed']],
    ownAction: [['17(a)(ii)', 'may, however, take action to avoid collision by her maneuver alone, as soon as it becomes apparent to her that the vessel required to keep out of the way is not taking appropriate action']],
    toPort: [['17(c)', 'shall, if the circumstances of the case admit, not alter course to port for a vessel on her own port side']],
    noSide: [['17(c)', 'A power-driven vessel which takes action in a crossing situation in accordance with Rule 17(a)(ii) to avoid collision with another power-driven vessel']],
    bestAid: [
      ['17(b)', 'so close that collision cannot be avoided by the action of the give-way vessel alone'],
      ['17(b)', 'shall take such action as will best aid to avoid collision'],
    ],
    holdTooLong: [['17(b)', 'she shall take such action']],
    anyAction: [['17(b)', 'such action as will best aid']],
    notRelieved: [['17(d)', 'does not relieve the give-way vessel of her obligation to keep out of the way']],
    doubt: [['34(d)', 'in doubt whether sufficient action is being taken by the other to avoid collision, the vessel in doubt shall immediately indicate such doubt']],
    seaRoom: [['8(f)(i)', 'shall, when required by the circumstances of the case, take early action to allow sufficient sea room for the safe passage of the other vessel']],
    impede: [
      ['9(b)', 'shall not impede the passage'],
      ['9(c)', 'shall not impede the passage'],
      ['10(i)', 'shall not impede the passage'],
      ['10(j)', 'shall not impede the safe passage'],
      ['18(d)(i)', 'avoid impeding the safe passage'],
    ],
    stillBound: [
      ['8(f)(ii)', 'is not relieved of this obligation if approaching the other vessel so as to involve risk of collision'],
      ['8(f)(ii)', 'when taking action, have full regard to the action which may be required by Rules 4-19'],
    ],
    notStandOn: [['8(f)(iii)', 'remains fully obliged to comply with Rules 4-19 when the two vessels are approaching one another so as to involve risk of collision']],
    keepClear: [['18(f)(i)', 'keep well clear of all other vessels and avoid impeding their navigation']],
    notKeepingClear: [['18(f)(i)', 'keep well clear of all other vessels and avoid impeding their navigation']],
  };
  const PREFIX = 'encounters.manoeuvre.line.';

  it('names the ground of every line in the catalog', () => {
    const lines = Object.keys(catalogs.en).filter((k) => k.startsWith(PREFIX));
    expect(lines.map((k) => k.slice(PREFIX.length)).sort()).toEqual(Object.keys(GROUNDS).sort());
  });

  const { paragraphs } = corpusById(DEFAULT_CORPUS_ID)!;
  for (const [id, grounds] of Object.entries(GROUNDS))
    it(`${id}: ${[...new Set(grounds.map(([cite]) => cite))].join(', ')}`, () => {
      for (const [cite, words] of grounds) expect(paragraphs[cite]?.text, cite).toContain(words);
    });

  it('and every line shown cites one of its grounds', () => {
    const { cases } = fixturesJson as unknown as {
      cases: { status: string; situation: Situation }[];
    };
    const situations = [
      ...ENCOUNTER_PRESETS.map((p) => p.situation),
      ...cases.filter((c) => c.status === 'binding').map((c) => c.situation),
    ];
    for (const s of situations) {
      const g = guide(s);
      if ('none' in g) continue;
      const shown: (Line | null)[] = g.steps.flatMap((x) => [x.lawful, x.prohibited, ...x.notes]);
      for (const line of shown)
        if (line)
          expect(
            GROUNDS[line.id]!.some(([cite]) => line.cites.includes(cite)),
            `${line.id} cites ${line.cites.join(', ')}`,
          ).toBe(true);
    }
  });
});
