// The scene: the 3D view (and the arcs, when offered as a tab) over one
// display, with its θ, range and presentation settings. Every scene a mode
// draws comes through this component: 'full' is the Sandbox's tabbed panel,
// 'mini' the tab-less card of one display at θ (Quiz, Flashcards), 'seen'
// the lights a learner says they saw, on the night sea, with no vessel under
// them yet (Identify).

import { useId, useMemo } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import { rovingKeyDown } from './roving';
import { useLightText, useShapeText } from './displayText';
import {
  bearingFrame,
  drawnFromBearing,
  drawnInProfile,
  profileFrame,
  useSceneText,
} from './sceneText';
import { lights as lightCatalog } from '../data/colregs';
import type { DisplayLight, DisplayShape, FactRecord } from '../engine/types';
import type { Arrangement, SeenLight } from '../engine/identify';
import { Seascape } from '../render/Seascape';
import {
  Glow,
  PZ,
  PlanView,
  ProfileView,
  ThetaControl,
  selectHull,
  skyColor,
  useDragRotate,
  wrapDegrees,
} from 'nav-wright';
import type { Aspect, Hull, PlacedLight, PlacedShape } from 'nav-wright';
import { placeLights, placeShapes } from '../render/navWright';
import { viewBox } from '../render/frame';
import { MeshProfileView } from '../render/MeshProfileView';
import { profileSide, seenFrom } from '../render/profileSide';
import type { ProfileSide } from '../render/profileSide';
import { BearingModelView, bearingHullOpacity } from 'nav-wright/model';
import type { ModelLabels } from 'nav-wright/model';
import {
  FALLBACK_MODEL_URL,
  modelVariants,
  stepMesh,
} from '../render/hullModels';
import {
  DEFAULT_SANDBOX,
  isDay,
  MAX_TILT,
  RANGE_MAX_NM,
  RANGE_MIN_NM,
  RANGE_STEP_NM,
} from '../state/urlState';
import type { SandboxView, View } from '../state/urlState';

/** The 3D view's night and water sliders, in the order drawn. */
const NIGHT_KEYS = [
  'reflection',
  'waves',
  'horizon',
  'bloom',
  'hullLight',
  'moon',
] as const;
type NightKey = (typeof NIGHT_KEYS)[number];

export type SceneSettings = Pick<
  SandboxView,
  | 'view'
  | 'theta'
  | 'tilt'
  | 'hullHint'
  | 'range'
  | 'sky'
  | 'sea'
  | NightKey
  | 'mesh'
  | 'lightsOnly'
>;

const ASPECTS: Aspect[] = [
  'ahead',
  'starboard-bow',
  'starboard-beam',
  'starboard-quarter',
  'astern',
  'port-quarter',
  'port-beam',
  'port-bow',
];

// A checkbox among the scene controls; greyed when it does not apply.
function SceneToggle({
  id,
  messageId,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  messageId: string;
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={`check-row${disabled ? ' disabled' : ''}`} htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <FormattedMessage id={messageId} />
    </label>
  );
}

function SceneSlider({
  id,
  label,
  value,
  readout,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
}: {
  id: string;
  label: string;
  value: number;
  readout: string;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** shown but inert: the control does not apply to this view */
  disabled?: boolean;
}) {
  return (
    <div className={`theta-control${disabled ? ' disabled' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={readout}
      />
      <span className="theta-readout">{readout}</span>
    </div>
  );
}

/** The profile from the observer's side: mirrored from port. With sky,
 * hull hint and range it matches the 3D view's night. `drag` makes the
 * vessel a handle: grabbing it turns θ, as the 3D view's orbit does. */
function ProfileStage({
  side,
  sky,
  hullHint,
  range,
  drag,
  children,
}: {
  side: ProfileSide;
  sky?: number;
  hullHint?: number;
  range?: number;
  drag?: HTMLAttributes<HTMLDivElement>;
  children: ReactNode;
}) {
  const style: Record<string, string | number> = {};
  if (sky !== undefined) {
    style['--sea-night'] = skyColor(sky / 100);
    style['--sea-below'] = skyColor((sky / 100) * 0.7);
  }
  if (hullHint !== undefined)
    style['--hull-opacity'] = bearingHullOpacity(hullHint / 100, range);
  return (
    <div
      className={`profile-stage${drag ? ' grab' : ''}`}
      data-side={side}
      style={style as CSSProperties}
      {...drag}
    >
      {children}
    </div>
  );
}

// The radius of a light's disc in the flat views, in viewBox units.
const PROFILE_LIGHT_R = 5;
const BEARING_LIGHT_R = 5.5;

/** A display that shares a frame with others: see `frameWith`. */
export type Framed = { facts: FactRecord; lights: DisplayLight[] };

/** Every light the frame must hold: hers and those of the displays she is
 * drawn beside, each placed on the one hull. */
const framed = (hull: Hull, placed: PlacedLight[], others: Framed[]) => [
  ...placed,
  ...others.flatMap((o) =>
    placeLights(o.lights, hull.spec, o.facts, lightCatalog),
  ),
];

function MiniProfile({
  facts,
  lights,
  theta,
  hull = selectHull(facts),
  frameWith = [],
}: {
  facts: FactRecord;
  lights: DisplayLight[];
  theta: number;
  hull?: Hull;
  frameWith?: Framed[];
}) {
  const text = useSceneText();
  const placed = placeLights(lights, hull.spec, facts, lightCatalog);
  const frame = profileFrame(framed(hull, placed, frameWith), PROFILE_LIGHT_R);
  return (
    <ProfileStage side={profileSide(theta)}>
      <svg
        viewBox={viewBox(frame)}
        className="scene-svg"
        role="img"
        aria-label={text.profile(placed, theta)}
      >
        <rect
          x={frame.x}
          y={frame.y}
          width={frame.w}
          height={frame.h}
          fill="var(--sea-night)"
        />
        <line
          x1={frame.x}
          y1={PZ(0)}
          x2={frame.x + frame.w}
          y2={PZ(0)}
          stroke="var(--waterline)"
        />
        <hull.Profile />
        {drawnInProfile(placed, theta).map(({ light: l, x, y, dim }) => (
          <Glow
            key={l.key}
            x={x}
            y={y}
            color={l.color}
            flashing={l.character === 'flashing'}
            dim={dim}
            r={PROFILE_LIGHT_R}
          />
        ))}
      </svg>
    </ProfileStage>
  );
}

/** Her lights alone, as seen from θ: the exam view. Black unless a sky is
 * given; `drag` turns θ by grabbing it. */
function MiniBearing({
  facts,
  litAs = facts,
  lights,
  theta,
  sky,
  drag,
  hideBearing,
  hull = selectHull(facts),
  frameWith = [],
}: {
  facts: FactRecord;
  litAs?: FactRecord;
  lights: DisplayLight[];
  theta: number;
  sky?: number;
  drag?: HTMLAttributes<SVGSVGElement>;
  hideBearing?: boolean;
  hull?: Hull;
  frameWith?: Framed[];
}) {
  const text = useSceneText();
  const placed = placeLights(lights, hull.spec, litAs, lightCatalog);
  const frame = bearingFrame(framed(hull, placed, frameWith), BEARING_LIGHT_R);
  return (
    <svg
      viewBox={viewBox(frame)}
      className={`scene-svg scene-svg-black${drag ? ' grab' : ''}`}
      role="img"
      aria-label={
        hideBearing ? text.lightsAlone(placed, theta) : text.seen(placed, theta)
      }
      {...drag}
    >
      <rect
        x={frame.x}
        y={frame.y}
        width={frame.w}
        height={frame.h}
        fill={sky ? skyColor(sky / 100) : '#000'}
      />
      {drawnFromBearing(placed, theta).map(({ light: l, x, y }) => (
        <Glow
          key={l.key}
          x={x}
          y={y}
          color={l.color}
          flashing={l.character === 'flashing'}
          r={BEARING_LIGHT_R}
        />
      ))}
    </svg>
  );
}

// Field size, in viewBox units, for the 'seen' presentation.
const FIELD_W = 440;
const FIELD_H = 120;
const FIELD_HORIZON = 100;
// A vertical line of lights runs from FIELD_TOP down to FIELD_LOWEST at most:
// they are on her, so they stay above the waterline the horizon draws.
const FIELD_TOP = 20;
const FIELD_LOWEST = FIELD_HORIZON - 14;
const FIELD_STEP = 22;

/** The lights picked so far, on the bearing view's night sea, so the learner
 *  builds what they saw against the sea the Sandbox shows. */
function MiniSeen({
  seen,
  arrangement,
}: {
  seen: SeenLight[];
  arrangement: Arrangement;
}) {
  const step =
    seen.length > 1
      ? Math.min(FIELD_STEP, (FIELD_LOWEST - FIELD_TOP) / (seen.length - 1))
      : FIELD_STEP;
  return (
    <svg
      viewBox={`0 0 ${FIELD_W} ${FIELD_H}`}
      className="scene-svg scene-svg-black"
      aria-hidden="true"
    >
      <rect width={FIELD_W} height={FIELD_H} fill={skyColor(0)} />
      <Seascape width={FIELD_W} height={FIELD_H} horizon={FIELD_HORIZON} />
      {seen.map((l, i) => (
        <Glow
          key={i}
          x={arrangement === 'vertical' ? 220 : 60 + i * 50}
          y={arrangement === 'vertical' ? FIELD_TOP + i * step : 60}
          color={l.color}
          flashing={l.flashing}
          r={6}
        />
      ))}
    </svg>
  );
}

export type SceneProps =
  | {
      facts: FactRecord;
      /** 'full' only: the record her lights are placed by, where it is not
       * `facts`: a composite unit's, which carries the unit's length (24(b)).
       * Her hull and mesh stay those of `facts`. */
      litAs?: FactRecord;
      /** the lights to draw: a display's, plus any optional additions switched on */
      lights: DisplayLight[];
      /** 'full' only: the display's day shapes, drawn in place of the
       * lights when `facts` says it is day */
      shapes?: DisplayShape[];
      /** 'mini' needs only view and theta: 'model' draws her lights alone
       * from θ (the exam view), any other view her profile from θ's side */
      settings: Pick<SceneSettings, 'view' | 'theta'> & Partial<SceneSettings>;
      onChange?: (patch: Partial<SceneSettings>) => void;
      presentation?: 'full' | 'mini';
      /** the view tabs offered; a view outside them shows the first */
      views?: View[];
      /** 'mini' only: draw on this hull rather than the one `facts` selects,
       * so a quiz's options share the asked vessel's silhouette */
      hull?: Hull;
      /** 'mini' only: the displays drawn beside this one, to be compared with
       * it. Given the same list, they share one frame, so one scale: only
       * the lights differ */
      frameWith?: Framed[];
      /** 'mini' with view 'model' only: leave θ and the aspect out of the
       * card's text equivalent, where they are the answer */
      hideBearing?: boolean;
    }
  | {
      /** lights as a learner saw them, before any vessel explains them */
      presentation: 'seen';
      seen: SeenLight[];
      arrangement: Arrangement;
    };

export function Scene(props: SceneProps) {
  if (props.presentation === 'seen')
    return <MiniSeen seen={props.seen} arrangement={props.arrangement} />;
  const {
    facts,
    litAs,
    lights,
    shapes = [],
    settings,
    onChange,
    views = ALL_VIEWS,
    hull,
    frameWith,
    hideBearing,
  } = props;
  if (props.presentation === 'mini')
    return settings.view === 'model' ? (
      <MiniBearing
        facts={facts}
        lights={lights}
        theta={settings.theta}
        hull={hull}
        frameWith={frameWith}
        hideBearing={hideBearing}
      />
    ) : (
      <MiniProfile
        facts={facts}
        lights={lights}
        theta={settings.theta}
        hull={hull}
        frameWith={frameWith}
      />
    );
  return (
    <FullScene
      facts={facts}
      litAs={litAs}
      lights={lights}
      shapes={shapes}
      settings={{ ...DEFAULT_SANDBOX, ...settings }}
      onChange={onChange ?? (() => {})}
      views={views}
    />
  );
}

const LIGHT_COLORS = ['white', 'red', 'green', 'yellow'];

/** The lights of one plan sector in the reader's words. nav-wright hands
 * them over in English, each its colour and the data's term, "red sidelight,
 * white sternlight"; the same pairs are built here from the data to find the
 * light each one names. */
function planLightNames(intl: IntlShape, names: string): string {
  const own = new Map<string, string>();
  for (const color of LIGHT_COLORS)
    for (const [id, light] of Object.entries(lightCatalog.lights)) {
      const key = `${color} ${light.term}`;
      // both sidelights share one term: the one of this colour is meant
      if (own.has(key) && light.color !== color) continue;
      own.set(
        key,
        intl.formatMessage(
          { id: 'sandbox.display.light.colored' },
          {
            color: intl.formatMessage({ id: `color.${color}` }),
            light: intl
              .formatMessage({ id: `light.${id.replace(/^light:/, '')}` })
              .toLocaleLowerCase(intl.locale),
          },
        ),
      );
    }
  return names
    .split(', ')
    .map((n) => own.get(n) ?? n)
    .join(', ');
}

export function useSceneLabels(): ModelLabels {
  const intl = useIntl();
  return useMemo(
    () => ({
      bearingAlt: (theta) =>
        intl.formatMessage({ id: 'scene.bearing.alt' }, { theta }),
      bearingNoLights: intl.formatMessage({ id: 'scene.bearing.noLights' }),
      bearingThetaLabel: intl.formatMessage({ id: 'scene.bearing.thetaLabel' }),
      bearingThetaValue: (theta, aspect) =>
        intl.formatMessage(
          { id: 'scene.bearing.thetaValue' },
          { theta, aspect },
        ),
      aspect: Object.fromEntries(
        ASPECTS.map((a) => [a, intl.formatMessage({ id: `aspect.${a}` })]),
      ) as Record<Aspect, string>,
      planAlt: intl.formatMessage({ id: 'scene.plan.alt' }),
      planShapesAlt: intl.formatMessage({ id: 'scene.plan.shapes' }),
      planAbaftBeam: intl.formatMessage({ id: 'scene.plan.abaftBeam' }),
      planRose: {
        ahead: intl.formatMessage({ id: 'scene.plan.rose.ahead' }),
        starboard: intl.formatMessage({ id: 'scene.plan.rose.starboard' }),
        astern: intl.formatMessage({ id: 'scene.plan.rose.astern' }),
        port: intl.formatMessage({ id: 'scene.plan.rose.port' }),
      },
      planSector: (names, from, to) =>
        intl.formatMessage(
          { id: 'scene.plan.sector' },
          { lights: planLightNames(intl, names), from, to },
        ),
      profileAlt: intl.formatMessage({ id: 'scene.profile.alt' }),
      modelAlt: intl.formatMessage({ id: 'scene.benchy.alt' }),
      modelTiltLabel: intl.formatMessage({ id: 'scene.benchy.tiltLabel' }),
      modelTiltValue: (tilt) =>
        intl.formatMessage({ id: 'scene.benchy.tiltValue' }, { tilt }),
    }),
    [intl],
  );
}

function usePlaced(
  facts: FactRecord,
  lights: DisplayLight[],
  shapes: DisplayShape[] = [],
  litAs: FactRecord = facts,
) {
  const hull = useMemo(() => selectHull(facts), [facts]);
  const placed = useMemo(
    () => placeLights(lights, hull.spec, litAs, lightCatalog),
    [lights, hull, litAs],
  );
  // day shapes are drawn only by day; the engine names none at night
  const day = isDay(facts);
  const placedShapes = useMemo(
    () => (day ? placeShapes(shapes, hull.spec, facts) : []),
    [day, shapes, hull, facts],
  );
  return { hull, placed, day, placedShapes };
}

/** Her profile by day, from θ's side: the daylight ground, her day shapes
 * on the mast and no lights (nav-wright's day; ruling card
 * 179218534932c5ced2's default). The 3D view has no day, so the Sandbox
 * draws this in its place; grabbing her turns θ as the 3D view does. */
function DayProfile({
  hull,
  placed,
  shapes,
  facts,
  theta,
  labels,
  drag,
}: {
  hull: Hull;
  placed: ReturnType<typeof placeLights>;
  shapes: PlacedShape[];
  facts: FactRecord;
  theta: number;
  labels: ModelLabels;
  drag?: HTMLAttributes<HTMLDivElement>;
}) {
  return (
    <div className="profile-stage day-stage grab" {...drag}>
      <ProfileView
        hull={hull}
        placed={placed}
        facts={facts}
        labels={labels}
        time="day"
        shapes={shapes}
        side={profileSide(theta)}
      />
    </div>
  );
}

/** The bearing view on its own, lights only, for a layout that shows it
 * beside the scene: grabbing it turns θ like the views it sits beside. */
export function BearingAside({
  facts,
  litAs,
  lights,
  theta,
  onTheta,
  sky,
}: {
  facts: FactRecord;
  /** as the scene's: the record her lights are placed by, if not `facts` */
  litAs?: FactRecord;
  lights: DisplayLight[];
  theta: number;
  onTheta: (theta: number) => void;
  sky?: number;
}) {
  const drag = useDragRotate<SVGSVGElement>(theta, (t) =>
    onTheta(wrapDegrees(t)),
  );
  // lights only, and by day the views hide her lights: say so rather than
  // draw an empty sea
  if (isDay(facts))
    return (
      <p className="elim bearing-day">
        <FormattedMessage id="scene.aside.day" />
      </p>
    );
  return (
    <MiniBearing
      facts={facts}
      litAs={litAs}
      lights={lights}
      theta={theta}
      sky={sky}
      drag={drag}
    />
  );
}

/** The overhead arcs on their own, for a layout that shows them beside the scene. */
export function Arcs({
  facts,
  lights,
  shapes,
  theta,
  onTheta,
}: {
  facts: FactRecord;
  lights: DisplayLight[];
  /** the display's day shapes, marked from above by day */
  shapes?: DisplayShape[];
  theta: number;
  onTheta: (theta: number) => void;
}) {
  const labels = useSceneLabels();
  const { hull, placed, day, placedShapes } = usePlaced(facts, lights, shapes);
  return (
    <PlanView
      hull={hull}
      placed={placed}
      theta={theta}
      onTheta={onTheta}
      labels={labels}
      time={day ? 'day' : 'night'}
      shapes={placedShapes}
    />
  );
}

export const ALL_VIEWS: View[] = ['model', 'plan'];

// The tabs are views of one vessel, so each draws the same controls; one
// that does not apply to the view stays in place, disabled.
function FullScene({
  facts,
  litAs,
  lights,
  shapes,
  settings,
  onChange,
  views,
}: {
  facts: FactRecord;
  litAs?: FactRecord;
  lights: DisplayLight[];
  shapes: DisplayShape[];
  settings: SceneSettings;
  onChange: (patch: Partial<SceneSettings>) => void;
  views: View[];
}) {
  const intl = useIntl();
  const sceneLabels = useSceneLabels();
  const { hull, placed, day, placedShapes } = usePlaced(
    facts,
    lights,
    shapes,
    litAs,
  );
  const view = views.includes(settings.view) ? settings.view : views[0];
  // by day the 3D tab draws her day profile: the night-sea controls (hull
  // hint, range, sky, sea) and the mesh do not apply to it
  const dayProfile = day && view === 'model';
  const side = profileSide(settings.theta);
  const onTheta = (t: number) => onChange({ theta: wrapDegrees(t) });
  const stageDrag = useDragRotate<HTMLDivElement>(settings.theta, onTheta);
  const percentText = (v: number): string =>
    intl.formatNumber(v / 100, { style: 'percent' });
  const variants = useMemo(() => modelVariants(facts), [facts]);
  const meshVariant =
    variants.find((v) => v.name === settings.mesh) ?? variants[0];
  const meshUrl = meshVariant?.url ?? FALLBACK_MODEL_URL;
  const nightOff = view === 'plan' || dayProfile;
  const meshOff = nightOff;
  // the strict exam view: her lights on black, the night sea's sliders kept
  // for when the seascape comes back
  const lightsOnly = view === 'model' && settings.lightsOnly;
  const seaOff = nightOff || lightsOnly;
  // the scene's text equivalent: her display, then what θ shows of it, top
  // to bottom only: the 3D camera lays the lights out across in its own
  // perspective, which the flat bearing view's left and right would misstate
  const lightText = useLightText();
  const shapeText = useShapeText();
  const text = useSceneText();
  const descId = useId();
  const description = day
    ? intl.formatMessage(
        { id: 'scene.text.day' },
        { display: shapeText(shapes) },
      )
    : intl.formatMessage(
        { id: 'scene.text.full' },
        {
          display: lightText(lights),
          seen: text.seen(placed, settings.theta, { across: false }),
        },
      );

  return (
    <div className="panel scene-panel">
      {views.length > 1 && (
        <div
          className="view-tabs"
          role="tablist"
          onKeyDown={rovingKeyDown}
          aria-label={intl.formatMessage({ id: 'view.label' })}
        >
          {views.map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              tabIndex={view === v ? 0 : -1}
              className={`view-tab${view === v ? ' active' : ''}`}
              onClick={() => onChange({ view: v })}
            >
              <FormattedMessage id={`view.${v}`} />
            </button>
          ))}
        </div>
      )}
      <p id={descId} className="sr-only">
        {description}
      </p>
      <div
        className="scene-main"
        role="group"
        aria-label={intl.formatMessage({ id: `view.${view}` })}
        aria-describedby={descId}
      >
        {/* unreachable: no tab offers 'profile' (refs #218) */}
        {view === 'profile' && (
          <>
            <ProfileStage
              side={side}
              sky={settings.sky}
              hullHint={settings.hullHint}
              range={settings.range}
              drag={stageDrag}
            >
              <MeshProfileView
                modelUrl={meshUrl}
                hull={hull}
                placed={seenFrom(placed, side)}
                facts={facts}
                labels={sceneLabels}
              />
            </ProfileStage>
            <p className="profile-side">
              <FormattedMessage id={`scene.profile.side.${side}`} />
            </p>
          </>
        )}
        {dayProfile && (
          <DayProfile
            hull={hull}
            placed={placed}
            shapes={placedShapes}
            facts={facts}
            theta={settings.theta}
            labels={sceneLabels}
            drag={stageDrag}
          />
        )}
        {view === 'model' && !dayProfile && (
          <BearingModelView
            modelUrl={meshUrl}
            mesh={meshVariant?.record}
            hull={hull}
            placed={placed}
            facts={facts}
            theta={settings.theta}
            onTheta={onTheta}
            tilt={settings.tilt}
            onTilt={(t) => onChange({ tilt: t })}
            hullHint={lightsOnly ? 0 : settings.hullHint / 100}
            range={settings.range}
            sky={lightsOnly ? 0 : settings.sky / 100}
            sea={lightsOnly ? 0 : settings.sea / 100}
            seascape={!lightsOnly && settings.horizon > 0}
            horizonGlow={settings.horizon / 100}
            reflection={lightsOnly ? 0 : settings.reflection / 100}
            chop={settings.waves / 100}
            bloom={lightsOnly ? 0 : settings.bloom / 100}
            lightsOnHull={lightsOnly ? 0 : settings.hullLight / 100}
            moon={settings.moon / 100}
            labels={sceneLabels}
          />
        )}
        {view === 'plan' && (
          <PlanView
            hull={hull}
            placed={placed}
            theta={settings.theta}
            onTheta={onTheta}
            labels={sceneLabels}
            time={day ? 'day' : 'night'}
            shapes={placedShapes}
          />
        )}
        {/* the 3D view draws its own dial and tilt; the flat views borrow
              the same dial, and tilt waits for the camera there */}
        {(view !== 'model' || dayProfile) && (
          <>
            <ThetaControl
              theta={settings.theta}
              onTheta={onTheta}
              labels={sceneLabels}
              plan={hull.plan}
            />
            <SceneSlider
              id="tilt"
              label={sceneLabels.modelTiltLabel}
              value={settings.tilt}
              readout={`${Math.round(settings.tilt)}°`}
              max={MAX_TILT}
              disabled
              onChange={(t) => onChange({ tilt: t })}
            />
          </>
        )}
        <SceneToggle
          id="lights-only"
          messageId="scene.lightsOnly"
          checked={lightsOnly}
          disabled={view !== 'model' || nightOff}
          onChange={(on) => onChange({ lightsOnly: on })}
        />
        <SceneSlider
          id="hull-hint"
          label={intl.formatMessage({ id: 'scene.hullHint' })}
          value={settings.hullHint}
          readout={
            settings.hullHint === 0
              ? intl.formatMessage({ id: 'scene.hullHint.off' })
              : percentText(settings.hullHint)
          }
          disabled={seaOff}
          onChange={(v) => onChange({ hullHint: v })}
        />
        <SceneSlider
          id="range"
          label={intl.formatMessage({ id: 'scene.range' })}
          value={settings.range}
          min={RANGE_MIN_NM}
          max={RANGE_MAX_NM}
          step={RANGE_STEP_NM}
          readout={intl.formatMessage(
            { id: 'scene.range.value' },
            {
              range: intl.formatNumber(settings.range, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }),
            },
          )}
          disabled={seaOff}
          onChange={(v) => onChange({ range: v })}
        />
        <SceneSlider
          id="sky"
          label={intl.formatMessage({ id: 'scene.sky' })}
          value={settings.sky}
          readout={percentText(settings.sky)}
          disabled={seaOff}
          onChange={(v) => onChange({ sky: v })}
        />
        <SceneSlider
          id="sea"
          label={intl.formatMessage({ id: 'scene.sea' })}
          value={settings.sea}
          readout={percentText(settings.sea)}
          disabled={seaOff}
          onChange={(v) => onChange({ sea: v })}
        />
        <details className="night-settings">
          <summary>
            <FormattedMessage id="scene.night" />
          </summary>
          {NIGHT_KEYS.map((key) => (
            <SceneSlider
              key={key}
              id={key}
              label={intl.formatMessage({ id: `scene.night.${key}` })}
              value={settings[key]}
              readout={percentText(settings[key])}
              // waves only break up a reflection
              disabled={seaOff || (key === 'waves' && settings.reflection === 0)}
              onChange={(v) => onChange({ [key]: v })}
            />
          ))}
        </details>
        <label className="check-row" htmlFor="mesh">
          <FormattedMessage id="scene.mesh" />
          <select
            id="mesh"
            value={
              variants.some((v) => v.name === settings.mesh)
                ? settings.mesh
                : ''
            }
            disabled={meshOff}
            onChange={(e) => onChange({ mesh: e.target.value })}
          >
            {variants.map((v, i) => (
              <option key={v.name} value={i === 0 ? '' : v.name}>
                {v.fits
                  ? v.label
                  : intl.formatMessage(
                      { id: 'scene.mesh.scaled' },
                      { name: v.label },
                    )}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={meshOff}
            aria-label={intl.formatMessage({ id: 'scene.mesh.prev' })}
            onClick={() =>
              onChange({ mesh: stepMesh(facts, settings.mesh, -1) })
            }
          >
            {'‹'}
          </button>
          <button
            type="button"
            disabled={meshOff}
            aria-label={intl.formatMessage({ id: 'scene.mesh.next' })}
            onClick={() =>
              onChange({ mesh: stepMesh(facts, settings.mesh, 1) })
            }
          >
            {'›'}
          </button>
        </label>
      </div>
    </div>
  );
}
