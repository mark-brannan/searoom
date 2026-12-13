// The situation key list is typed against colregs-engine; this holds it to
// colregs' own data/facts.json, key for key and enum value for value, so the
// URL codec carries exactly the schema the data declares.
import { describe, expect, it } from 'vitest';
import factsJson from 'colregs/data/facts.json' with { type: 'json' };
import { SITUATION_KEYS } from './situation';

type Spec = Record<string, { type?: string; values?: string[] }>;
const situation = (factsJson as unknown as { situation: Record<string, Spec & Record<string, Spec>> })
  .situation;

const declared = (block: Spec, prefix: string) =>
  Object.entries(block)
    .filter(([k]) => k.startsWith(`${prefix}:`))
    .map(([key, v]) => ({ key, kind: v.type, values: v.values }));

const ours = (subject: string, cls: string) =>
  SITUATION_KEYS.filter((k) => k.subject === subject && k.cls === cls).map((k) => ({
    key: k.key,
    kind: k.type.kind,
    values: k.type.kind === 'enum' ? [...k.type.values] : undefined,
  }));

describe('situation keys match colregs facts.json', () => {
  const vessel: [string, Spec, string][] = [
    ['kin', situation.kinematics!, 'kin'],
    ['geo', situation.geometry!.directional as Spec, 'geo'],
    ['act', situation.acts!, 'act'],
    ['hist', situation.history!, 'hist'],
  ];
  for (const subject of ['self', 'other'])
    for (const [cls, block, prefix] of vessel)
      it(`${subject} ${cls}`, () => {
        expect(ours(subject, cls)).toEqual(declared(block, prefix));
      });

  it('pair geo', () => {
    expect(ours('pair', 'geo')).toEqual(
      declared(situation.geometry!.symmetric as Spec, 'geo'),
    );
  });
  it('pair env', () => {
    expect(ours('pair', 'env')).toEqual(declared(situation.environment!, 'env'));
  });
});
