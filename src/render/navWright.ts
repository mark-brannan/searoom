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
import type {
  HullSpec,
  PlacedLight,
  PlacedShape,
  TowGroup,
} from 'nav-wright';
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

// How far a raised after masthead light stands over the light below it, in
// the hull's own height units: their discs stay apart at any length.
const CLEAR_ABOVE = 0.13;

/** The after masthead light over every other light, as 23(a)(ii), 26(b)(ii)
 * and Annex I 2(f)(i) have it. nav-wright raises it by Annex I 2(a)(ii)
 * alone, which speaks of a power-driven vessel of 20 m or more with two
 * masthead lights; on any other it stays at the hull's anchor while Annex I
 * lifts the lights below past it. There no paragraph gives a figure, so the
 * height is the drawing's and the light cites none. */
function afterMastheadOnTop(
  placed: PlacedLight[],
  hull: HullSpec,
): PlacedLight[] {
  const masthead = (l: PlacedLight, fx: number) =>
    l.lightId === 'light:masthead' && l.fx === fx;
  const after = (l: PlacedLight) =>
    masthead(l, hull.aftMastX) && hull.aftMastX !== hull.mastX;
  const two = placed.some((l) => masthead(l, hull.mastX));
  const top = Math.max(...placed.filter((l) => !after(l)).map((l) => l.z));
  return placed.map((l) => {
    if (!after(l) || (two && l.basis)) return l;
    const { basis: _, heightM, ...rest } = l;
    const z = Math.max(l.z, top + CLEAR_ABOVE);
    return z === l.z ? { ...rest, heightM } : { ...rest, z };
  });
}

export function placeLights(
  lights: DisplayLight[],
  ...rest: [
    Parameters<typeof navPlaceLights>[1],
    Parameters<typeof navPlaceLights>[2],
    Parameters<typeof navPlaceLights>[3],
  ]
): ReturnType<typeof navPlaceLights> {
  return afterMastheadOnTop(
    navPlaceLights(
      lights as unknown as NavDisplayLights,
      ...rest,
      annexIGeometry,
    ),
    rest[0],
  );
}

/** Whose Annex I the heights are: colregs ships the International one only,
 * and every jurisdiction's lights are placed by it. */
export const annexIJurisdiction = geometry.jurisdiction as string;

/** That annex's own name for itself, and its paragraphs by cite, verbatim. */
export const annexISource = geometry.source as string;
export const annexIText = new Map(
  ['vertical_positioning', 'direction_indicating']
    .flatMap(
      (k) =>
        geometry[k] as { cite: string; text: string; jurisdiction?: string }[],
    )
    .filter((p) => !p.jurisdiction)
    .map((p) => [p.cite, p.text]),
);

type NavTowRecord = Parameters<typeof navTowGroupFromRecords>[0];
type NavTowData = Parameters<typeof navTowGroupFromRecords>[2];

/** A group as nav-wright draws it, from searoom's records and displays;
 * the same one cast as placeLights, at the same boundary. */
export function towGroupFromRecords(
  lead: { facts: FactRecord; display: Display; lengthM?: number },
  members: { facts: FactRecord; display: Display }[],
  data: { lights: LightsData },
): TowGroup {
  const tow = navTowGroupFromRecords(
    lead as unknown as NavTowRecord,
    members as unknown as NavTowRecord[],
    { ...data, geometry: annexIGeometry } as unknown as NavTowData,
  );
  for (const v of [tow.lead, ...tow.members.map((m) => m.vessel)])
    v.placed = afterMastheadOnTop(v.placed, v.hull.spec);
  return tow;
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
