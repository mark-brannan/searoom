// The nav-wright boundary. nav-wright pins its own copy of colregs-engine,
// so its `DisplayLight` is a structurally identical but nominally distinct
// type from the one searoom's engine returns — the two `Modality` unions come
// from different generated files. One cast, here, rather than at every view.
//
// Every view places lights through here with colregs' geometry.json, so the
// heights and vertical separations are Annex I's wherever the data speaks for
// the vessel, and each light so placed carries the paragraphs behind it
// (`PlacedLight.basis`), which the rules panel cites.

import {
  placeLights as navPlaceLights,
  placeShapes as navPlaceShapes,
  towGroupFromRecords as navTowGroupFromRecords,
} from 'nav-wright';
import type { HullSpec, PlacedShape, TowGroup } from 'nav-wright';
import type {
  Display,
  DisplayLight,
  DisplayShape,
  FactRecord,
  LightsData,
} from '../engine/types';
import { geometry, shapes as shapesData } from '../data/colregs';

type NavDisplayLights = Parameters<typeof navPlaceLights>[0];
type NavGeometry = NonNullable<Parameters<typeof navPlaceLights>[4]>;

const annexIGeometry = geometry as unknown as NavGeometry;

export function placeLights(
  lights: DisplayLight[],
  ...rest: [
    Parameters<typeof navPlaceLights>[1],
    Parameters<typeof navPlaceLights>[2],
    Parameters<typeof navPlaceLights>[3],
  ]
): ReturnType<typeof navPlaceLights> {
  return navPlaceLights(
    lights as unknown as NavDisplayLights,
    ...rest,
    annexIGeometry,
  );
}

/** Whose Annex I the heights are: colregs ships the International one only,
 * and every jurisdiction's lights are placed by it. */
export const annexIJurisdiction = geometry.jurisdiction as string;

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
    { ...data, geometry: annexIGeometry } as unknown as NavTowData,
  );
}

type NavDisplayShapes = Parameters<typeof navPlaceShapes>[0];
type NavShapeGeometry = Parameters<typeof navPlaceShapes>[4];

/** A display's day shapes placed on her hull, from colregs' own shapes and
 * geometry data; the same one cast as placeLights, at the same boundary. */
export function placeShapes(
  displayShapes: DisplayShape[],
  hull: HullSpec,
  facts: FactRecord,
): PlacedShape[] {
  return navPlaceShapes(
    displayShapes as unknown as NavDisplayShapes,
    hull,
    facts as unknown as Parameters<typeof navPlaceShapes>[2],
    shapesData,
    geometry as unknown as NavShapeGeometry,
  );
}
