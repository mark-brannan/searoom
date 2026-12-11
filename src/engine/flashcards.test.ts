import { describe, expect, it } from 'vitest';
import { buildDeck, filterDeck, ruleOf, situationKey } from './flashcards';
import type { ScenarioCard } from './flashcards';
import {
  BOXES,
  INTERVAL_DAYS,
  dueQueue,
  grade,
  loadBoxes,
  saveBoxes,
} from '../state/leitner';

describe('flashcard deck', () => {
  const deck = buildDeck('intl');
  it('has two cards per scenario with unique stable ids and a cite', () => {
    expect(deck.length).toBeGreaterThan(20);
    expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
    expect(deck.every((c) => c.cite)).toBe(true);
    const scenarios = deck.filter((c): c is ScenarioCard => c.kind === 'scenario');
    expect(scenarios.every((c) => c.display.lights.length > 0)).toBe(true);
    expect(buildDeck('intl').map((c) => c.id)).toEqual(deck.map((c) => c.id));
  });
  it('filters by rule and by vessel family', () => {
    const rule = deck[0].rule;
    expect(filterDeck(deck, { rule }).every((c) => c.rule === rule)).toBe(true);
    expect(filterDeck(deck, { family: 'sail' }).every((c) => c.family === 'sail')).toBe(true);
    expect(ruleOf('Rule 23(a)(i)')).toBe('23');
  });

  it('keeps the scene and cite cards under the ids the boxes already hold', () => {
    const ids = deck.filter((c) => c.kind === 'scenario').map((c) => c.id);
    expect(ids.some((id) => id.endsWith('|scene-to-cite'))).toBe(true);
    expect(ids.some((id) => id.endsWith('|cite-to-scene'))).toBe(true);
  });

  it('asks a prose situation only where the words say it all', () => {
    const situations = deck.filter((c) => c.direction === 'situation-to-scene');
    expect(situations.length).toBeGreaterThan(8);
    const keys = situations.map((c) => situationKey((c as ScenarioCard).facts));
    expect(keys.every((k) => k !== null)).toBe(true);
    // no two situations read alike, so each has one right answer
    expect(new Set(keys).size).toBe(keys.length);
    // a record with a fact the prose never names is left out
    expect(situationKey({ 'fact:propulsion': 'propulsion:power', 'fact:seaplane': true })).toBeNull();
  });

  it('holds a card per Rule 21 light definition, each with an arc to draw', () => {
    const defs = deck.filter((c) => c.kind === 'definition');
    const ids = defs.map((c) => c.id);
    expect(ids).toContain('light:masthead|definition-to-term');
    expect(ids).toContain('light:sidelight_port|definition-to-term');
    // the composite sidelights are their two components; a torch is no Rule 21 light
    expect(ids).not.toContain('light:sidelights|definition-to-term');
    expect(ids).not.toContain('light:torch|definition-to-term');
    for (const c of defs) {
      expect(c.kind === 'definition' && c.definition.arcDeg).toBeGreaterThan(0);
      expect(c.rule).toBe('21');
      expect(c.family).toBe('');
    }
    const mast = defs.find((c) => c.id.startsWith('light:masthead'));
    expect(mast?.kind === 'definition' && mast.definition).toMatchObject({
      color: 'white',
      arcDeg: 225,
      arc: { from: 247.5, to: 112.5 },
    });
  });
});

describe('flashcard jurisdictions', () => {
  it('leaves a light another jurisdiction defines out of the base deck', () => {
    const special = 'light:special_flashing|definition-to-term';
    expect(buildDeck('intl').map((c) => c.id)).not.toContain(special);
    const inland = buildDeck('us/inland');
    const card = inland.find((c) => c.id === special);
    expect(card?.kind === 'definition' && card.definition.flashes).toEqual({ min: 50, max: 70 });
  });

  it('gives each jurisdiction its own deck, sharing the base scenarios', () => {
    const intl = new Set(buildDeck('intl').map((c) => c.id));
    const inland = new Set(buildDeck('us/inland').map((c) => c.id));
    expect([...inland].some((id) => !intl.has(id))).toBe(true);
    expect([...intl].filter((id) => inland.has(id)).length).toBeGreaterThan(20);
  });
});

describe('Leitner boxes', () => {
  it('promotes on right, drops to box 1 on wrong, spaces by box', () => {
    let b = grade({}, 'a', true, 100);
    expect(b.a).toEqual({ box: 2, due: 100 + INTERVAL_DAYS[1] });
    for (let i = 0; i < 9; i++) b = grade(b, 'a', true, 100);
    expect(b.a.box).toBe(BOXES);
    b = grade(b, 'a', false, 100);
    expect(b.a).toEqual({ box: 1, due: 101 });
  });
  it('queues unseen and due cards, lowest box first', () => {
    const boxes = { a: { box: 3, due: 100 }, b: { box: 2, due: 200 } };
    const q = dueQueue([{ id: 'a' }, { id: 'b' }, { id: 'c' }], boxes, 100);
    expect(q.map((c) => c.id)).toEqual(['c', 'a']);
  });
  it('round-trips through storage and survives storage that throws', () => {
    const mem = new Map<string, string>();
    const ok = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    saveBoxes({ a: { box: 4, due: 9 } }, ok);
    expect(loadBoxes(ok)).toEqual({ a: { box: 4, due: 9 } });
    const bad = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadBoxes(bad)).toEqual({});
    expect(() => saveBoxes({}, bad)).not.toThrow();
    mem.set('searoom.flashcards.v1', '{"a":{"box":99,"due":1},"b":"x"}');
    expect(loadBoxes(ok)).toEqual({});
  });
});
