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

import { useCallback, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  BearingView,
  SceneView,
  bearingLabel,
  bearingTheta,
  selectHull,
} from 'nav-wright';
import type { SceneVessel } from 'nav-wright';
import { lights as lightCatalog } from '../data/colregs';
import { ENCOUNTER_PRESETS } from '../data/encounterPresets';
import { evaluateSignalsIn } from '../engine/evaluate';
import type { FactRecord } from '../engine/types';
import {
  pairScene,
  sightingOf,
  targetHeadingFor,
  withDerived,
  withRestricted,
  withTargetHeading,
} from '../engine/situation';
import type { Situation } from '../engine/situation';
import { placeLights } from '../render/navWright';
import { useSceneLabels } from '../components/Scene';
import { SituationControls } from '../components/SituationControls';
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
/** How far ahead each vessel's course vector reaches: nav-wright's default. */
const VECTOR_MINUTES = 6;

/** A vessel as the scene draws her: her hull and the lights of her first
 * lawful display, placed on it. Null for a fact record the engine refuses,
 * as a half-built one from the controls can be. */
function sceneVessel(
  jurisdiction: string,
  facts: FactRecord,
  heading: number,
  speedMps: number | undefined,
): SceneVessel | null {
  try {
    const hull = selectHull(facts);
    const lights = evaluateSignalsIn(jurisdiction, facts).displays[0]?.lights ?? [];
    return {
      hull,
      placed: placeLights(lights, hull.spec, facts, lightCatalog),
      heading,
      speedMps,
    };
  } catch {
    return null;
  }
}

const sameSituation = (a: Situation, b: Situation) =>
  new URLSearchParams(situationPairs(a)).toString() ===
  new URLSearchParams(situationPairs(b)).toString();

function EncounterPresets({
  situation,
  onPick,
}: {
  situation: Situation;
  onPick: (s: Situation) => void;
}) {
  const intl = useIntl();
  // a preset in fog is still the preset
  const inSight =
    sightingOf(situation) === 'restricted' ? withRestricted(situation, false) : situation;
  const current = ENCOUNTER_PRESETS.find((p) => sameSituation(inSight, p.situation))?.id;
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
  const sighting = sightingOf(situation);
  const restricted = sighting === 'restricted';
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
        restricted && s.pair?.geo?.['geo:in_sight'] === false ? withRestricted(s, true) : s;
      patchApp({ encounters: { direct: d, situation: withDerived(kept, d) } });
    },
    [patchApp, restricted],
  );
  // the stage of Rule 17 picked under the plan; a new preset opens afresh
  const [stage, setStage] = useState<string | null>(null);
  // a preset is a whole situation: nothing in it is set directly. The
  // visibility stays as it is, so the presets can be compared in fog
  const pickPreset = useCallback(
    (s: Situation) => {
      setStage(null);
      patchApp({
        encounters: { situation: restricted ? withRestricted(s, true) : s, direct: [] },
      });
    },
    [patchApp, restricted],
  );
  const labels = useSceneLabels();
  const sceneLabels = useMemo(
    () => ({
      ...labels,
      planAlt: intl.formatMessage({ id: 'encounters.plan.alt' }),
    }),
    [labels, intl],
  );
  const scene = useMemo(() => pairScene(situation), [situation]);
  const own = useMemo(
    () =>
      scene &&
      sceneVessel(jurisdiction, scene.ownFacts, scene.ownHeading, scene.ownSpeedMps),
    [jurisdiction, scene],
  );
  const target = useMemo(
    () =>
      scene &&
      sceneVessel(
        jurisdiction,
        scene.targetFacts,
        scene.targetHeading,
        scene.targetSpeedMps,
      ),
    [jurisdiction, scene],
  );

  const encounter = useMemo(
    () => encounterIn(jurisdiction, situation),
    [jurisdiction, situation],
  );
  const guidance = useMemo(
    () => encounter && guidanceFor(jurisdiction, situation, encounter),
    [jurisdiction, situation, encounter],
  );
  const steps = guidance && 'steps' in guidance ? guidance : null;
  // the stage picked, or the one the engine finds her at
  const step =
    steps?.steps.find((x) => x.cite === stage) ??
    steps?.steps.find((x) => x.cite === currentStep(steps, encounter!));
  const wind = useMemo(() => windFrom(situation), [situation]);
  // a record the engine refuses says so, never a silently missing panel
  const verdict = encounter ? (
    <>
      <RolesPanel situation={situation} encounter={encounter} jurisdiction={jurisdiction}>
        <ManoeuvreLines
          guidance={guidance!}
          step={step}
          jurisdiction={jurisdiction}
          lengthM={Number(situation[steps?.seat ?? 'self']?.fact['fact:length_m'] ?? 50)}
        />
      </RolesPanel>
      <WaterRules
        situation={situation}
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
        { titleId: 'drawer.situation', value: situation },
        ...(encounter
          ? [
              { titleId: 'drawer.evaluation', value: encounter.evaluation },
              { titleId: 'drawer.phases', value: encounter.phases },
            ]
          : []),
      ]}
    />
  );

  const presets = <EncounterPresets situation={situation} onPick={pickPreset} />;
  const visibility = (
    <VisibilityControl
      sighting={sighting}
      onRestricted={(on) => {
        setStage(null);
        setSituation(withRestricted(situation, on));
      }}
    />
  );
  const controls = (
    <SituationControls
      situation={situation}
      direct={direct}
      onChange={change}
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
  // turning the dial turns the target, never own ship or the line of bearing
  const onTheta = (t: number) => {
    const heading = targetHeadingFor(situation, t);
    if (heading !== undefined) setSituation(withTargetHeading(situation, heading));
  };

  // without sight of her there is no plan of her and nothing in the bearing
  // view: radar gives a bearing and a range, and plotting them her course
  const unseen = sighting === 'restricted' || sighting === 'out-of-sight';
  const key = steps && step && <ManoeuvreKey guidance={steps} step={step} onStep={setStage} />;
  if (unseen)
    return (
      <div className="encounters">
        {presets}
        {visibility}
        <div className="encounters-grid">
          <RadarPlot scene={scene} step={step}>
            {key}
          </RadarPlot>
          <UnseenView
            jurisdiction={jurisdiction}
            facts={scene.targetFacts}
            restricted={restricted}
          />
        </div>
        {verdict}
        {controls}
        {drawer}
      </div>
    );

  return (
    <div className="encounters">
      {presets}
      {visibility}
      <p className="encounter-readout" aria-live="polite">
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
      {verdict}
      {controls}
      {drawer}
    </div>
  );
}
