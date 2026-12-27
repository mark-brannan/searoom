// The frame of a flat view. Annex I sets a light's height in metres, so on a
// short vessel a vertical line of lights stands far above her hull: a frame
// of fixed height would cut the upper light off and change the signal.

export type Frame = { x: number; y: number; w: number; h: number };

/** `base`, grown upward and about its centre, at the same shape, until lights
 * of radius `r` centred at `ys` stand inside it; `base` itself when they
 * already do. */
export function frameHolding(base: Frame, ys: number[], r: number): Frame {
  const bottom = base.y + base.h;
  const y = Math.min(base.y, ...ys.map((l) => l - 1.5 * r));
  const h = bottom - y;
  const w = (h * base.w) / base.h;
  return { x: base.x - (w - base.w) / 2, y, w, h };
}

export const viewBox = (f: Frame) => `${f.x} ${f.y} ${f.w} ${f.h}`;
