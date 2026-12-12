// The nav-wright boundary. nav-wright pins its own copy of colregs-engine,
// so its `DisplayLight` is a structurally identical but nominally distinct
// type from the one searoom's engine returns — the two `Modality` unions come
// from different generated files. One cast, here, rather than at every view.

import {
  placeLights as navPlaceLights,
  towGroupFromRecords as navTowGroupFromRecords,
} from 'nav-wright';
import type { TowGroup } from 'nav-wright';
import type {
  Display,
  DisplayLight,
  FactRecord,
  LightsData,
} from '../engine/types';

type NavDisplayLights = Parameters<typeof navPlaceLights>[0];

export function placeLights(
  lights: DisplayLight[],
  ...rest: [
    Parameters<typeof navPlaceLights>[1],
    Parameters<typeof navPlaceLights>[2],
    Parameters<typeof navPlaceLights>[3],
  ]
): ReturnType<typeof navPlaceLights> {
  return navPlaceLights(lights as unknown as NavDisplayLights, ...rest);
}

type NavTowRecord = Parameters<typeof navTowGroupFromRecords>[0];
type NavTowData = Parameters<typeof navTowGroupFromRecords>[2];

/** A group as nav-wright draws it, from searoom's records and displays;
 * the same one cast as placeLights, at the same boundary. */
export function towGroupFromRecords(
  lead: { facts: FactRecord; display: Display; lengthM?: number },
  members: { facts: FactRecord; display: Display }[],
  data: { lights: LightsData },
): TowGroup {
  return navTowGroupFromRecords(
    lead as unknown as NavTowRecord,
    members as unknown as NavTowRecord[],
    data as unknown as NavTowData,
  );
}
