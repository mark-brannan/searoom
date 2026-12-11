// The scene in words: the lights a sighted learner sees, where they see
// them, so a screen reader hears "on the left, white, highest; on the
// right, white over green" where the picture shows it. Read from the same
// placed lights the views draw, at the positions they draw them, so the
// words follow the picture as θ, the display or the vessel change.

import { useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import { bearingInArc, bearingLabel } from 'nav-wright';
import type { PlacedLight } from 'nav-wright';
import { lightName } from './unlawfulText';
import type { LightToken } from '../engine/unlawful';
import { profileSide, seenFrom } from '../render/profileSide';

// Lights whose heights differ by less than this (in the hull's normalized
// height) read as side by side, not one over the other: a pair of
// sidelights, a tricolour's halves. Stacked lights sit 0.13 apart and a
// tricolour 0.06 above the masthead, so this splits them.
const SAME_HEIGHT = 0.03;

// Lights further apart across the picture than this (viewBox units, of
// 440) stand in separate columns: a range's two masthead lights seen from
// abeam, a sidelight beside the masthead from ahead. Closer, and one reads
// as over the other, as a learner would say it. A light's glow is 11 wide.
const COLUMN_GAP = 30;

/** A light as drawn: its colour, across the picture, and its height. */
type Drawn = { token: LightToken; x: number; z: number };

/** A column of lights as drawn: rows top first, each left to right. */
export type Column = { rows: LightToken[][]; top: number };

function rows(lights: Drawn[]): LightToken[][] {
  const sorted = [...lights].sort((a, b) => b.z - a.z || a.x - b.x);
  const out: { z: number; items: Drawn[] }[] = [];
  for (const l of sorted) {
    const row = out[out.length - 1];
    if (row && row.z - l.z < SAME_HEIGHT) row.items.push(l);
    else out.push({ z: l.z, items: [l] });
  }
  return out.map((r) =>
    [...r.items].sort((a, b) => a.x - b.x).map((i) => i.token),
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

/** The lights seen from relative bearing θ, where the flat bearing view
 * draws them: across at 150 a unit, her bow to the right from her starboard
 * side. `across: false` keeps only top to bottom, for a view whose camera
 * lays them out across in its own way (the 3D model's). */
export function seenColumns(
  placed: PlacedLight[],
  theta: number,
  { across = true }: { across?: boolean } = {},
): Column[] {
  const rad = (theta * Math.PI) / 180;
  return columns(
    placed
      .filter((l) => signal(l) && bearingInArc(theta, l.arc))
      .map((l) => ({
        token: token(l),
        z: l.z,
        x: (l.fx * Math.sin(rad) - l.py * Math.cos(rad)) * 150,
      })),
    across ? COLUMN_GAP : Infinity,
  );
}

/** The near-side lights of the profile from θ's side, where the profile
 * draws them: her bow to the right from starboard, mirrored from port. The
 * far side's, drawn dimmed through the hull, are left out. */
export function profileColumns(
  placed: PlacedLight[],
  theta: number,
): Column[] {
  const side = profileSide(theta);
  const mirror = side === 'port' ? -1 : 1;
  return columns(
    seenFrom(placed, side)
      .filter((l) => signal(l) && l.py >= -0.05)
      .map((l) => ({
        token: token(l),
        z: l.z,
        x: mirror * (l.fx * 185 + l.py * 10),
      })),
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
  const theta = (t: number) => Math.round(((t % 360) + 360) % 360);
  return {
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
