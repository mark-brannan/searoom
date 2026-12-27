// An after masthead light stands over the lights Annex I lifts, on every
// vessel and with every optional addition switched on (searoom#313).
import { describe, expect, it } from 'vitest';
import { selectHull } from 'nav-wright';
import type { HullSpec, PlacedLight } from 'nav-wright';
import factsJson from 'colregs/data/facts.json';
import { evaluateSignalsIn } from '../engine/evaluate';
import { lights as lightCatalog } from '../data/colregs';
import { placeLights, towGroupFromRecords } from './navWright';
import type { FactRecord } from '../engine/types';

const { axes } = factsJson as unknown as {
  axes: Record<string, { values: string[] }>;
};
const LENGTHS = [5, 10, 12, 15, 19.9, 20, 24, 30, 49, 50, 80, 120, 200, 300];

/** Lights as high as her after masthead light or higher; null without one. */
function overAfter(placed: PlacedLight[], hull: HullSpec) {
  const after = placed.filter(
    (l) => l.lightId === 'light:masthead' && l.fx === hull.aftMastX,
  );
  if (after.length === 0) return null;
  const z = Math.min(...after.map((l) => l.z));
  return placed.filter((l) => !after.includes(l) && l.z >= z);
}

describe('the after masthead light', () => {
  it('stands over every other light, additions on, at any length', () => {
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const jurisdiction of ['intl', 'us/inland'])
      for (const propulsion of axes['fact:propulsion']!.values)
        for (const activity of axes['fact:activity']!.values)
          for (const m of LENGTHS) {
            const facts = {
              'fact:propulsion': propulsion,
              'fact:activity': activity,
              'fact:position': 'position:underway',
              'fact:making_way': true,
              'fact:length_m': m,
            } as FactRecord;
            const evaln = evaluateSignalsIn(jurisdiction, facts);
            const hull = selectHull(facts).spec;
            const added = evaln.optionalAdditions.flatMap((a) => a.lights);
            for (const d of evaln.displays)
              for (const lights of [d.lights, [...d.lights, ...added]]) {
                const over = overAfter(
                  placeLights(lights, hull, facts, lightCatalog),
                  hull,
                );
                if (!over) continue;
                seen.add(activity);
                for (const l of over)
                  wrong.push(
                    `${jurisdiction} ${propulsion} ${activity} ${m} m: ${l.key}`,
                  );
              }
          }
    expect(wrong).toEqual([]);
    for (const a of ['none', 'ram', 'ram_underwater', 'cbd', 'trawling'])
      expect(seen).toContain(`activity:${a}`);
  });

  it('stands over them in the tow profile too', () => {
    const facts: FactRecord = {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:making_way': true,
      'fact:length_m': 15,
    };
    const evaln = evaluateSignalsIn('intl', facts);
    const display = evaln.displays[0]!;
    const lights = [
      ...display.lights,
      ...evaln.optionalAdditions.flatMap((a) => a.lights),
    ];
    const { lead } = towGroupFromRecords(
      { facts, display: { ...display, lights } },
      [],
      { lights: lightCatalog },
    );
    expect(overAfter(lead.placed, lead.hull.spec)).toEqual([]);
  });
});
