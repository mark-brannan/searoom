// The situation key list is typed against colregs-engine; this holds it to
// colregs' own data/facts.json, key for key and enum value for value, so the
// URL codec carries exactly the schema the data declares.
import { describe, expect, it } from 'vitest';
import factsJson from 'colregs/data/facts.json' with { type: 'json' };
import {
  SITUATION_KEYS,
  derivedValues,
  keyId,
  withDerived,
  withSituationValue,
  withTargetHeading,
} from './situation';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';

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
  it('others, sector by sector', () => {
    const theirs = Object.entries(situation.others as Spec)
      .filter(([k]) => k.startsWith('others:'))
      .map(([key, v]) => ({ key, kind: v.type }));
    const mine = SITUATION_KEYS.filter((k) => k.subject === 'others').map((k) => ({
      key: keyId(k),
      kind: k.type.kind,
    }));
    expect(mine).toEqual(theirs);
  });
});

describe('derived geometry (searoom#95)', () => {
  const crossing = ENCOUNTER_PRESETS.find((p) => p.id === 'crossing-starboard')!.situation;
  const cpaKey = SITUATION_KEYS.find((k) => k.subject === 'pair' && k.key === 'geo:cpa_m')!;
  const posKey = (subject: 'self' | 'other') =>
    SITUATION_KEYS.find((k) => k.subject === subject && k.key === 'kin:position')!;

  it('a preset carries the CPA, TCPA and bearing rate its motion gives', () => {
    const geo = crossing.pair!.geo!;
    // 45° on the bow at 2 nm, both at 12 kn, she heading 270: a steady
    // bearing, collision course
    expect(geo['geo:cpa_m']).toBe(0);
    expect(geo['geo:bearing_change_deg_min']).toBe(0);
    expect(geo['geo:tcpa_s']).toBe(Math.round((2 * 1852) / (12 * 1852 / 3600) / Math.SQRT2));
  });

  it('turning her updates the CPA and the bearing rate, live', () => {
    const turned = withDerived(withTargetHeading(crossing, 250));
    expect(turned.pair!.geo!['geo:cpa_m']).toBeGreaterThan(100);
    expect(turned.pair!.geo!['geo:bearing_change_deg_min']).not.toBe(0);
  });

  it('a key set directly keeps its value', () => {
    const stated = withSituationValue(crossing, cpaKey, 500);
    expect(withDerived(stated, ['pair:geo:cpa_m']).pair!.geo!['geo:cpa_m']).toBe(500);
    expect(withDerived(stated).pair!.geo!['geo:cpa_m']).toBe(0);
  });

  it('two positions fix the range and the relative bearing', () => {
    // one minute of latitude due north is a nautical mile, near enough
    let s = withSituationValue(crossing, posKey('self'), { latitude: 60, longitude: 25 });
    s = withSituationValue(s, posKey('other'), { latitude: 60 + 1 / 60, longitude: 25 });
    const d = derivedValues(s);
    expect(Math.abs(d['pair:geo:range_m']! - 1852)).toBeLessThan(10);
    expect(d['self:geo:rel_bearing_deg']).toBe(0);
    // set directly, the stated bearing stands against the positions
    expect(withDerived(s, ['self:geo:rel_bearing_deg']).self.geo!['geo:rel_bearing_deg']).toBe(45);
  });
});
