// Encounters presets: seven situations that open the mode, each a situation
// record and nothing more, so picking one loads the state a shared URL
// would. Own ship heads north in the power-driven ones; in the sailing ones
// the wind is from the north, and each vessel's `kin:wind_side` is the side
// it comes over at her heading. Ranges are 2 nautical miles unless the
// geometry wants closer. Every preset is an encounter the Rules of Part B
// Section II decide (searoom#128): the two are in sight of one another,
// risk of collision exists, and neither was overtaking the other before.

import type { FactRecord } from '../engine/types';
import { withDerived } from '../engine/situation';
import type { Situation } from '../engine/situation';

export interface EncounterPreset {
  /** i18n key suffix: `encounters.preset.<id>` */
  id: string;
  situation: Situation;
}

const NM = 1852;

const ship = (length_m: number): FactRecord => ({
  'fact:propulsion': 'propulsion:power',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': length_m,
});

const yacht: FactRecord = {
  'fact:propulsion': 'propulsion:sail',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 12,
};

/** A situation from the four numbers the scene reads, plus what else each side says. */
function pair({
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
        'geo:risk_of_collision': true,
      },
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
];

/** The situation the mode opens on. */
export const DEFAULT_SITUATION: Situation = ENCOUNTER_PRESETS[0]!.situation;
