// Encounters presets: the situations that open the mode, each a situation
// record and nothing more, so picking one loads the state a shared URL
// would. Own ship heads north in the power-driven ones; in the sailing ones
// the wind is from the north, and each vessel's `kin:wind_side` is the side
// it comes over at her heading. Ranges are 2 nautical miles unless the
// geometry wants closer. Every preset is an encounter the Rules of Part B
// Section II decide (searoom#128): the two are in sight of one another,
// neither was overtaking the other before, and risk of collision exists
// unless the preset is about the duty before risk. In the channel and lane
// ones (searoom#132) the corridor runs along own ship's course, as the plan
// draws it.

import type { FactRecord } from '../engine/types';
import { withDerived } from '../engine/situation';
import type { Situation } from '../engine/situation';

export interface EncounterPreset {
  /** i18n key suffix: `encounters.preset.<id>` */
  id: string;
  situation: Situation;
}

const NM = 1852;

export const ship = (length_m: number, extra: FactRecord = {}): FactRecord => ({
  'fact:propulsion': 'propulsion:power',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': length_m,
  ...extra,
});

export const yacht: FactRecord = {
  'fact:propulsion': 'propulsion:sail',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 12,
};

/** A situation from the four numbers the scene reads, plus what else each side says. */
export function pair({
  own,
  target,
  ownHeading,
  targetHeading,
  relativeBearing,
  rangeM,
  ownSog,
  targetSog,
  ownKin = {},
  targetKin = {},
  ownGeo = {},
  targetGeo = {},
  env,
  risk = true,
}: {
  own: FactRecord;
  target: FactRecord;
  ownHeading: number;
  targetHeading: number;
  relativeBearing: number;
  rangeM: number;
  ownSog: number;
  targetSog: number;
  ownKin?: NonNullable<Situation['self']['kin']>;
  targetKin?: NonNullable<Situation['self']['kin']>;
  ownGeo?: NonNullable<Situation['self']['geo']>;
  targetGeo?: NonNullable<Situation['self']['geo']>;
  env?: NonNullable<NonNullable<Situation['pair']>['env']>;
  /** `pair:geo:risk_of_collision` as stated */
  risk?: boolean;
}): Situation {
  return withDerived({
    self: {
      fact: own,
      kin: { 'kin:heading_deg': ownHeading, 'kin:sog_kn': ownSog, ...ownKin },
      geo: { 'geo:rel_bearing_deg': relativeBearing, ...ownGeo },
      hist: { 'hist:was_overtaking': false },
    },
    other: {
      fact: target,
      kin: { 'kin:heading_deg': targetHeading, 'kin:sog_kn': targetSog, ...targetKin },
      geo: { ...targetGeo },
      hist: { 'hist:was_overtaking': false },
    },
    pair: {
      geo: {
        'geo:range_m': rangeM,
        'geo:in_sight': true,
        'geo:risk_of_collision': risk,
      },
      ...(env ? { env } : {}),
    },
  });
}

export const ENCOUNTER_PRESETS: EncounterPreset[] = [
  {
    // she is on our starboard bow, crossing to port: we see her red
    id: 'crossing-starboard',
    situation: pair({
      own: ship(50),
      target: ship(50),
      ownHeading: 0,
      targetHeading: 270,
      relativeBearing: 45,
      rangeM: 2 * NM,
      ownSog: 12,
      targetSog: 12,
    }),
  },
  {
    // she is on our port bow, crossing to starboard: we see her green
    id: 'crossing-port',
    situation: pair({
      own: ship(50),
      target: ship(50),
      ownHeading: 0,
      targetHeading: 90,
      relativeBearing: 315,
      rangeM: 2 * NM,
      ownSog: 12,
      targetSog: 12,
    }),
  },
  {
    // dead ahead on a reciprocal course: both her sidelights, mastheads in line
    id: 'head-on',
    situation: pair({
      own: ship(50),
      target: ship(80),
      ownHeading: 0,
      targetHeading: 180,
      relativeBearing: 0,
      rangeM: 2 * NM,
      ownSog: 12,
      targetSog: 12,
    }),
  },
  {
    // we come up from astern of her, faster: her sternlight only
    id: 'overtaking',
    situation: pair({
      own: ship(50),
      target: ship(50),
      ownHeading: 0,
      targetHeading: 0,
      relativeBearing: 10,
      rangeM: 1 * NM,
      ownSog: 14,
      targetSog: 7,
    }),
  },
  {
    // Rule 18(a)(iv): a sloop on our starboard bow, crossing; we give way
    // to her because she is sailing, not because she is to starboard. Put
    // her under power and the encounter is Rule 15's.
    id: 'power-sail',
    situation: pair({
      own: ship(50),
      target: yacht,
      ownHeading: 0,
      targetHeading: 270,
      relativeBearing: 45,
      rangeM: 1 * NM,
      ownSog: 10,
      targetSog: 6,
    }),
  },
  {
    // Rule 12(a)(i): wind on our port side, on her starboard side
    id: 'sail-opposite-tacks',
    situation: pair({
      own: yacht,
      target: yacht,
      ownHeading: 45,
      targetHeading: 315,
      relativeBearing: 45,
      rangeM: 1 * NM,
      ownSog: 6,
      targetSog: 6,
      ownKin: { 'kin:wind_side': 'wind_side:port' },
      targetKin: { 'kin:wind_side': 'wind_side:starboard' },
    }),
  },
  {
    // Rule 12(a)(ii): both on the starboard tack, we are to windward of her
    id: 'sail-same-tack-windward',
    situation: pair({
      own: yacht,
      target: yacht,
      ownHeading: 300,
      targetHeading: 315,
      relativeBearing: 285,
      rangeM: 0.5 * NM,
      ownSog: 6,
      targetSog: 6,
      ownKin: { 'kin:wind_side': 'wind_side:starboard' },
      targetKin: { 'kin:wind_side': 'wind_side:starboard' },
      ownGeo: { 'geo:windward': true },
      targetGeo: { 'geo:windward': false },
    }),
  },
  {
    // Rule 9(b): we are under sail in the channel, she can navigate only
    // within it; each keeps to her own starboard side (9(a))
    id: 'channel-sail-ship',
    situation: pair({
      own: yacht,
      target: ship(150, { 'fact:confined_to_channel': true }),
      ownHeading: 0,
      targetHeading: 180,
      relativeBearing: 350,
      rangeM: 1 * NM,
      ownSog: 5,
      targetSog: 10,
      env: { 'env:narrow_channel': true },
    }),
  },
  {
    // Rule 10(c): we follow the lane north, a ferry crosses it on a heading
    // at right angles from our port bow, so she has us on her starboard side
    // (15(a))
    id: 'tss-ferry-crossing',
    situation: pair({
      own: ship(150, { 'fact:following_traffic_lane': true }),
      target: ship(60),
      ownHeading: 0,
      targetHeading: 90,
      relativeBearing: 315,
      rangeM: 2 * NM,
      ownSog: 12,
      targetSog: 15,
      targetKin: { 'kin:dynamics': 'dynamics:ferry' },
      env: { 'env:traffic_lane': true },
    }),
  },
  {
    // Rule 10(i): a trawler in the lane shall not impede us following it,
    // where outside a scheme we would keep out of her way (18(a)(iii)); not
    // impeding is early action, before risk of collision (8(f))
    id: 'tss-fishing-lane',
    situation: pair({
      own: ship(150, { 'fact:following_traffic_lane': true }),
      target: ship(30, { 'fact:activity': 'activity:trawling' }),
      ownHeading: 0,
      targetHeading: 300,
      relativeBearing: 20,
      rangeM: 1.5 * NM,
      ownSog: 12,
      targetSog: 3,
      env: { 'env:traffic_lane': true },
      risk: false,
    }),
  },
];

/** The situation the mode opens on. */
export const DEFAULT_SITUATION: Situation = ENCOUNTER_PRESETS[0]!.situation;
