// A vessel for nav-wright's plan of two (SceneView): Encounters and the
// encounter quiz draw the pair from the same record.

import { selectHull } from 'nav-wright';
import type { SceneVessel } from 'nav-wright';
import { lights as lightCatalog } from '../data/colregs';
import { evaluateSignalsIn } from '../engine/evaluate';
import type { FactRecord } from '../engine/types';
import { placeLights } from '../render/navWright';

/** How far ahead each vessel's course vector reaches: nav-wright's default. */
export const VECTOR_MINUTES = 6;

/** A vessel as the scene draws her: her hull and the lights of her first
 * lawful display, placed on it. Null for a fact record the engine refuses,
 * as a half-built one from the controls can be. */
export function sceneVessel(
  jurisdiction: string,
  facts: FactRecord,
  heading: number,
  speedMps: number | undefined,
): SceneVessel | null {
  try {
    const hull = selectHull(facts);
    const lights = evaluateSignalsIn(jurisdiction, facts).displays[0]?.lights ?? [];
    return {
      hull,
      placed: placeLights(lights, hull.spec, facts, lightCatalog),
      heading,
      speedMps,
    };
  } catch {
    return null;
  }
}
