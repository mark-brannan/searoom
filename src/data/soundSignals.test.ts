import { describe, expect, it } from 'vitest';
import soundsJson from 'colregs/data/sounds.json' with { type: 'json' };
import en from '../i18n/en.json';
import { DURATION_S, patternSignature } from '../audio/signalPattern';
import { applicability, rules } from './colregs';
import { corpusIn, resolveParagraph, DEFAULT_CORPUS_ID } from './corpusText';
import {
  attentionParagraph,
  signalForAction,
  signalById,
  signals,
  signalsByRule,
  signalsFor,
  silentEntries,
  SOUND_OF,
} from './soundSignals';

const catalog = en as Record<string, string>;

describe('the signal table', () => {
  it('gives every signal a unique id', () => {
    expect(new Set(signals.map((s) => s.id)).size).toBe(signals.length);
  });

  it('names a situation in the catalog for every signal', () => {
    for (const s of signals) {
      expect(catalog[`signal.${s.id}.situation`]).toBeTruthy();
    }
  });

  it('cites a paragraph the skeleton carries, under the rule it belongs to', () => {
    const skeleton = rules.skeletons.intl.paragraphs;
    for (const s of signals) {
      expect(skeleton[s.paragraph]).toBeDefined();
      expect(s.paragraph.startsWith(s.rule)).toBe(true);
    }
  });

  it('gives every signal something to sound', () => {
    for (const s of signals) expect(s.pattern.elements.length).toBeGreaterThan(0);
  });

  it('keeps the Rule 34 manoeuvring signals distinguishable by ear', () => {
    const r34 = signals.filter((s) => s.rule === '34');
    const sigs = r34.map((s) => patternSignature(s.pattern));
    expect(new Set(sigs).size).toBe(r34.length);
  });

  // A fog signal sounds on an interval; the two one-off signals in Rule 35 —
  // the anchor warning and the pilot's identity signal — are sounded when the
  // moment calls for one, and carry no interval on purpose.
  it.each([
    '35a',
    '35b',
    '35c',
    '35d',
    '35e',
    '35g',
    '35g.gong',
    '35h',
    '35h.gong',
  ])('repeats %s at a stated interval', (id) => {
    expect(signalById(id)!.pattern.repeatEveryS).toBeGreaterThan(0);
  });

  it.each(['35g.warning', '35k'])(
    'sounds %s once, on the occasion, with no interval',
    (id) => {
      expect(signalById(id)!.pattern.repeatEveryS).toBeUndefined();
    },
  );

  it('has only intl modelled, and says so for other jurisdictions', () => {
    expect(signalsFor('intl').length).toBe(signals.length);
    expect(signalsFor('us/inland')).toEqual([]);
  });

  // The reverse quiz asks "you hear this" and has to name the conditions the
  // signal is sounded under — in sight for Rule 34, in fog for Rule 35.
  it('has a reverse-quiz prompt in the catalog for every category', () => {
    for (const category of new Set(signals.map((s) => s.category))) {
      expect(catalog[`sound.quiz.reverse.prompt.${category}`]).toBeTruthy();
    }
  });

  it('groups by rule without splitting a rule in two', () => {
    const rules = signalsByRule('intl').map((g) => g.rule);
    expect(new Set(rules).size).toBe(rules.length);
  });
});

describe('the signal table is colregs\' Part D data', () => {
  const entries = applicability.entries.filter((e) =>
    ['34', '35', '36'].includes(e.cite.replace(/\(.*$/, '')),
  );
  const sounding = entries.filter((e) =>
    (e.signal ?? []).some((sig) =>
      sig.sequence.every((x) => x.element.startsWith('sound:')),
    ),
  );

  it('reads a signal from every Rule 34 and 35 entry that sounds', () => {
    expect(sounding.length).toBeGreaterThan(10);
    expect(signals.map((s) => s.entry).sort()).toEqual(
      sounding.map((e) => e.id).sort(),
    );
  });

  it('reaches every sound element sounds.json defines', () => {
    const used = new Set(
      entries.flatMap((e) =>
        (e.signal ?? []).flatMap((sig) => sig.sequence.map((x) => x.element)),
      ),
    );
    const soundElements = Object.keys(
      (soundsJson as { elements: Record<string, unknown> }).elements,
    ).filter((k) => k.startsWith('sound:'));
    expect(soundElements.length).toBeGreaterThan(0);
    // the table knows how to sound exactly the elements the data defines
    expect(Object.keys(SOUND_OF).sort()).toEqual([...soundElements].sort());
    for (const el of soundElements) {
      // defined by sounds.json, sequenced by an entry, and sounded by a row
      expect(used.has(el), el).toBe(true);
    }
    const sounded = new Set(
      signals.flatMap((s) => s.pattern.elements.map((x) => x.sound)),
    );
    expect([...sounded].sort()).toEqual(
      ['bell', 'bell_rapid', 'gong_rapid', 'prolonged', 'short'].sort(),
    );
  });

  it('leaves silent only the manoeuvring light, and says which entries', () => {
    const elements = (soundsJson as { elements: Record<string, unknown> })
      .elements;
    const flashes = Object.keys(elements).filter((k) => k.startsWith('flash:'));
    expect(flashes).toEqual(['flash:manoeuvring']);
    for (const id of silentEntries) {
      const e = entries.find((x) => x.id === id)!;
      expect(
        e.signal!.every((sig) =>
          sig.sequence.every((x) => x.element === 'flash:manoeuvring'),
        ),
      ).toBe(true);
    }
    expect(silentEntries.sort()).toEqual([
      'rule:34b:astern',
      'rule:34b:port',
      'rule:34b:starboard',
      'rule:34d:flashes',
    ]);
  });

  it('carries each entry\'s counts, in its order', () => {
    expect(signalById('34c_i.port')!.pattern.elements.map((e) => e.sound)).toEqual(
      ['prolonged', 'prolonged', 'short', 'short'],
    );
    expect(signalById('35b')!.pattern.elements.map((e) => e.sound)).toEqual([
      'prolonged',
      'prolonged',
    ]);
    // 35(h): three strokes, the rapid bell, three strokes
    expect(signalById('35h')!.pattern.elements.map((e) => e.sound)).toEqual([
      'bell',
      'bell',
      'bell',
      'bell_rapid',
      'bell',
      'bell',
      'bell',
    ]);
  });

  it('sounds the sounds at the durations sounds.json states', () => {
    const els = (
      soundsJson as {
        elements: Record<
          string,
          { duration_s?: { about?: number; min?: number; max?: number } }
        >;
      }
    ).elements;
    const played: Record<string, keyof typeof DURATION_S> = {
      'sound:short_blast': 'short',
      'sound:prolonged_blast': 'prolonged',
      'sound:bell_rapid': 'bell_rapid',
      'sound:gong_rapid': 'gong_rapid',
    };
    for (const [el, sound] of Object.entries(played)) {
      const d = els[el].duration_s!;
      if (d.about !== undefined) expect(DURATION_S[sound]).toBe(d.about);
      else {
        expect(DURATION_S[sound]).toBeGreaterThanOrEqual(d.min!);
        expect(DURATION_S[sound]).toBeLessThanOrEqual(d.max!);
      }
    }
  });

  it('puts the paragraph\'s own text beside every signal, quoted from the corpus', () => {
    for (const s of signals) {
      const r = resolveParagraph(s.jurisdiction, s.paragraph, DEFAULT_CORPUS_ID);
      expect(r.shown?.para.text, s.paragraph).toBeTruthy();
      expect(r.shown!.corpus.id).toBe(corpusIn('intl', DEFAULT_CORPUS_ID).id);
    }
  });

  it('quotes Rule 36 too, though it prescribes no pattern', () => {
    const r = resolveParagraph('intl', attentionParagraph.paragraph, DEFAULT_CORPUS_ID);
    expect(r.shown?.para.text).toMatch(/attract the attention/);
    expect(signals.some((s) => s.rule === '36')).toBe(false);
  });
});

describe('the encounter seam', () => {
  it.each([
    ['action:alter_starboard', '34(a)'],
    ['action:alter_port', '34(a)'],
    ['action:astern_propulsion', '34(a)'],
    ['action:doubt', '34(d)'],
  ])('gives %s the signal at Rule %s', (action, paragraph) => {
    expect(signalForAction(action)?.paragraph).toBe(paragraph);
  });

  it('gives back nothing for an action with no signal', () => {
    expect(signalForAction('action:hold_course')).toBeUndefined();
  });

  it('points only at signals that exist', () => {
    for (const action of [
      'action:alter_starboard',
      'action:alter_port',
      'action:astern_propulsion',
      'action:doubt',
      'action:overtake_starboard',
      'action:overtake_port',
    ]) {
      expect(signalById(signalForAction(action)!.id)).toBeDefined();
    }
  });
});
