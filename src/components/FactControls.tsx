// The fact record as controls. No inference anywhere: the user sets every
// fact, the app evaluates. Conditional facts appear when the axes make
// them meaningful — showing 30(e)'s channel question to a vessel underway
// would be noise, not caution.

import { useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { towThreshold } from 'nav-wright';
import type { Patch } from '../state/store';
import { usePatch, useSituation } from '../state/store';
import type { FactRecord, FactValue } from '../engine/types';
import { meshOnChange } from '../render/hullModels';
import { applicability } from '../data/colregs';
import { LEAD_ACTIVITIES, TIES, bargeFor, retie } from '../engine/group';

// FactRecord (from colregs-engine/schema) types each key's value as its own
// literal enum, with no index signature — exact for a validated record, too
// strict for the controls below, which build a patch from a UI control's
// plain `string`/`boolean` before it is known to be a valid fact value.
// evaluate()/validateFacts() still gets a real FactRecord; this loosening is
// local to how the patch is assembled.
type FactPatch = Record<string, FactValue | undefined>;

const THRESHOLDS = [7, 12, 20, 50, 100];
const LEN_MAX = 120;
/** The tow length slider's reach, m; the box beside it takes longer tows. */
const TOW_MAX = 600;

const PROPULSIONS = ['propulsion:power', 'propulsion:sail', 'propulsion:oars'];
// Progressive disclosure (searoom#103): the activities a learner meets first
// stay in view; the rest open under "More activities", and open by themselves
// when the vessel's activity is one of them.
const ACTIVITIES_FIRST = [
  'activity:none',
  'activity:fishing',
  'activity:trawling',
  'activity:towing',
  'activity:nuc',
  'activity:ram',
];
const ACTIVITIES_MORE = [
  'activity:pushing',
  'activity:being_towed',
  'activity:ram_underwater',
  'activity:cbd',
  'activity:mine',
  'activity:pilot',
  'activity:diving',
];
// Rule 20(d)'s gate. Night is the record without the fact (Rule 20(b)'s
// default), so a night link reads as it always did.
const TIMES = ['time:night', 'time:day'];
// a tow length is hers to state while she tows or is towed (24(a), 24(e))
const TOW_ACTIVITIES = ['activity:towing', 'activity:being_towed'];
const POSITIONS = [
  'position:underway',
  'position:anchored',
  'position:aground',
  'position:moored',
];

function Segmented({
  name,
  values,
  current,
  onChange,
  labelId = `fact.${name}`,
}: {
  name: string;
  values: string[];
  current: FactValue | undefined;
  onChange: (v: string) => void;
  /** i18n id of the group's accessible name; `fact.<name>` by default */
  labelId?: string;
}) {
  const intl = useIntl();
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={intl.formatMessage({ id: labelId })}
    >
      {values.map((v) => {
        const suffix = v.slice(v.indexOf(':') + 1);
        return (
          <label key={v}>
            <input
              type="radio"
              name={name}
              value={v}
              checked={current === v}
              onChange={() => onChange(v)}
            />
            <FormattedMessage id={`${v.split(':')[0]}.${suffix}`} />
          </label>
        );
      })}
    </div>
  );
}

function Check({
  id,
  labelId,
  checked,
  onChange,
}: {
  id: string;
  labelId: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="check-row" htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <FormattedMessage id={labelId} />
    </label>
  );
}

export function FactControls() {
  const { facts, group, jurisdiction } = useSituation();
  const patch = usePatch();
  const intl = useIntl();
  const setFacts = (
    updates: FactPatch,
    remove: string[] = [],
    nextGroup?: FactRecord[],
  ) => {
    const next: FactPatch = { ...facts, ...updates };
    for (const k of remove) delete next[k];
    const nextFacts = next as FactRecord;
    // Back to the first display on any fact change. colregs-engine ranks
    // displays most specific concession first (colregs-engine #137), so
    // index 0 is the display the Convention wrote for this vessel — no
    // app-side pick needed.
    const change: Patch = {
      facts: nextFacts,
      sandbox: { displayIndex: 0, additionsOn: [] },
    };
    if (nextGroup) change.group = nextGroup;
    const mesh = meshOnChange(facts, nextFacts);
    if (mesh !== undefined) change.sandbox = { ...change.sandbox, mesh };
    patch(change);
  };
  const setGroup = (next: FactRecord[]) => setFacts({}, [], next);
  const setMember = (i: number, updates: FactPatch) =>
    setGroup(
      group.map((m, j) => (j === i ? ({ ...m, ...updates } as FactRecord) : m)),
    );

  const activity = facts['fact:activity'];
  const position = facts['fact:position'];
  const propulsion = facts['fact:propulsion'];
  const setActivity = (v: string) => {
    const updates: FactPatch = { 'fact:activity': v };
    const remove: string[] = [];
    if (!TOW_ACTIVITIES.includes(v)) remove.push('fact:tow_length_m');
    else if (facts['fact:tow_length_m'] === undefined)
      updates['fact:tow_length_m'] = 150;
    if (v !== 'activity:being_towed') remove.push('fact:partly_submerged');
    if (v !== 'activity:diving') remove.push('fact:full_display_impracticable');
    if (v !== 'activity:fishing') remove.push('fact:gear_extent_m');
    if (v !== 'activity:pushing') remove.push('fact:composite_unit');
    else if (facts['fact:composite_unit'] === undefined)
      updates['fact:composite_unit'] = false;
    if (v !== 'activity:ram_underwater') {
      remove.push('fact:obstruction_exists', 'fact:obstruction_side');
    }
    // the group goes with a lead that stops towing or pushing, and is
    // re-tied to one that changes between the two
    let nextGroup: FactRecord[] | undefined;
    if (!LEAD_ACTIVITIES.includes(v)) nextGroup = group.length ? [] : undefined;
    else if (v !== activity && group.length)
      nextGroup = retie({ ...facts, 'fact:activity': v } as FactRecord, group);
    setFacts(updates, remove, nextGroup);
  };
  const leads = LEAD_ACTIVITIES.includes(String(activity));
  // 24(a)(i)'s threshold, read from the data rather than written here
  const threshold = useMemo(
    () => towThreshold(applicability, jurisdiction),
    [jurisdiction],
  );
  // a preset or a shared URL can name an activity under "More": open it
  const activityIsMore = ACTIVITIES_MORE.includes(String(activity));
  const [moreOpen, setMoreOpen] = useState(activityIsMore);
  useEffect(() => {
    if (activityIsMore) setMoreOpen(true);
  }, [activityIsMore]);

  const length =
    typeof facts['fact:length_m'] === 'number'
      ? (facts['fact:length_m'] as number)
      : 12;

  return (
    <div className="panel">
      <h2>
        <FormattedMessage id="drawer.factRecord" />
      </h2>

      <div className="fact-group">
        <span className="fact-label">
          <FormattedMessage id="fact.time" />
        </span>
        <Segmented
          name="time"
          values={TIMES}
          current={facts['fact:time'] ?? 'time:night'}
          onChange={(v) =>
            v === 'time:day'
              ? setFacts({ 'fact:time': v })
              : setFacts({}, ['fact:time'])
          }
        />
      </div>

      <div className="fact-group">
        <span className="fact-label">
          <FormattedMessage id="fact.propulsion" />
        </span>
        <Segmented
          name="propulsion"
          values={PROPULSIONS}
          current={propulsion}
          onChange={(v) =>
            // a seaplane (3(e)) and a vessel motorsailing (3(c)) are
            // power-driven: those facts go with the power
            setFacts(
              { 'fact:propulsion': v },
              v === 'propulsion:power'
                ? []
                : ['fact:seaplane', 'fact:motorsailing'],
            )
          }
        />
      </div>

      <div className="fact-group">
        <span className="fact-label">
          <FormattedMessage id="fact.activity" />
        </span>
        <Segmented
          name="activity"
          values={ACTIVITIES_FIRST}
          current={activity}
          onChange={setActivity}
        />
        <details
          className="more-activities"
          open={moreOpen}
          onToggle={(e) => setMoreOpen(e.currentTarget.open)}
        >
          <summary>
            <FormattedMessage id="fact.activity.more" />
          </summary>
          <Segmented
            name="activity-more"
            labelId="fact.activity.more"
            values={ACTIVITIES_MORE}
            current={activity}
            onChange={setActivity}
          />
        </details>
      </div>

      <div className="fact-group">
        <span className="fact-label">
          <FormattedMessage id="fact.position" />
        </span>
        <Segmented
          name="position"
          values={POSITIONS}
          current={position}
          onChange={(v) => {
            const updates: FactPatch = { 'fact:position': v };
            const remove: string[] = [];
            if (v !== 'position:anchored') remove.push('fact:near_channel');
            else if (facts['fact:near_channel'] === undefined)
              updates['fact:near_channel'] = true;
            if (v !== 'position:underway')
              remove.push('fact:making_way', 'fact:motorsailing');
            else if (facts['fact:making_way'] === undefined)
              updates['fact:making_way'] = true;
            setFacts(updates, remove);
          }}
        />
      </div>

      {position === 'position:underway' && (
        <Check
          id="mw"
          labelId="fact.makingWay"
          checked={facts['fact:making_way'] === true}
          onChange={(v) => setFacts({ 'fact:making_way': v })}
        />
      )}

      <div className="fact-group">
        <label className="fact-label" htmlFor="length">
          <FormattedMessage id="fact.length" />{' '}
          <span className="length-readout">{length} m</span>
        </label>
        <input
          id="length"
          className="length-slider"
          type="range"
          min={2}
          max={LEN_MAX}
          step={0.5}
          value={Math.min(length, LEN_MAX)}
          onChange={(e) =>
            setFacts({ 'fact:length_m': Number(e.target.value) })
          }
          aria-describedby="length-thresholds"
          list="length-ticks"
        />
        <datalist id="length-ticks">
          {THRESHOLDS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div
          className="threshold-ticks"
          id="length-thresholds"
          aria-label={intl.formatMessage({ id: 'sandbox.length.thresholds' })}
        >
          {THRESHOLDS.map((t) => (
            <span
              key={t}
              style={{ left: `${((t - 2) / (LEN_MAX - 2)) * 100}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        <input
          type="number"
          min={1}
          max={500}
          step={0.1}
          value={length}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n > 0) setFacts({ 'fact:length_m': n });
          }}
          aria-label={intl.formatMessage({ id: 'fact.length' })}
        />{' '}
        m
      </div>

      {TOW_ACTIVITIES.includes(String(activity)) && (
        <TowLength
          value={Number(facts['fact:tow_length_m'] ?? 150)}
          thresholdM={threshold?.thresholdM}
          onChange={(m) => setFacts({ 'fact:tow_length_m': m })}
        />
      )}

      {leads && (
        <GroupControls
          group={group}
          onAdd={() => setGroup([...group, bargeFor(facts)])}
          onRemove={(i) => setGroup(group.filter((_, j) => j !== i))}
          onMember={setMember}
          composite={facts['fact:composite_unit'] === true}
        />
      )}

      {activity === 'activity:fishing' && (
        <div className="fact-group">
          <label className="fact-label" htmlFor="gear">
            <FormattedMessage id="fact.gearExtent" />
          </label>
          <input
            id="gear"
            type="number"
            min={0}
            max={2000}
            step={10}
            value={Number(facts['fact:gear_extent_m'] ?? 0)}
            onChange={(e) =>
              setFacts({ 'fact:gear_extent_m': Number(e.target.value) })
            }
          />{' '}
          m
        </div>
      )}

      {position === 'position:anchored' && (
        <Check
          id="nc"
          labelId="fact.nearChannel"
          checked={facts['fact:near_channel'] !== false}
          onChange={(v) => setFacts({ 'fact:near_channel': v })}
        />
      )}

      <details>
        <summary>
          <FormattedMessage id="fact.specialCases" />
        </summary>
        {activity === 'activity:pushing' && (
          <Check
            id="cu"
            labelId="fact.compositeUnit"
            checked={facts['fact:composite_unit'] === true}
            // a composite unit is the pusher and the vessels pushed ahead of
            // her (24(b)), so making one pushes the group ahead, as drawn
            onChange={(v) =>
              setFacts(
                { 'fact:composite_unit': v },
                [],
                v && group.length ? retie(facts, group) : undefined,
              )
            }
          />
        )}
        {propulsion === 'propulsion:power' && (
          <>
            <Check
              id="nd"
              labelId="fact.nonDisplacement"
              checked={facts['fact:non_displacement'] === true}
              onChange={(v) =>
                v
                  ? setFacts({ 'fact:non_displacement': true })
                  : setFacts({}, ['fact:non_displacement'])
              }
            />
            <Check
              id="wig"
              labelId="fact.wig"
              checked={facts['fact:wig'] === true}
              onChange={(v) =>
                v
                  ? setFacts({
                      'fact:wig': true,
                      'fact:wig_near_surface': true,
                    })
                  : setFacts({}, ['fact:wig', 'fact:wig_near_surface'])
              }
            />
            {facts['fact:wig'] === true && (
              <Check
                id="wigns"
                labelId="fact.wigNearSurface"
                checked={facts['fact:wig_near_surface'] === true}
                onChange={(v) => setFacts({ 'fact:wig_near_surface': v })}
              />
            )}
            {position === 'position:underway' && (
              <Check
                id="msl"
                labelId="fact.motorsailing"
                checked={facts['fact:motorsailing'] === true}
                onChange={(v) =>
                  v
                    ? setFacts({ 'fact:motorsailing': true })
                    : setFacts({}, ['fact:motorsailing'])
                }
              />
            )}
            <Check
              id="sea"
              labelId="fact.seaplane"
              checked={facts['fact:seaplane'] === true}
              onChange={(v) =>
                v
                  ? setFacts({ 'fact:seaplane': true })
                  : setFacts({}, ['fact:seaplane'])
              }
            />
            <div className="fact-group">
              <label className="fact-label" htmlFor="spd">
                <FormattedMessage id="fact.maxSpeed" />
              </label>
              <input
                id="spd"
                type="number"
                min={0}
                max={80}
                step={0.5}
                value={
                  typeof facts['fact:max_speed_kn'] === 'number'
                    ? Number(facts['fact:max_speed_kn'])
                    : ''
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '') setFacts({}, ['fact:max_speed_kn']);
                  else setFacts({ 'fact:max_speed_kn': Number(v) });
                }}
              />{' '}
              kn
            </div>
          </>
        )}
        {activity === 'activity:being_towed' && (
          <Check
            id="psub"
            labelId="fact.partlySubmerged"
            checked={facts['fact:partly_submerged'] === true}
            onChange={(v) =>
              v
                ? setFacts({ 'fact:partly_submerged': true })
                : setFacts({}, ['fact:partly_submerged'])
            }
          />
        )}
        {activity === 'activity:diving' && (
          <Check
            id="fdi"
            labelId="fact.fullDisplayImpracticable"
            checked={facts['fact:full_display_impracticable'] === true}
            onChange={(v) =>
              v
                ? setFacts({ 'fact:full_display_impracticable': true })
                : setFacts({}, ['fact:full_display_impracticable'])
            }
          />
        )}
        {activity === 'activity:ram_underwater' && (
          <>
            <Check
              id="ob"
              labelId="fact.obstructionExists"
              checked={facts['fact:obstruction_exists'] === true}
              onChange={(v) =>
                v
                  ? setFacts({
                      'fact:obstruction_exists': true,
                      'fact:obstruction_side': 'obstruction_side:port',
                    })
                  : setFacts({}, [
                      'fact:obstruction_exists',
                      'fact:obstruction_side',
                    ])
              }
            />
            {facts['fact:obstruction_exists'] === true && (
              <div className="fact-group">
                <span className="fact-label">
                  <FormattedMessage id="fact.obstructionSide" />
                </span>
                <Segmented
                  name="obstruction_side"
                  values={[
                    'obstruction_side:port',
                    'obstruction_side:starboard',
                  ]}
                  current={facts['fact:obstruction_side']}
                  onChange={(v) => setFacts({ 'fact:obstruction_side': v })}
                />
              </div>
            )}
          </>
        )}
      </details>
    </div>
  );
}

/** 24(a)(i)'s tow length: a slider with the data's threshold marked on it,
 * and a box for any length. */
function TowLength({
  value,
  thresholdM,
  onChange,
}: {
  value: number;
  thresholdM?: number;
  onChange: (m: number) => void;
}) {
  const intl = useIntl();
  const ticks = thresholdM === undefined ? [] : [thresholdM];
  return (
    <div className="fact-group">
      <label className="fact-label" htmlFor="towlen">
        <FormattedMessage id="fact.towLength" />{' '}
        <span className="length-readout">{value} m</span>
      </label>
      <input
        id="towlen"
        className="length-slider"
        type="range"
        min={0}
        max={TOW_MAX}
        step={10}
        value={Math.min(value, TOW_MAX)}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-describedby={ticks.length ? 'tow-threshold' : undefined}
        list="tow-ticks"
      />
      <datalist id="tow-ticks">
        {ticks.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {thresholdM !== undefined && (
        <div
          className="threshold-ticks"
          id="tow-threshold"
          aria-label={intl.formatMessage(
            { id: 'fact.towLength.threshold' },
            { threshold: thresholdM },
          )}
        >
          <span
            data-threshold={thresholdM}
            style={{ left: `${(thresholdM / TOW_MAX) * 100}%` }}
          >
            {thresholdM}
          </span>
        </div>
      )}
      <input
        type="number"
        min={0}
        max={2000}
        step={10}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= 0) onChange(n);
        }}
        aria-label={intl.formatMessage({ id: 'fact.towLength' })}
      />{' '}
      m
    </div>
  );
}

/** The vessels she tows or pushes, in order from her: each one's length and
 * how she is held, and a control to add a barge. */
function GroupControls({
  group,
  onAdd,
  onRemove,
  onMember,
  composite,
}: {
  group: FactRecord[];
  onAdd: () => void;
  onRemove: (i: number) => void;
  onMember: (i: number, updates: FactPatch) => void;
  /** a composite unit's members are pushed ahead of her, so not re-tied here */
  composite: boolean;
}) {
  const intl = useIntl();
  return (
    <fieldset className="fact-group tow-group">
      <legend className="fact-label">
        <FormattedMessage id="group.title" />
      </legend>
      {group.length === 0 && (
        <p className="elim">
          <FormattedMessage id="group.empty" />
        </p>
      )}
      <ol className="tow-members">
        {group.map((m, i) => {
          const name = intl.formatMessage({ id: 'group.member' }, { n: i + 1 });
          const len = m['fact:length_m'];
          return (
            <li key={i} className="tow-member">
              <span className="tow-member-name">{name}</span>
              <label className="check-row" htmlFor={`member-${i}-len`}>
                <FormattedMessage id="fact.length" />
                <input
                  id={`member-${i}-len`}
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  value={typeof len === 'number' ? len : ''}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n > 0)
                      onMember(i, { 'fact:length_m': n });
                  }}
                />{' '}
                m
              </label>
              {!composite && (
                <Segmented
                  name={`member-${i}-tie`}
                  labelId="fact.towRigidity"
                  values={TIES}
                  current={m['fact:tow_rigidity']}
                  onChange={(v) => onMember(i, { 'fact:tow_rigidity': v })}
                />
              )}
              <button
                type="button"
                className="tow-member-remove"
                aria-label={intl.formatMessage(
                  { id: 'group.remove' },
                  { name },
                )}
                onClick={() => onRemove(i)}
              >
                {'×'}
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="tow-add" onClick={onAdd}>
        <FormattedMessage id="group.add" />
      </button>
    </fieldset>
  );
}
