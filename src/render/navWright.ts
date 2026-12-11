// The nav-wright boundary. nav-wright pins its own copy of colregs-engine,
// so its `DisplayLight` is a structurally identical but nominally distinct
// type from the one searoom's engine returns — the two `Modality` unions come
// from different generated files. One cast, here, rather than at every view.
//
// Every view places lights through here with colregs' geometry.json, so the
// heights and vertical separations are Annex I's wherever the data speaks for
// the vessel, and each light so placed carries the paragraphs behind it
// (`PlacedLight.basis`), which the rules panel cites.

import { placeLights as navPlaceLights } from 'nav-wright';
import { geometry } from '../data/colregs';
import type { DisplayLight } from '../engine/types';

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
