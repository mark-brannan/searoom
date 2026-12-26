// The verdict and the elimination read one entry set (searoom#128). The
// engine's circumstances and compliance verbs take no jurisdiction, so the
// app hands them the resolved entries the elimination probes. colregs lays
// nothing over Rules 12 to 18 today; this lays a suppression there, so the
// two halves coming apart fails here and not in the panel.
import { expect, it, vi } from 'vitest';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { eliminate, encounterIn, verdictOf } from './encounter';

vi.mock('../data/colregs', async (original) => {
  const real = await original<typeof import('../data/colregs')>();
  return {
    ...real,
    applicability: {
      ...real.applicability,
      suppressions: [
        ...(real.applicability.suppressions ?? []),
        { jurisdiction: 'us/inland', suppresses: 'rule:18a_iv' },
      ],
    },
  };
});

const { situation } = ENCOUNTER_PRESETS.find((p) => p.id === 'power-sail')!;
const read = (jurisdiction: string) => {
  const { evaluation } = encounterIn(jurisdiction, situation)!;
  const r18 = eliminate(jurisdiction, situation, evaluation).checks.find(
    (c) => c.rule === '18',
  )!;
  return { by: verdictOf(evaluation).by, holds: r18.holds };
};

it('the base: 18(a)(iv) decides, and holds', () => {
  expect(read('intl')).toEqual({ by: 'rule:18a_iv', holds: ['rule:18a_iv'] });
});

it('a jurisdiction that suppresses 18(a)(iv): neither half reads it', () => {
  const { by, holds } = read('us/inland');
  expect(by).not.toBe('rule:18a_iv');
  expect(holds).not.toContain('rule:18a_iv');
});
