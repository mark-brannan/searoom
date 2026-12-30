// The scripted recordings of Encounters (searoom#96 item 3): a preset and the
// helm orders given to own ship, recorded when picked. Each shows phases a
// still picture cannot: the give-way vessel acting early, the stand-on vessel
// holding and then acting for herself (17(a)(i), then 17(a)(ii)), and an
// overtaking that stays one as the bearing changes (13(d)).

import type { HelmOrder } from '../engine/kinematics';
import { ENCOUNTER_PRESETS } from './encounterPresets';
import type { Situation } from '../engine/situation';

export interface ScriptedRun {
  /** i18n key suffix: `encounters.script.<id>` */
  id: string;
  start: Situation;
  orders: HelmOrder[];
  /** where the recording stops, s; the run's own length when absent */
  lengthS?: number;
}

const preset = (id: string) => ENCOUNTER_PRESETS.find((p) => p.id === id)!.situation;

export const SCRIPTED_RUNS: ScriptedRun[] = [
  {
    id: 'give-way-early',
    start: preset('crossing-starboard'),
    orders: [{ atS: 60, headingDeg: 60 }],
  },
  {
    id: 'stand-on-acts',
    start: preset('crossing-port'),
    orders: [{ atS: 240, headingDeg: 40 }],
    // before she draws abaft own ship's beam, where 13(a)'s sector begins
    lengthS: 420,
  },
  {
    id: 'overtaking-stays',
    start: preset('overtaking'),
    orders: [
      { atS: 60, headingDeg: 340 },
      { atS: 420, headingDeg: 0 },
    ],
  },
];
