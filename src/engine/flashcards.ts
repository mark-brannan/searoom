// Flashcard deck. Scenario cards are generated from the same fixture
// scenarios the quiz draws on: one scenario gives a scene -> cite, a
// cite -> scene and, where a few words say it all, a situation -> scene.
// Light-definition cards come from colregs' Rule 21 light definitions: the
// light described by its colour, character and arc, then named. Ids are
// stable (fixture name or light id + direction) so the Leitner boxes keyed on
// them survive reloads. Pure: no storage, no React.

import { lights } from '../data/colregs';
import { evaluateSignalsIn } from './evaluate';
import { scenarioPoolFor, citeOf } from './quiz';
import type { ScenarioPool } from './quiz';
import type { Display, FactRecord, LightDef } from './types';

// colregs' lights.json is newer than the schema types colregs-engine ships:
// a light may name the one jurisdiction that defines it, and state a range
// of flashes.
type LightRow = LightDef & { jurisdiction?: string; flashes_per_minute_max?: number };

export type ScenarioDirection = 'scene-to-cite' | 'cite-to-scene' | 'situation-to-scene';

interface CardBase {
  /** stable across reloads: `<fixture name or light id>|<direction>` */
  id: string;
  cite: string;
  /** the rule number the cite opens with, e.g. "23" from "Rule 23(a)" */
  rule: string;
  /** fact:propulsion suffix, the vessel family the filter reads; '' for a definition */
  family: string;
}

export interface ScenarioCard extends CardBase {
  kind: 'scenario';
  direction: ScenarioDirection;
  facts: FactRecord;
  display: Display;
}

/** One Rule 21 light definition, as colregs' lights.json states it. */
export interface LightDefinition {
  lightId: string;
  /** the light's own term, e.g. "masthead light" */
  term: string;
  /** null where the citing paragraph fixes the colour */
  color: string | null;
  character: string;
  arcDeg: number | null;
  arc: { from: number; to: number } | null;
  /** flashes a minute, where the definition states them */
  flashes: { min: number; max: number | null } | null;
  placement: string | null;
}

export interface DefinitionCard extends CardBase {
  kind: 'definition';
  direction: 'definition-to-term';
  definition: LightDefinition;
}

export type Card = ScenarioCard | DefinitionCard;
export type CardDirection = Card['direction'];

/** The rule number a cite starts with, or '' when it carries none. */
export function ruleOf(cite: string): string {
  return /(\d+)/.exec(cite)?.[1] ?? '';
}

// The facts a situation's prose names (describeFacts, plus the time of day).
// A record holding any other fact has more to it than the words say, so it
// is no fair prose front.
const SAID = new Set([
  'fact:propulsion',
  'fact:activity',
  'fact:length_m',
  'fact:position',
  'fact:making_way',
  'fact:tow_length_m',
  'fact:gear_extent_m',
  'fact:time',
]);

/**
 * What a situation's prose says, as a locale-free key; null when the record
 * holds a fact the prose would not name. Two records with the same key read
 * the same, so neither makes a fair question.
 */
export function situationKey(facts: FactRecord): string | null {
  const f = facts as Record<string, unknown>;
  if (!Object.keys(f).every((k) => SAID.has(k))) return null;
  return JSON.stringify([
    f['fact:propulsion'],
    f['fact:activity'] === 'activity:none' ? null : f['fact:activity'],
    f['fact:length_m'],
    f['fact:position'],
    f['fact:making_way'] === false,
    f['fact:tow_length_m'],
    Number(f['fact:gear_extent_m']) > 0 ? f['fact:gear_extent_m'] : null,
    f['fact:time'] === 'time:day',
  ]);
}

/**
 * The deck over the fixture scenarios, or over a given pool (one boat's). A
 * boat's deck is her situations alone: the Rule 21 definitions are no
 * situation of hers.
 */
export function buildDeck(jurisdiction: string, pool?: ScenarioPool): Card[] {
  const scenarios: { name: string; facts: FactRecord; display: Display; cite: string }[] = [];
  for (const fixture of pool ?? scenarioPoolFor(jurisdiction)) {
    const display = evaluateSignalsIn(jurisdiction, fixture.facts).displays.find(
      (d) => d.lights.length > 0,
    );
    if (!display) continue;
    const cite = citeOf(jurisdiction, display);
    if (!cite) continue;
    scenarios.push({ name: fixture.name, facts: fixture.facts, display, cite });
  }
  const said = new Map<string, number>();
  for (const s of scenarios) {
    const k = situationKey(s.facts);
    if (k) said.set(k, (said.get(k) ?? 0) + 1);
  }

  const out: Card[] = [];
  for (const s of scenarios) {
    const propulsion = String(
      (s.facts as Record<string, unknown>)['fact:propulsion'] ?? '',
    );
    const key = situationKey(s.facts);
    const directions: ScenarioDirection[] = ['scene-to-cite', 'cite-to-scene'];
    if (key && said.get(key) === 1) directions.push('situation-to-scene');
    for (const direction of directions) {
      out.push({
        kind: 'scenario',
        id: `${s.name}|${direction}`,
        direction,
        facts: s.facts,
        display: s.display,
        cite: s.cite,
        rule: ruleOf(s.cite),
        family: propulsion.slice(propulsion.indexOf(':') + 1),
      });
    }
  }

  if (pool) return out;
  for (const [lightId, def] of Object.entries(lights.lights as Record<string, LightRow>)) {
    // a light another jurisdiction defines is no question under this one
    if (def.jurisdiction && def.jurisdiction !== jurisdiction) continue;
    // a composite is its components, which are cards of their own; a torch or
    // deck lights are no Rule 21 navigation light and have no arc to show
    if (def.composite || !def.rule21) continue;
    out.push({
      kind: 'definition',
      id: `${lightId}|definition-to-term`,
      direction: 'definition-to-term',
      cite: def.cite,
      rule: ruleOf(def.cite),
      family: '',
      definition: {
        lightId,
        term: def.term,
        color: def.color ?? null,
        character: def.character,
        arcDeg: def.arc_deg ?? null,
        arc: def.arc ? { from: def.arc.from_deg, to: def.arc.to_deg } : null,
        flashes:
          def.flashes_per_minute_min == null
            ? null
            : { min: def.flashes_per_minute_min, max: def.flashes_per_minute_max ?? null },
        placement: def.placement ?? null,
      },
    });
  }
  return out;
}

export interface DeckFilter {
  rule?: string;
  family?: string;
}

export function filterDeck(deck: Card[], f: DeckFilter): Card[] {
  return deck.filter(
    (c) => (!f.rule || c.rule === f.rule) && (!f.family || c.family === f.family),
  );
}
