// The manoeuvre on the plan (searoom#129): the lawful course, the one the
// Rules bar greyed and crossed, where the two come closest if she takes the
// lawful one (8(d)), and the wind of a Rule 12 encounter. nav-wright's
// SceneView takes no overlay, so this is a second svg laid over it, in the
// frame `planFrame` works out as SceneView does; ManoeuvreOverlay.test.tsx
// holds the two to each other.

import { useIntl } from 'react-intl';
import { fitScale, pairLayout, toScreen } from 'nav-wright';
import type { SceneVessel } from 'nav-wright';
import type { Course, Manoeuvre, Step } from '../engine/manoeuvre';
import type { Seat } from '../engine/encounter';

/** The plan's and the radar picture's side, px. */
export const SIZE = 440;
const HULL_PX = 34;
const RING_GAP_PX = 6;
const RING_STEP_PX = 5;
const RING_WIDTH_PX = 4;
/** How far from her centre a course arrow ends; it shows a direction, not a
 * distance run. */
const ARROW_PX = 124;
/** Where it starts: clear of the hull's middle, so her lights stay in view. */
const ARROW_FROM_PX = 18;
const WIND_PX = 46;
const EDGE_PX = 14;
const NM = 1852;
const RAD = Math.PI / 180;

export type Point = readonly [number, number];

/** How far the hull and its outermost ring reach from a vessel's centre. */
function reach(v: SceneVessel): number {
  // a ring per distinct arc and colour
  const n = new Set(
    v.placed.flatMap((l) => (l.arc ? [`${l.color}:${l.arc.from_deg}:${l.arc.to_deg}`] : [])),
  ).size;
  return n === 0 ? HULL_PX : HULL_PX + RING_GAP_PX + (n - 1) * RING_STEP_PX + RING_WIDTH_PX;
}

/** Where SceneView puts each vessel, px, and its scale, px per metre. */
export function planFrame(
  own: SceneVessel,
  target: SceneVessel,
  relativeBearing: number,
  rangeM: number,
): { self: Point; other: Point; scale: number } {
  const lay = pairLayout({
    ownHeading: own.heading,
    targetHeading: target.heading,
    relativeBearing,
    rangeM,
  });
  const scale = fitScale(rangeM, SIZE - 2 * Math.max(reach(own), reach(target)), 0);
  const mid = { x: SIZE / 2, y: SIZE / 2 };
  const { east, north } = lay.target;
  return {
    self: toScreen(-east / 2, -north / 2, scale, mid),
    other: toScreen(east / 2, north / 2, scale, mid),
    scale,
  };
}

/** The point `px` from another on a true course. */
export const along = ([x, y]: Point, course: number, px: number): Point => [
  x + px * Math.sin(course * RAD),
  y - px * Math.cos(course * RAD),
];
const inFrame = ([x, y]: Point) =>
  x >= EDGE_PX && x <= SIZE - EDGE_PX && y >= EDGE_PX && y <= SIZE - EDGE_PX;

/** The length of an arrow from `from`, cut so its head stays in the frame. */
function lengthOf(from: Point, course: number): number {
  let px = ARROW_PX;
  while (px > ARROW_FROM_PX + 14 && !inFrame(along(from, course, px + EDGE_PX))) px -= 2;
  return px;
}

export function Arrow({
  from,
  course,
  kind,
}: {
  from: Point;
  course: Course;
  kind: 'lawful' | 'prohibited';
}) {
  const length = lengthOf(from, course.heading);
  const [x1, y1] = along(from, course.heading, ARROW_FROM_PX);
  const [x2, y2] = along(from, course.heading, length);
  const [mx, my] = along(from, course.heading, length * 0.66);
  return (
    <g
      className={`manoeuvre-arrow ${kind}`}
      data-manoeuvre={kind}
      data-vessel-seat={course.seat}
      data-heading={course.heading}
    >
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <path d="M-5,9 L0,0 L5,9" transform={`translate(${x2} ${y2}) rotate(${course.heading})`} />
      {kind === 'prohibited' && (
        <path d="M-6,-6 L6,6 M-6,6 L6,-6" transform={`translate(${mx} ${my})`} />
      )}
    </g>
  );
}

/** Where each will be when they are closest, if she takes this manoeuvre. */
function Closest({
  m,
  places,
  headings,
  speeds,
  scale,
}: {
  m: Manoeuvre;
  places: Record<Seat, Point>;
  headings: Record<Seat, number>;
  speeds: Record<Seat, number>;
  scale: number;
}) {
  const intl = useIntl();
  // the scene already marks where her present course leads
  if (m.alterDeg === 0 || !m.cpa || m.cpa.tcpaS <= 0) return null;
  const { tcpaS, cpaM } = m.cpa;
  const at = (seat: Seat): Point => {
    const course = m.seat === seat ? m.heading : m.with?.seat === seat ? m.with.heading : headings[seat];
    return along(places[seat], course, speeds[seat] * tcpaS * scale);
  };
  const a = at('self');
  const b = at('other');
  // out of the frame there is nothing to show; the key states the distance
  if (!inFrame(a) || !inFrame(b)) return null;
  return (
    <g className="manoeuvre-closest" data-closest>
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <circle cx={a[0]} cy={a[1]} r={3.5} />
      <circle cx={b[0]} cy={b[1]} r={3.5} />
      <text x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 + 17} textAnchor="middle">
        {intl.formatMessage({ id: 'encounters.manoeuvre.closest' }, { nm: intl.formatNumber(cpaM / NM, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
      </text>
    </g>
  );
}

/** The wind, beside the pair on the side they are sailing away from, where
 * the frame is empty. */
function Wind({
  fromDeg,
  bearing,
  headings,
}: {
  fromDeg: number;
  bearing: number;
  headings: Record<Seat, number>;
}) {
  const intl = useIntl();
  const ahead = (d: number) =>
    Math.cos((d - headings.self) * RAD) + Math.cos((d - headings.other) * RAD);
  const side = ahead(bearing + 90) < ahead(bearing - 90) ? bearing + 90 : bearing - 90;
  const at = along([SIZE / 2, SIZE / 2], side, SIZE / 3);
  const [x1, y1] = along(at, fromDeg, WIND_PX / 2);
  const [x2, y2] = along(at, fromDeg, -WIND_PX / 2);
  return (
    <g className="manoeuvre-wind" data-wind-from={fromDeg}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <path d="M-6,10 L0,0 L6,10" transform={`translate(${x2} ${y2}) rotate(${fromDeg + 180})`} />
      <text x={x1} y={y1 <= y2 ? y1 - 8 : y1 + 18} textAnchor="middle">
        {intl.formatMessage({ id: 'encounters.manoeuvre.wind' })}
      </text>
    </g>
  );
}

export function ManoeuvreOverlay({
  step,
  wind,
  own,
  target,
  relativeBearing,
  rangeM,
}: {
  step?: Step;
  wind: { fromDeg: number } | null;
  own: SceneVessel;
  target: SceneVessel;
  relativeBearing: number;
  rangeM: number;
}) {
  const { scale, ...places } = planFrame(own, target, relativeBearing, rangeM);
  const arrow = (course: Course, kind: 'lawful' | 'prohibited') => (
    <Arrow
      key={`${kind}-${course.seat}`}
      from={places[course.seat]}
      course={course}
      kind={kind}
    />
  );
  return (
    // the key under the plan says all of this in words
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="manoeuvre-overlay" aria-hidden="true">
      {wind && (
        <Wind
          fromDeg={wind.fromDeg}
          bearing={own.heading + relativeBearing}
          headings={{ self: own.heading, other: target.heading }}
        />
      )}
      {step && (
        <>
          <Closest
            m={step.lawful}
            places={places}
            headings={{ self: own.heading, other: target.heading }}
            speeds={{ self: own.speedMps ?? 0, other: target.speedMps ?? 0 }}
            scale={scale}
          />
          {step.prohibited && arrow(step.prohibited, 'prohibited')}
          {arrow(step.lawful, 'lawful')}
          {step.lawful.with && arrow(step.lawful.with, 'lawful')}
        </>
      )}
    </svg>
  );
}
