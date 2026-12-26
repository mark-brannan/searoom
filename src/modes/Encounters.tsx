// Encounters: two vessels in one scene (searoom#91). The situation record
// (colregs ADR 0005: self, other, pair) is the state; the plan draws both
// vessels with their arcs, vectors and the line of bearing, and the bearing
// view is what own ship sees of the target: θ comes from the pair geometry,
// so turning the target turns which of her lights own ship sees. Below
// them, every key of the record as a control (searoom#95), the derived ones
// following what they are derived from. Between them, the roles panel
// (searoom#128): which encounter this is, who gives way and by which
// paragraph, the manoeuvre that asks for and the one it bars, both drawn on
// the plan (searoom#129), what own ship must do now and why not another
// verdict; in a channel or a traffic scheme, the paragraphs of its Rule
// (searoom#132). In restricted visibility (searoom#131) the plan is a radar
// picture, the bearing view has nothing in it, and Rule 19 takes the place of
// the verdict. Then the entries that fired, and the raw record and
// evaluation in the drawer.
// Above the pair, the run (searoom#96): the scene, the bearing view and the
// readouts show the record at the run's time, own ship under the learner's
// helm; the controls below set its start. Or the run is a recording: then
// everything is read off its sample at that time, there is no helm and the
// controls are away until it is closed.

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  BearingView,
  SceneView,
  bearingLabel,
  bearingTheta,
} from 'nav-wright';
import type { SceneVessel } from 'nav-wright';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { canPlay, runLength, situationAt, withOrder } from '../engine/kinematics';
import type { HelmOrder } from '../engine/kinematics';
import { phaseHistory, phasesAt, recordRun, sampleAt, traceLength } from '../engine/trace';
import type { Trace } from '../engine/trace';
import type { FactRecord } from '../engine/types';
import {
  pairScene,
  sightingOf,
  statesRestricted,
  targetHeadingFor,
  withDerived,
  withRestricted,
  withTargetHeading,
} from '../engine/situation';
import type { Situation } from '../engine/situation';
import { useSceneLabels } from '../components/Scene';
import { VECTOR_MINUTES, sceneVessel } from '../components/sceneVessel';
import { SituationControls } from '../components/SituationControls';
import { EncounterPlayer } from '../components/EncounterPlayer';
import { PhaseHistory } from '../components/PhaseHistory';
import { Recordings } from '../components/Recordings';
import type { Recording } from '../components/Recordings';
import { RolesPanel } from '../components/RolesPanel';
import { ManoeuvreOverlay } from '../components/ManoeuvreOverlay';
import { ManoeuvreKey, ManoeuvreLines } from '../components/ManoeuvreGuidance';
import { RadarPlot } from '../components/RadarPlot';
import { UnseenView, VisibilityControl } from '../components/RestrictedVisibility';
import { RulesPanel } from '../components/RulesPanel';
import { WaterRules } from '../components/WaterRules';
import { DataDrawer } from '../components/DataDrawer';
import { encounterIn } from '../engine/encounter';
import { currentStep, guidanceFor, windFrom } from '../engine/manoeuvre';
import { rovingKeyDown } from '../components/roving';
import { situationPairs } from '../state/urlState';
import { usePatch, useJurisdiction, useSlice } from '../state/store';

const NM = 1852;
/** The bearing view's hull hint: the Sandbox's default strength. */
const HULL_HINT = 0.3;
/** A vessel's hull and placed lights, from the shared scene vessel. Null for a
 * fact record the engine refuses, as a half-built one from the controls can be. */
function vesselLook(
  jurisdiction: string,
  facts: FactRecord,
): Pick<SceneVessel, 'hull' | 'placed'> | null {
  const v = sceneVessel(jurisdiction, facts, 0, undefined);
  return v && { hull: v.hull, placed: v.placed };
}

/** A run of the encounter from `from`: the time into it and the helm orders. */
interface Run {
  from: Situation;
  t: number;
  orders: HelmOrder[];
  playing: boolean;
}
const freshRun = (from: Situation): Run => ({ from, t: 0, orders: [], playing: false });
/** The playback speed a run opens at: a crossing at two miles takes about 15 s. */
const OPENING_RATE = 30;

/**
 * The run of the encounter whose start is `start`, or the replay of
 * `recording`, played in real time at `rate` while it plays. A new start or
 * recording begins a new run.
 */
function useRun(situation: Situation, recording: Trace | null) {
  const start = recording ? recording.samples[0]!.situation : situation;
  const [state, setState] = useState(() => freshRun(start));
  const [rate, setRate] = useState(OPENING_RATE);
  const run = state.from === start ? state : freshRun(start);
  if (run !== state) setState(run);
  const length = useMemo(
    () => (recording ? traceLength(recording) : runLength(start, run.orders)),
    [recording, start, run.orders],
  );
  useEffect(() => {
    if (!run.playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // a hidden tab draws no frames: the time away is not played
      const dt = (Math.min(250, Math.max(0, now - last)) / 1000) * rate;
      last = now;
      setState((r) => {
        if (!r.playing) return r;
        const t = Math.min(length, r.t + dt);
        return { ...r, t, playing: t < length };
      });
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [run.playing, rate, length]);
  const played = useMemo(
    () =>
      recording
        ? sampleAt(recording, run.t)
        : canPlay(start)
          ? situationAt(start, run.orders, run.t)
          : start,
    [recording, start, run.orders, run.t],
  );
  return {
    run,
    played,
    length,
    rate,
    setRate,
    setPlaying: (playing: boolean) => setState((r) => ({ ...r, playing })),
    seek: (t: number) => setState((r) => ({ ...r, t: Math.max(0, Math.min(length, t)) })),
    restart: () => setState(freshRun(start)),
    helm: (order: Omit<HelmOrder, 'atS'>) =>
      setState((r) => ({ ...r, orders: withOrder(r.orders, { ...order, atS: r.t }) })),
  };
}

/** The course own ship was last ordered to by `t`, else `heading`, hers now:
 * a start that states her turning has moved it. */
function orderedCourse(heading: number, orders: readonly HelmOrder[], t: number) {
  let course = heading;
  for (const o of [...orders].sort((a, b) => a.atS - b.atS))
    if (o.atS <= t && o.headingDeg !== undefined) course = o.headingDeg;
  return course;
}

const sameSituation = (a: Situation, b: Situation) =>
  new URLSearchParams(situationPairs(a)).toString() ===
  new URLSearchParams(situationPairs(b)).toString();

function EncounterPresets({
  situation,
  onPick,
}: {
  /** null while a recording is replayed: no preset is on */
  situation: Situation | null;
  onPick: (s: Situation) => void;
}) {
  const intl = useIntl();
  // a preset in fog is still the preset
  const inSight =
    situation && sightingOf(situation) === 'restricted'
      ? withRestricted(situation, false)
      : situation;
  const current =
    inSight && ENCOUNTER_PRESETS.find((p) => sameSituation(inSight, p.situation))?.id;
  // one radio group, as the Sandbox's gallery is: arrows, Home and End move
  return (
    <div
      className="presets encounter-presets"
      role="radiogroup"
      onKeyDown={rovingKeyDown}
      aria-label={intl.formatMessage({ id: 'encounters.presets.label' })}
    >
      {ENCOUNTER_PRESETS.map((p) => {
        const on = current === p.id;
        return (
          <button
            key={p.id}
            type="button"
            className={`preset-card${on ? ' active' : ''}`}
            role="radio"
            aria-checked={on}
            tabIndex={(current ?? ENCOUNTER_PRESETS[0]!.id) === p.id ? 0 : -1}
            data-preset={p.id}
            onClick={() => onPick(p.situation)}
          >
            <span className="preset-name">
              {intl.formatMessage({ id: `encounters.preset.${p.id}` })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Encounters() {
  const intl = useIntl();
  const jurisdiction = useJurisdiction();
  const { situation, direct } = useSlice('encounters');
  // a recording replays over the situation it was opened on, so a new one,
  // from the presets or the URL, closes it
  const [opened, setOpened] = useState<(Recording & { over: Situation }) | null>(null);
  const recording = opened?.over === situation ? opened : null;
  const player = useRun(situation, recording?.trace ?? null);
  const { played, run } = player;
  // whether the situation set up is in fog, and whether the one shown is
  const sighting = sightingOf(situation);
  const restricted = sightingOf(played) === 'restricted';
  const patchApp = usePatch();
  // every change brings the derived keys along, so the record agrees with itself
  const setSituation = useCallback(
    (s: Situation) => patchApp({ encounters: { situation: withDerived(s, direct) } }),
    [patchApp, direct],
  );
  // the controls change the record and what is set directly as one
  const change = useCallback(
    (s: Situation, d: string[]) => {
      // a vessel picked in fog is in it too, until the two are put in sight
      const kept =
        statesRestricted(situation) && sightingOf(s) === 'restricted'
          ? withRestricted(s, true)
          : s;
      patchApp({ encounters: { direct: d, situation: withDerived(kept, d) } });
    },
    [patchApp, situation],
  );
  // the stage of Rule 17 picked under the plan; a new preset opens afresh
  const [stage, setStage] = useState<string | null>(null);
  // a preset is a whole situation: nothing in it is set directly. The
  // visibility stays as it is, so the presets can be compared in fog
  const pickPreset = useCallback(
    (s: Situation) => {
      setStage(null);
      setOpened(null);
      patchApp({
        encounters: {
          situation: sighting === 'restricted' ? withRestricted(s, true) : s,
          direct: [],
        },
      });
    },
    [patchApp, sighting],
  );
  const labels = useSceneLabels();
  const sceneLabels = useMemo(
    () => ({
      ...labels,
      planAlt: intl.formatMessage({ id: 'encounters.plan.alt' }),
    }),
    [labels, intl],
  );
  const scene = useMemo(() => pairScene(played), [played]);
  // a run moves the vessels, never what they are, so their lights hold
  const ownFacts = played.self.fact;
  const ownLook = useMemo(
    () => vesselLook(jurisdiction, ownFacts),
    [jurisdiction, ownFacts],
  );
  const targetFacts = played.other?.fact;
  const targetLook = useMemo(
    () => (targetFacts ? vesselLook(jurisdiction, targetFacts) : null),
    [jurisdiction, targetFacts],
  );
  const own =
    scene && ownLook
      ? { ...ownLook, heading: scene.ownHeading, speedMps: scene.ownSpeedMps }
      : null;
  const target =
    scene && targetLook
      ? { ...targetLook, heading: scene.targetHeading, speedMps: scene.targetSpeedMps }
      : null;

  // the live run as a recording, made afresh when the start or an order
  // changes. That is some 30 ms of engine work, so it follows a dragged
  // control instead of holding it up, and until it has caught up the phases
  // are read off the instant
  const live = useMemo(
    () =>
      recording || restricted
        ? null
        : { start: situation, orders: run.orders, length: player.length },
    [recording, restricted, situation, run.orders, player.length],
  );
  const settled = useDeferredValue(live);
  const caughtUp = settled === live;
  const recorded = useMemo(
    () =>
      settled && recordRun(jurisdiction, settled.start, settled.orders, settled.length),
    [jurisdiction, settled],
  );
  const trace = recording?.trace ?? (live && recorded);
  const history = useMemo(
    () => trace && phaseHistory(jurisdiction, trace),
    [jurisdiction, trace],
  );
  const encounter = useMemo(() => {
    const now = encounterIn(jurisdiction, played);
    // one instant cannot show a change of heading; the run can
    return now && history && caughtUp ? { ...now, phases: phasesAt(history, run.t) } : now;
  }, [jurisdiction, played, history, caughtUp, run.t]);
  // the wind holds still through a run, so it is read once, from the start; a
  // recording states its own at each sample
  const windAt = recording ? played : situation;
  const wind = useMemo(() => windFrom(windAt), [windAt]);
  const guidance = useMemo(
    () => encounter && guidanceFor(jurisdiction, played, encounter, wind),
    [jurisdiction, played, encounter, wind],
  );
  const steps = guidance && 'steps' in guidance ? guidance : null;
  // the stage picked, or the one the engine finds her at
  const step =
    steps?.steps.find((x) => x.cite === stage) ??
    steps?.steps.find((x) => x.cite === currentStep(steps, encounter!));
  // a record the engine refuses says so, never a silently missing panel
  const verdict = encounter ? (
    <>
      <RolesPanel situation={played} encounter={encounter} jurisdiction={jurisdiction}>
        <ManoeuvreLines
          guidance={guidance!}
          step={step}
          jurisdiction={jurisdiction}
          lengthM={Number(played[steps?.seat ?? 'self']?.fact['fact:length_m'] ?? 50)}
        />
      </RolesPanel>
      <WaterRules
        situation={played}
        evaluation={encounter.evaluation}
        jurisdiction={jurisdiction}
      />
      <RulesPanel
        evaln={encounter.evaluation}
        jurisdiction={jurisdiction}
        titleId="encounters.rules.title"
        explainId="encounters.rules.explain"
      />
    </>
  ) : (
    <p className="panel" role="status">
      <FormattedMessage id="encounters.unevaluated" />
    </p>
  );
  const drawer = (
    <DataDrawer
      jurisdiction={jurisdiction}
      records={[
        { titleId: 'drawer.situation', value: played },
        ...(encounter
          ? [
              { titleId: 'drawer.evaluation', value: encounter.evaluation },
              { titleId: 'drawer.phases', value: encounter.phases },
            ]
          : []),
      ]}
    />
  );

  const presets = (
    <EncounterPresets situation={recording ? null : situation} onPick={pickPreset} />
  );
  const recordings = (
    <Recordings
      jurisdiction={jurisdiction}
      playing={recording}
      run={live && recorded}
      onReplay={(r) => {
        setStage(null);
        setOpened({ ...r, over: situation });
      }}
      onClose={() => {
        setStage(null);
        setOpened(null);
      }}
    />
  );
  const phases = history && (
    <PhaseHistory history={history} t={run.t} length={player.length} />
  );
  const visibility = !recording && (
    <VisibilityControl
      sighting={sighting}
      assumed={sighting === 'restricted' && !statesRestricted(situation)}
      onRestricted={(on) => {
        setStage(null);
        setSituation(withRestricted(situation, on));
      }}
    />
  );
  const controls = !recording && (
    <SituationControls
      situation={situation}
      direct={direct}
      onChange={change}
    />
  );
  const altering = played.self.act?.['act:alter_course'];
  const steered = !recording && !restricted && scene && canPlay(situation);
  const playback = (recording || steered) && (
    <EncounterPlayer
      t={run.t}
      length={player.length}
      playing={run.playing}
      rate={player.rate}
      onPlaying={player.setPlaying}
      onSeek={player.seek}
      onRestart={player.restart}
      onRate={player.setRate}
      helm={
        steered
          ? {
              heading: scene.ownHeading,
              ordered: orderedCourse(scene.ownHeading, run.orders, run.t),
              sog: played.self.kin?.['kin:sog_kn'] ?? 0,
              turning:
                altering === 'alter_course:starboard'
                  ? 'starboard'
                  : altering === 'alter_course:port'
                    ? 'port'
                    : undefined,
              onHelm: player.helm,
            }
          : undefined
      }
      cpaM={played.pair?.geo?.['geo:cpa_m']}
      tcpaS={played.pair?.geo?.['geo:tcpa_s']}
      bearingRate={played.pair?.geo?.['geo:bearing_change_deg_min']}
    />
  );
  if (!scene || !own || !target)
    return (
      <div className="encounters">
        {presets}
        {visibility}
        <p className="panel" role="status">
          <FormattedMessage id="encounters.incomplete" />
        </p>
        {playback}
        {recordings}
        {phases}
        {encounter && verdict}
        {controls}
        {drawer}
      </div>
    );

  // what own ship sees: the bearing of own ship off the target's bow
  const theta = Math.round(
    bearingTheta({
      ownHeading: scene.ownHeading,
      targetHeading: scene.targetHeading,
      relativeBearing: scene.relativeBearing,
      rangeM: scene.rangeM,
    }),
  );
  const aspect = labels.aspect[bearingLabel(theta)];
  // turning the dial turns the target, never own ship or the line of bearing;
  // she holds her heading through a run, so the turn is the start's, and the
  // run begins again. Once a run has moved or own ship has been ordered, the
  // θ shown is the played scene's, not the start's: the dial holds still
  // until "Start again" takes the run back to its start with no orders
  const onTheta = (t: number) => {
    if (recording || run.t > 0 || run.orders.length > 0) return;
    const heading = targetHeadingFor(situation, t);
    if (heading !== undefined) setSituation(withTargetHeading(situation, heading));
  };

  // without sight of her there is no plan of her and nothing in the bearing
  // view: radar gives a bearing and a range, and plotting them her course
  const key = steps && step && <ManoeuvreKey guidance={steps} step={step} onStep={setStage} />;
  if (restricted)
    return (
      <div className="encounters">
        {presets}
        {visibility}
        {playback}
        {recordings}
        <div className="encounters-grid">
          <RadarPlot scene={scene} step={step}>
            {key}
          </RadarPlot>
          <UnseenView jurisdiction={jurisdiction} facts={scene.targetFacts} />
        </div>
        {phases}
        {verdict}
        {controls}
        {drawer}
      </div>
    );

  return (
    <div className="encounters">
      {presets}
      {visibility}
      {/* quiet while a run plays: a seek, a pause or an order reads once */}
      <p className="encounter-readout" aria-live={run.playing ? 'off' : 'polite'}>
        <FormattedMessage
          id="encounters.readout"
          values={{
            bearing: Math.round(scene.relativeBearing),
            range: (scene.rangeM / NM).toFixed(1),
            heading: Math.round(scene.targetHeading),
            aspect,
          }}
        />
      </p>
      {playback}
      {recordings}
      <div className="encounters-grid">
        <section className="panel encounter-plan">
          <h2>
            <FormattedMessage id="encounters.plan.title" />
          </h2>
          <div className="encounter-plan-stack">
            <SceneView
              own={own}
              target={target}
              relativeBearing={scene.relativeBearing}
              rangeM={scene.rangeM}
              cpa={scene.cpa}
              env={scene.env}
              labels={sceneLabels}
              vectorMinutes={VECTOR_MINUTES}
            />
            <ManoeuvreOverlay
              step={step}
              wind={wind}
              own={own}
              target={target}
              relativeBearing={scene.relativeBearing}
              rangeM={scene.rangeM}
            />
          </div>
          {key}
          <p className="encounter-legend">
            <FormattedMessage
              id="encounters.plan.legend"
              values={{ minutes: VECTOR_MINUTES }}
            />
            {wind && (
              <>
                {' '}
                <FormattedMessage
                  id="encounters.manoeuvre.windNote"
                  values={{ spread: Math.round(wind.spreadDeg) }}
                />
              </>
            )}
          </p>
        </section>
        <section className="panel bearing-panel encounter-bearing">
          <h2>
            <FormattedMessage id="encounters.bearing.title" />
          </h2>
          <BearingView
            hull={target.hull}
            placed={target.placed}
            theta={theta}
            onTheta={onTheta}
            hullHint={HULL_HINT}
            range={scene.rangeM / NM}
            labels={labels}
          />
        </section>
      </div>
      {phases}
      {verdict}
      {controls}
      {drawer}
    </div>
  );
}
