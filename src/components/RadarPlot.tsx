// The pair as own ship's radar shows it (searoom#131): relative motion, north
// up, own ship at the centre. The echo is where the plan has the other
// vessel; her track is her motion less own ship's, and it runs on to the
// closest point of approach. nav-wright has no radar picture.

import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Arrow, SIZE, along } from './ManoeuvreOverlay';
import type { Point } from './ManoeuvreOverlay';
import type { Step } from '../engine/manoeuvre';
import type { PairScene } from '../engine/situation';
import { wrapDegrees } from '../engine/situation';

const NM = 1852;
const RAD = Math.PI / 180;
const CENTRE: Point = [SIZE / 2, SIZE / 2];
/** The outer ring's radius, px: room outside it for the bearing scale. */
const RADIUS = 192;
const RINGS = 3;
/** Range scales, nm, as radars step through them. */
const SCALES = [0.75, 1.5, 3, 6, 12, 24, 48, 96];
/** The trail behind the echo: her place at each of the last minutes. */
const TRAIL_MIN = 3;

/** The range scale that holds a vessel at `nm`, clear of its edge. */
export const radarScale = (nm: number) =>
  SCALES.find((s) => s >= nm * 1.1) ?? Math.ceil((nm * 1.1) / RINGS) * RINGS;

/** East and north of own ship. */
type Offset = readonly [number, number];
const offset = (course: number, d: number): Offset => [
  d * Math.sin(course * RAD),
  d * Math.cos(course * RAD),
];

/** How long until something at `p` nm moving at `v` nm a minute is `r` from
 * the centre, outward bound; null when it does not move. */
function minutesToRing(p: Offset, v: Offset, r: number): number | null {
  const a = v[0] ** 2 + v[1] ** 2;
  if (a < 1e-9) return null;
  const b = p[0] * v[0] + p[1] * v[1];
  return (-b + Math.sqrt(Math.max(0, b * b - a * (p[0] ** 2 + p[1] ** 2 - r * r)))) / a;
}

export function RadarPlot({
  scene,
  step,
  children,
}: {
  scene: PairScene;
  /** the manoeuvre own ship makes, and the one barred */
  step?: Step;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const num = (n: number) =>
    intl.formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const range = scene.rangeM / NM;
  const scale = radarScale(range);
  const at = ([e, n]: Offset): Point => [
    CENTRE[0] + (e / scale) * RADIUS,
    CENTRE[1] - (n / scale) * RADIUS,
  ];
  const bearing = wrapDegrees(scene.ownHeading + scene.relativeBearing);
  const p = offset(bearing, range);
  const echo = at(p);
  const { ownSpeedMps, targetSpeedMps, cpa } = scene;
  const moving = ownSpeedMps !== undefined && targetSpeedMps !== undefined;
  const perMinute = (mps: number) => (mps * 60) / NM;
  const own = offset(scene.ownHeading, perMinute(ownSpeedMps ?? 0));
  const hers = offset(scene.targetHeading, perMinute(targetSpeedMps ?? 0));
  const v: Offset = moving ? [hers[0] - own[0], hers[1] - own[1]] : [0, 0];
  const after = (min: number): Offset => [p[0] + v[0] * min, p[1] + v[1] * min];
  const exit = minutesToRing(p, v, scale);
  const trail =
    exit === null
      ? []
      : Array.from({ length: TRAIL_MIN }, (_, i) => after(-(i + 1))).filter(
          (q) => Math.hypot(...q) <= scale,
        );
  const closest = cpa && cpa.tcpaS > 0 ? at(after(cpa.tcpaS / 60)) : null;
  const words = {
    bearing: Math.round(scene.relativeBearing),
    range: num(range),
    moving: String(moving),
    heading: String(Math.round(scene.targetHeading) % 360).padStart(3, '0'),
    speed: moving ? num((targetSpeedMps * 3600) / NM) : '',
    closing: cpa ? String(cpa.tcpaS > 0) : 'unknown',
    cpa: cpa ? num(cpa.cpaM / NM) : '',
    tcpa: cpa ? num(cpa.tcpaS / 60) : '',
  };
  const line = (a: Point, b: Point) => ({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
  const onRing = (course: number) => along(CENTRE, course, RADIUS);
  // the label is square off her track: outward of own ship, or aft of her
  // when the track runs through the centre
  const square = Math.atan2(v[0], v[1]) / RAD + 90;
  const towards =
    cpa && cpa.cpaM / NM > scale / 40
      ? closest && Math.atan2(closest[0] - CENTRE[0], CENTRE[1] - closest[1]) / RAD
      : scene.ownHeading + 180;
  const side = Math.cos((square - (towards ?? 0)) * RAD) >= 0 ? square : square + 180;
  const label = closest && along(closest, side, 16);
  const across = Math.sin(side * RAD);
  return (
    <section className="panel encounter-plan encounter-radar">
      <h2>
        <FormattedMessage id="encounters.radar.title" />
      </h2>
      <p className="encounter-readout" aria-live="polite">
        <FormattedMessage id="encounters.radar.readout" values={words} />
      </p>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="radar-plot"
        role="img"
        aria-label={intl.formatMessage({ id: 'encounters.radar.alt' })}
        data-scale-nm={scale}
      >
        <circle className="radar-face" cx={CENTRE[0]} cy={CENTRE[1]} r={RADIUS} />
        {Array.from({ length: RINGS }, (_, i) => (
          <circle
            key={i}
            className="radar-ring"
            cx={CENTRE[0]}
            cy={CENTRE[1]}
            r={(RADIUS * (i + 1)) / RINGS}
          />
        ))}
        {Array.from({ length: 12 }, (_, i) => i * 30).map((d) => {
          const [x, y] = along(CENTRE, d, RADIUS + 14);
          return (
            <g key={d} className="radar-bearing">
              <line {...line(onRing(d), along(CENTRE, d, RADIUS - 7))} />
              <text x={x} y={y + 4} textAnchor="middle">
                {String(d).padStart(3, '0')}
              </text>
            </g>
          );
        })}
        <line
          className="radar-beam"
          {...line(onRing(scene.ownHeading - 90), onRing(scene.ownHeading + 90))}
        />
        <line className="radar-heading" {...line(CENTRE, onRing(scene.ownHeading))} />
        {exit !== null && <line className="radar-track" {...line(echo, at(after(exit)))} />}
        {trail.map((q, i) => {
          const [cx, cy] = at(q);
          return <circle key={i} className="radar-trail" cx={cx} cy={cy} r={3 - i * 0.6} />;
        })}
        {/* an echo is widest across the beam that paints it */}
        <line
          className="radar-echo"
          data-echo
          data-bearing={bearing}
          {...line(along(echo, bearing - 90, 7), along(echo, bearing + 90, 7))}
        />
        {step?.prohibited && <Arrow from={CENTRE} course={step.prohibited} kind="prohibited" />}
        {step && <Arrow from={CENTRE} course={step.lawful} kind="lawful" />}
        <circle className="radar-own" cx={CENTRE[0]} cy={CENTRE[1]} r={4} />
        {closest && label && (
          <g className="radar-cpa" data-cpa>
            <line {...line(CENTRE, closest)} />
            <circle cx={closest[0]} cy={closest[1]} r={7} />
            <text
              x={label[0]}
              y={label[1] + 4 - 6 * Math.cos(side * RAD)}
              textAnchor={Math.abs(across) < 0.3 ? 'middle' : across > 0 ? 'start' : 'end'}
            >
              {intl.formatMessage({ id: 'encounters.radar.cpa' }, { nm: words.cpa })}
            </text>
          </g>
        )}
      </svg>
      {children}
      <p className="encounter-legend">
        <FormattedMessage
          id="encounters.radar.legend"
          values={{ ring: intl.formatNumber(scale / RINGS), minutes: TRAIL_MIN }}
        />
      </p>
    </section>
  );
}
