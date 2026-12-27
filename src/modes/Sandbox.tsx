// The v1 core: fact record, scene + lawful displays + the rules that fired.
// Alternatives stay unresolved — the app shows every lawful display and lets
// elimination teach the choice. Two layouts are under trial (experiments.ts):
// A puts the facts in a rail and the arcs in a side panel, C puts the scene
// first with the arcs inset on it.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { usePatch, useSituation, useSlice } from '../state/store';
import { useVariant } from '../state/experiments';
import { Presets } from '../components/Presets';
import { FactControls } from '../components/FactControls';
import { ALL_VIEWS, Arcs, BearingAside, Scene } from '../components/Scene';
import { DisplayChips } from '../components/DisplayChips';
import { RulesPanel } from '../components/RulesPanel';
import { DataDrawer, displayRecords } from '../components/DataDrawer';
import { TowScene } from '../components/TowScene';
import { JurisdictionCompare, lightsOf } from '../components/JurisdictionCompare';
import { useDisplayText } from '../components/displayText';
import { evaluateSignalsIn } from '../engine/evaluate';
import { evaluateMembers, groupOf, leadRecord } from '../engine/group';
import type { DisplayEvaluation, DisplayShape } from '../engine/types';
import { isDay } from '../state/urlState';
import type { SandboxView, View } from '../state/urlState';

const ARCS_KEY = 'searoom.arcs';
const NO_SHAPES: DisplayShape[] = [];

function useArcsShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => {
    try {
      return window.localStorage.getItem(ARCS_KEY) !== 'hidden';
    } catch {
      return true;
    }
  });
  const set = (s: boolean) => {
    setShown(s);
    try {
      window.localStorage.setItem(ARCS_KEY, s ? 'shown' : 'hidden');
    } catch {
      // storage blocked: the choice lasts this visit
    }
  };
  return [shown, set];
}

function ArcsToggle({
  shown,
  onShown,
}: {
  shown: boolean;
  onShown: (shown: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="arcs-toggle"
      aria-expanded={shown}
      onClick={() => onShown(!shown)}
    >
      <FormattedMessage
        id={shown ? 'sandbox.arcs.hide' : 'sandbox.arcs.show'}
      />
    </button>
  );
}

/** Says, politely, what changed the answer: how many lawful displays the
 * facts allow, the one shown and the rule behind it. The region is on the
 * page from the first render, so only a change is read out. */
function Announcer({
  evaln,
  current,
  day,
}: {
  evaln: DisplayEvaluation;
  current: number;
  day: boolean;
}) {
  const intl = useIntl();
  const { shownText, whyText } = useDisplayText(evaln, day);
  const count = intl.formatMessage(
    { id: 'sandbox.displays.title' },
    { count: evaln.displays.length },
  );
  const display = evaln.displays[current];
  return (
    <p className="sr-only" role="status" aria-live="polite">
      {display
        ? intl.formatMessage(
            { id: 'sandbox.announce' },
            { count, lights: shownText(display), why: whyText(display) },
          )
        : count}
    </p>
  );
}

export function Sandbox() {
  const { jurisdiction, facts, group } = useSituation();
  const sb = useSlice('sandbox');
  const patchApp = usePatch();
  const patch = useCallback(
    (p: Partial<SandboxView>) => patchApp({ sandbox: p }),
    [patchApp],
  );
  const layout = useVariant('layout');
  // a composite unit's lead is evaluated as the unit (engine/group.ts)
  const lead = useMemo(() => leadRecord(facts, group), [facts, group]);
  const evaln = useMemo(
    () => evaluateSignalsIn(jurisdiction, lead.facts),
    [jurisdiction, lead],
  );
  const members = useMemo(() => groupOf(facts, group), [facts, group]);
  const memberEvals = useMemo(
    () => evaluateMembers(jurisdiction, facts, group),
    [jurisdiction, facts, group],
  );
  const current = Math.max(
    0,
    Math.min(sb.displayIndex, evaln.displays.length - 1),
  );
  useEffect(() => {
    if (sb.displayIndex !== current) patch({ displayIndex: current });
  }, [sb.displayIndex, current, patch]);

  const display = evaln.displays[current];
  const day = isDay(facts);
  const lights = useMemo(
    () => lightsOf(evaln, current, sb.additionsOn),
    [evaln, current, sb.additionsOn],
  );
  // by day, her display's shapes and those of any addition switched on (28's
  // cylinder is one)
  const shapes = useMemo(() => {
    if (!display || !day) return NO_SHAPES;
    const additionShapes = evaln.optionalAdditions
      .filter((a) => sb.additionsOn.includes(a.id))
      .flatMap((a) => a.shapes);
    return [...display.shapes, ...additionShapes];
  }, [display, day, evaln, sb.additionsOn]);

  const [arcsShown, setArcsShown] = useArcsShown();
  // the arcs leave the tabs while they are on screen beside the scene
  const views: View[] = arcsShown
    ? ALL_VIEWS.filter((v) => v !== 'plan')
    : ALL_VIEWS;
  // ...so the store never names a tab that is not offered: the scene would
  // draw the 3D view while the state and the URL still said plan
  useEffect(() => {
    if (arcsShown && sb.view === 'plan') patch({ view: 'model' });
  }, [arcsShown, sb.view, patch]);

  const scene = (
    <Scene
      facts={facts}
      litAs={lead.facts}
      lights={lights}
      shapes={shapes}
      settings={sb}
      onChange={patch}
      views={views}
    />
  );
  const arcs = (
    <Arcs
      facts={facts}
      lights={lights}
      shapes={shapes}
      theta={sb.theta}
      onTheta={(theta) => patch({ theta })}
    />
  );
  const chips = (
    <DisplayChips
      evaln={evaln}
      displayIndex={sb.displayIndex}
      onDisplayIndex={(i) => patch({ displayIndex: i })}
      additionsOn={sb.additionsOn}
      onAdditionsOn={(ids) => patch({ additionsOn: ids })}
      day={day}
    />
  );
  const rules = (
    <RulesPanel
      evaln={evaln}
      jurisdiction={jurisdiction}
      facts={lead.facts}
      lights={lights}
    />
  );
  const drawer = (
    <DataDrawer
      records={displayRecords(evaln, facts)}
      jurisdiction={jurisdiction}
      open={sb.drawer}
      onOpen={(drawer) => patch({ drawer })}
    />
  );
  const toggle = <ArcsToggle shown={arcsShown} onShown={setArcsShown} />;
  // the group she tows or pushes, each vessel with her own display
  const tow =
    members.length > 0 ? (
      <TowScene
        jurisdiction={jurisdiction}
        lead={lead}
        lights={lights}
        group={members}
        members={memberEvals}
        day={day}
      />
    ) : null;
  // the lights-only view, beside the scene; shown unless the URL
  // says it was hidden
  const bearing = (
    <section className="panel bearing-panel">
      <div className="arcs-head">
        <h2>
          <FormattedMessage id="scene.aside.title" />
        </h2>
        <ArcsToggle
          shown={sb.bearingAside}
          onShown={(bearingAside) => patch({ bearingAside })}
        />
      </div>
      {sb.bearingAside && (
        <BearingAside
          facts={facts}
          litAs={lead.facts}
          lights={lights}
          theta={sb.theta}
          onTheta={(theta) => patch({ theta })}
          sky={
            (views.includes(sb.view) ? sb.view : views[0]) === 'model' &&
            sb.lightsOnly
              ? 0
              : sb.sky
          }
        />
      )}
    </section>
  );

  // the same vessel under a second jurisdiction, beside this one
  const compare = (
    <JurisdictionCompare
      jurisdiction={jurisdiction}
      compare={sb.compare}
      onCompare={(c) => patch({ compare: c })}
      facts={facts}
      record={lead.facts}
      lights={lights}
      displayIndex={current}
      additionsOn={sb.additionsOn}
      theta={sb.theta}
      onTheta={(theta) => patch({ theta })}
      sky={sb.sky}
    />
  );

  const layoutEl = layout === 'c' ? (
    <LayoutC
      scene={scene}
      tow={tow}
      compare={compare}
      bearing={bearing}
      arcs={arcs}
      arcsShown={arcsShown}
      toggle={toggle}
      chips={chips}
      rules={rules}
      ruleCount={evaln.applied.length}
      drawer={drawer}
    />
  ) : (
    <LayoutA
      scene={scene}
      tow={tow}
      compare={compare}
      bearing={bearing}
      bearingShown={sb.bearingAside}
      arcs={arcs}
      arcsShown={arcsShown}
      toggle={toggle}
      chips={chips}
      rules={rules}
      drawer={drawer}
    />
  );
  return (
    <>
      <Announcer evaln={evaln} current={current} day={day} />
      {layoutEl}
    </>
  );
}

type Pieces = {
  scene: ReactNode;
  tow: ReactNode;
  compare: ReactNode;
  bearing: ReactNode;
  arcs: ReactNode;
  arcsShown: boolean;
  toggle: ReactNode;
  chips: ReactNode;
  rules: ReactNode;
  drawer: ReactNode;
};

/** A · rail, stage, arcs. */
function LayoutA({
  scene,
  tow,
  compare,
  bearing,
  bearingShown,
  arcs,
  arcsShown,
  toggle,
  chips,
  rules,
  drawer,
}: Pieces & { bearingShown: boolean }) {
  // Under 520 px the fact controls are a bottom sheet (CSS); this is its
  // open/closed state and is inert on wider screens.
  const [sheetOpen, setSheetOpen] = useState(true);

  return (
    <>
      <Presets />
      <div
        className={`sandbox-grid sandbox-a${arcsShown ? '' : ' arcs-hidden'}${bearingShown ? '' : ' bearing-hidden'}`}
      >
        <div className={`fact-sheet${sheetOpen ? '' : ' collapsed'}`}>
          <button
            type="button"
            className="sheet-handle"
            aria-expanded={sheetOpen}
            aria-controls="fact-sheet-body"
            onClick={() => setSheetOpen((o) => !o)}
          >
            <span className="sheet-grip" aria-hidden="true" />
            <FormattedMessage id="drawer.factRecord" />
            <span aria-hidden="true">{sheetOpen ? '▾' : '▴'}</span>
          </button>
          <div id="fact-sheet-body" className="fact-sheet-body">
            <FactControls />
          </div>
        </div>
        <div className="sandbox-stage">
          {scene}
          {tow}
          {compare}
        </div>
        <div className="sandbox-side">
          {bearing}
          <section className="panel arcs-panel">
            <div className="arcs-head">
              <h2>
                <FormattedMessage id="view.plan" />
              </h2>
              {toggle}
            </div>
            {arcsShown && arcs}
          </section>
        </div>
        <div className="sandbox-rest">
          {chips}
          {rules}
          {drawer}
        </div>
      </div>
    </>
  );
}

/** C · scene first. */
function LayoutC({
  scene,
  tow,
  compare,
  bearing,
  arcs,
  arcsShown,
  toggle,
  chips,
  rules,
  ruleCount,
  drawer,
}: Pieces & { ruleCount: number }) {
  const intl = useIntl();
  return (
    <div className="sandbox-c">
      <Presets />
      <div className="scene-wrap">
        {scene}
        <aside
          className={`arcs-inset${arcsShown ? '' : ' collapsed'}`}
          aria-label={intl.formatMessage({ id: 'view.plan' })}
        >
          <div className="arcs-head">
            <FormattedMessage id="view.plan" />
            {toggle}
          </div>
          {arcsShown && arcs}
        </aside>
      </div>
      {tow}
      {bearing}
      {compare}
      {chips}
      <div className="fact-row">
        <FactControls />
      </div>
      <details className="rules-why" open>
        <summary>
          <FormattedMessage
            id="sandbox.rules.why"
            values={{ count: ruleCount }}
          />
        </summary>
        {rules}
      </details>
      {drawer}
    </div>
  );
}
