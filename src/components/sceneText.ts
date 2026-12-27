// The scene in words: the lights a sighted learner sees, where they see
// them, so a screen reader hears "on the left, white, highest; on the
// right, white over green" where the picture shows it. Read from the same
// placed lights the views draw, at the positions they draw them, so the
// words follow the picture as θ, the display or the vessel change.

import { useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import { PX, PZ, bearingInArc, bearingLabel } from 'nav-wright';
import type { PlacedLight } from 'nav-wright';
import { lightName } from './unlawfulText';
import type { LightToken } from '../engine/unlawful';
import { profileSide, seenFrom } from '../render/profileSide';
import { frameHolding } from '../render/frame';
import type { Frame } from '../render/frame';

// Lights whose heights differ by less than this (in the hull's normalized
// height) can read as side by side, not one over the other, where they also
// stand apart across the picture: see `beside`.
const SAME_HEIGHT = 0.03;

// Two lights level to rounding: a pair of sidelights, a tricolour's halves.
const LEVEL = 1e-6;

// Lights further apart across the picture than this (viewBox units, of
// 440) stand in separate columns: a range's two masthead lights seen from
// abeam, a sidelight beside the masthead from ahead. Closer, and one reads
// as over the other, as a learner would say it.
const COLUMN_GAP = 30;

// How wide a light's disc is drawn, in the same units.
const DISC_WIDTH = 11;

/** A light as drawn: its colour, across the picture, and its height. */
type Drawn = { token: LightToken; x: number; z: number };

/** A column of lights as drawn: rows top first, each left to right. */
export type Column = { rows: LightToken[][]; top: number };

/** Whether two lights read as side by side: level, or nearly so with their
 * discs clear of each other across. A height gap alone cannot say it: Annex I
 * spaces a vertical line in metres, so the longer the vessel, the less of
 * her height lies between two of its lights. */
function beside(a: Drawn, b: Drawn): boolean {
  const apart = Math.abs(a.z - b.z);
  return (
    apart < LEVEL ||
    (apart < SAME_HEIGHT && Math.abs(a.x - b.x) >= DISC_WIDTH)
  );
}

function rows(lights: Drawn[]): LightToken[][] {
  const sorted = [...lights].sort((a, b) => b.z - a.z || a.x - b.x);
  const out: Drawn[][] = [];
  for (const l of sorted) {
    const row = out[out.length - 1];
    if (row?.every((o) => beside(o, l))) row.push(l);
    else out.push([l]);
  }
  return out.map((r) =>
    [...r].sort((a, b) => a.x - b.x).map((i) => i.token),
  );
}

/** Lights in columns, left to right as drawn; one column when `gap` is
 * Infinity. */
function columns(lights: Drawn[], gap = COLUMN_GAP): Column[] {
  const sorted = [...lights].sort((a, b) => a.x - b.x);
  const groups: Drawn[][] = [];
  for (const l of sorted) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (group && last && l.x - last.x <= gap) group.push(l);
    else groups.push([l]);
  }
  return groups.map((g) => ({
    rows: rows(g),
    top: Math.max(...g.map((l) => l.z)),
  }));
}

const token = (l: PlacedLight): LightToken => ({
  color: l.color,
  flashing: l.character === 'flashing',
});

// deck lights light her deck, not a signal; the bearing view leaves them
// out, so the words do too
const signal = (l: PlacedLight) => l.lightId !== 'light:deck_lights';

/** The flat views' frame, grown where a light stands above it. */
const VIEW = { x: 0, y: 0, w: 440, h: 240 };

/** A light where a flat view draws it, in VIEW's units. */
export type DrawnLight = { light: PlacedLight; x: number; y: number };

/** The flat bearing view's height for a light. */
const bearingY = (z: number) => 150 - z * 95;

/** The flat bearing view's frame: it holds all her lights and not only those
 * θ shows, so her scale stays put as she turns. */
export const bearingFrame = (placed: PlacedLight[], r: number): Frame =>
  frameHolding(
    VIEW,
    placed.map((l) => bearingY(l.z)),
    r,
  );

/** The profile's frame, holding all her lights. */
export const profileFrame = (placed: PlacedLight[], r: number): Frame =>
  frameHolding(
    VIEW,
    placed.map((l) => PZ(l.z)),
    r,
  );

/** The lights the flat bearing view draws from relative bearing θ, and
 * where: her bow to the right from her starboard side. The view and its
 * words both read this list, so they cannot drift apart. */
export function drawnFromBearing(
  placed: PlacedLight[],
  theta: number,
): DrawnLight[] {
  const rad = (theta * Math.PI) / 180;
  return placed
    .filter((l) => signal(l) && bearingInArc(theta, l.arc))
    .map((l) => ({
      light: l,
      x: 220 + (l.fx * Math.sin(rad) - l.py * Math.cos(rad)) * 150,
      y: bearingY(l.z),
    }));
}

/** Every light the profile draws from θ's side, and where, before the
 * stage mirrors it from port: her bow to the right. The far side's are
 * `dim`, drawn through the hull. The view and its words both read this. */
export function drawnInProfile(
  placed: PlacedLight[],
  theta: number,
): (DrawnLight & { dim: boolean })[] {
  return seenFrom(placed, profileSide(theta)).map((l) => ({
    light: l,
    x: PX(l.fx) + l.py * 10,
    y: PZ(l.z),
    dim: l.py < -0.05,
  }));
}

const asDrawn = (d: DrawnLight, x = d.x): Drawn => ({
  token: token(d.light),
  x,
  z: d.light.z,
});

/** The lights seen from relative bearing θ, in columns as the flat bearing
 * view draws them. `across: false` keeps only top to bottom, for a view
 * whose camera lays them out across in its own way (the 3D model's). */
export function seenColumns(
  placed: PlacedLight[],
  theta: number,
  { across = true }: { across?: boolean } = {},
): Column[] {
  return columns(
    drawnFromBearing(placed, theta).map((d) => asDrawn(d)),
    across ? COLUMN_GAP : Infinity,
  );
}

/** The near-side lights of the profile from θ's side, in columns as it
 * shows them, mirrored from port. The far side's, dimmed, are left out. */
export function profileColumns(
  placed: PlacedLight[],
  theta: number,
): Column[] {
  const port = profileSide(theta) === 'port';
  return columns(
    drawnInProfile(placed, theta)
      .filter((d) => !d.dim)
      .map((d) => asDrawn(d, port ? 440 - d.x : d.x)),
  );
}

/** "white over green and red": rows joined top to bottom. */
function rowsText(intl: IntlShape, rowsIn: LightToken[][]): string {
  return rowsIn
    .map((row) =>
      intl.formatList(
        row.map((t) => lightName(intl, t)),
        { type: 'conjunction' },
      ),
    )
    .reduce((upper, lower) =>
      intl.formatMessage({ id: 'scene.text.over' }, { upper, lower }),
    );
}

/** One column: "white over green". Several: each where it stands, left to
 * right, and the one whose top light stands above all the others' marked
 * highest: "on the left, white, highest; on the right, white over green". */
export function columnsText(intl: IntlShape, cols: Column[]): string {
  if (cols.length === 0)
    return intl.formatMessage({ id: 'sandbox.display.light.none' });
  if (cols.length === 1) return rowsText(intl, cols[0]!.rows);
  const tops = cols.map((c) => c.top);
  const max = Math.max(...tops);
  const highest =
    tops.filter((t) => max - t < SAME_HEIGHT).length === 1
      ? tops.indexOf(max)
      : -1;
  return cols
    .map((c, i) => {
      const at =
        i === 0 ? 'left' : i === cols.length - 1 ? 'right' : 'middle';
      let lights = rowsText(intl, c.rows);
      if (i === highest)
        lights = intl.formatMessage({ id: 'scene.text.highest' }, { lights });
      return intl.formatMessage({ id: `scene.text.at.${at}` }, { lights });
    })
    .join('; ');
}

export function useSceneText() {
  const intl = useIntl();
  // wrap again after rounding: 359.6 is spoken as 0, as the readout shows it
  const theta = (t: number) => Math.round(((t % 360) + 360) % 360) % 360;
  return {
    /** "Her lights: white over green": no bearing or aspect, for a drill
     * that asks for them */
    lightsAlone: (placed: PlacedLight[], t: number) =>
      intl.formatMessage(
        { id: 'scene.text.lightsAlone' },
        { lights: columnsText(intl, seenColumns(placed, t)) },
      ),
    /** "From 45 degrees, on her starboard bow: white over green" */
    seen: (placed: PlacedLight[], t: number, opts?: { across?: boolean }) =>
      intl.formatMessage(
        { id: 'scene.text.seen' },
        {
          theta: theta(t),
          aspect: intl.formatMessage({ id: `aspect.${bearingLabel(t)}` }),
          lights: columnsText(intl, seenColumns(placed, t, opts)),
        },
      ),
    /** "Seen from her starboard side: on the left, white; on the right,
     * white over green" */
    profile: (placed: PlacedLight[], t: number) =>
      intl.formatMessage(
        { id: 'scene.text.profile' },
        {
          side: intl.formatMessage({
            id: `scene.profile.side.${profileSide(t)}`,
          }),
          lights: columnsText(intl, profileColumns(placed, t)),
        },
      ),
  };
}
