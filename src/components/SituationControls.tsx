// The situation record as controls (searoom#95), generated from the schema
// key list in engine/situation.ts, which is typed against colregs-engine and
// held to colregs facts.json: a key the pencil schema adds, drops or retypes
// changes the controls with it, and no control here names a key by hand.
// Each vessel is a Sandbox preset and the Sandbox's fact controls, then her
// kin, geo, act and hist keys; the pair's geo and env keys follow, then the
// other traffic, sector by sector (ADR 0023). A key
// the app can derive shows what it is derived to, live, until the user sets
// it directly.

import { useId } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { PRESETS } from '../data/presets';
import {
  SITUATION_KEYS,
  derivedValues,
  isDerivable,
  keyId,
  situationValue,
  targetHeadingFor,
  withSituationValue,
  withTargetHeading,
  withVesselFacts,
} from '../engine/situation';
import type { Situation, SituationKey, Subject } from '../engine/situation';
import type { FactRecord } from '../engine/types';
import { FactControls } from './FactControls';
import { rovingKeyDown } from './roving';

type Vessel = 'self' | 'other';

/** The catalog id of a key's label: other's relative bearing is her aspect,
 * and a sector's keys read the same in every sector. */
export const keyLabelId = (k: SituationKey) =>
  k.subject === 'other' && k.key === 'geo:rel_bearing_deg'
    ? 'situation.key.aspect'
    : k.subject === 'others'
      ? `situation.key.others.${k.key}`
      : `situation.key.${k.key.replace(':', '.')}`;

/** Whether she is this preset: fog is the encounter's, not hers. */
const sameFacts = (a: FactRecord | undefined, b: FactRecord) =>
  !!a &&
  JSON.stringify(Object.entries(a).filter(([k]) => k !== 'fact:visibility').sort()) ===
    JSON.stringify(Object.entries(b).sort());

/** One key's control, by its schema type. */
function KeyControl({
  k,
  value,
  derived,
  direct,
  onValue,
  onDirect,
}: {
  k: SituationKey;
  value: unknown;
  /** what the app derives this key to, when it can */
  derived?: number;
  /** set: the key is derivable, and this says whether the user set it directly */
  direct?: boolean;
  onValue: (v: unknown) => void;
  onDirect?: (on: boolean) => void;
}) {
  const intl = useIntl();
  const id = `sit-${keyId(k).replace(/:/g, '-')}`;
  const label = <FormattedMessage id={keyLabelId(k)} />;
  const following = direct === false && derived !== undefined;
  let control;
  switch (k.type.kind) {
    case 'number':
      control = (
        <>
          <input
            id={id}
            type="number"
            step="any"
            value={typeof value === 'number' ? value : ''}
            readOnly={following}
            disabled={value === null}
            aria-describedby={following ? `${id}-derived` : undefined}
            onChange={(e) =>
              onValue(e.target.value === '' ? undefined : Number(e.target.value))
            }
          />
          {/* a key whose schema admits null: "none yet" is a value, not silence */}
          {k.type.nullable && (
            <label className="check-row situation-null">
              <input
                type="checkbox"
                checked={value === null}
                onChange={(e) => onValue(e.target.checked ? null : undefined)}
              />
              <FormattedMessage id="situation.noneYet" />
            </label>
          )}
        </>
      );
      break;
    case 'boolean':
      control = (
        <select
          id={id}
          value={value === true ? 'yes' : value === false ? 'no' : ''}
          onChange={(e) =>
            onValue(e.target.value === '' ? undefined : e.target.value === 'yes')
          }
        >
          <option value="">{intl.formatMessage({ id: 'situation.unset' })}</option>
          <option value="yes">{intl.formatMessage({ id: 'situation.yes' })}</option>
          <option value="no">{intl.formatMessage({ id: 'situation.no' })}</option>
        </select>
      );
      break;
    case 'enum':
      control = (
        <select
          id={id}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onValue(e.target.value === '' ? undefined : e.target.value)}
        >
          <option value="">{intl.formatMessage({ id: 'situation.unset' })}</option>
          {k.type.values.map((v) => (
            <option key={v} value={v}>
              {intl.formatMessage({ id: v.replace(':', '.') })}
            </option>
          ))}
        </select>
      );
      break;
    case 'position': {
      const p = value as { latitude: number; longitude: number } | undefined;
      const set = (lat: number | undefined, lon: number | undefined) =>
        onValue(
          lat === undefined && lon === undefined
            ? undefined
            : { latitude: lat ?? 0, longitude: lon ?? 0 },
        );
      const num = (v: string) => (v === '' ? undefined : Number(v));
      control = (
        <span className="situation-position">
          <input
            id={id}
            type="number"
            step="any"
            min={-90}
            max={90}
            aria-label={intl.formatMessage({ id: 'situation.lat' })}
            placeholder={intl.formatMessage({ id: 'situation.lat' })}
            value={p ? p.latitude : ''}
            onChange={(e) => set(num(e.target.value), p?.longitude)}
          />
          <input
            type="number"
            step="any"
            min={-180}
            max={180}
            aria-label={intl.formatMessage({ id: 'situation.lon' })}
            placeholder={intl.formatMessage({ id: 'situation.lon' })}
            value={p ? p.longitude : ''}
            onChange={(e) => set(p?.latitude, num(e.target.value))}
          />
          {p && (
            <button type="button" onClick={() => onValue(undefined)}>
              <FormattedMessage id="situation.clear" />
            </button>
          )}
        </span>
      );
      break;
    }
  }
  return (
    <div className="situation-key" data-key={keyId(k)}>
      <label className="fact-label" htmlFor={id}>
        {label}
      </label>
      {control}
      {/* the choice is there only where there is something to derive */}
      {(direct === true || (direct === false && derived !== undefined)) && (
        <label className="check-row situation-direct">
          <input
            type="checkbox"
            checked={direct}
            onChange={(e) => onDirect?.(e.target.checked)}
          />
          <FormattedMessage id="situation.direct" />
        </label>
      )}
      {following && (
        <span id={`${id}-derived`} className="situation-derived">
          <FormattedMessage id="situation.derived" />
        </span>
      )}
    </div>
  );
}

/** A change to the record and the keys set directly, made as one. */
type OnChange = (s: Situation, direct: string[]) => void;

/**
 * The record and the direct set after a control sets key `k` to `v`. A
 * value typed into a derivable key is the user's: it is set directly from
 * then on, so a derivation that becomes possible later does not replace it.
 * Clearing the key hands it back to the derivation. The aspect is derived
 * from the headings, so setting it turns the target.
 */
export function withKeyValue(
  s: Situation,
  direct: string[],
  k: SituationKey,
  v: unknown,
): { situation: Situation; direct: string[] } {
  const id = keyId(k);
  if (id === 'other:geo:rel_bearing_deg' && typeof v === 'number') {
    const h = targetHeadingFor(s, v);
    if (h !== undefined) return { situation: withTargetHeading(s, h), direct };
  }
  const without = direct.filter((d) => d !== id);
  const nextDirect = !isDerivable(id) ? direct : v === undefined ? without : [...without, id];
  return { situation: withSituationValue(s, k, v), direct: nextDirect };
}

/** A subject's keys, one group per class, in schema order. */
function SubjectKeys({
  subject,
  situation,
  direct,
  onChange,
}: {
  subject: Subject;
  situation: Situation;
  direct: string[];
  onChange: OnChange;
}) {
  const derived = derivedValues(situation, direct);
  const keys = SITUATION_KEYS.filter((k) => k.subject === subject);
  return (
    <>
      {[...new Set(keys.map((k) => k.cls))].map((cls) => (
        <fieldset key={cls} className="situation-class" data-class={cls}>
          <legend>
            <FormattedMessage id={`situation.class.${cls}`} />
          </legend>
          {keys
            .filter((k) => k.cls === cls)
            .map((k) => {
              const id = keyId(k);
              const derivable = isDerivable(id);
              const onValue = (v: unknown) => {
                const next = withKeyValue(situation, direct, k, v);
                onChange(next.situation, next.direct);
              };
              return (
                <KeyControl
                  key={id}
                  k={k}
                  value={situationValue(situation, k)}
                  derived={derivable ? derived[id] : undefined}
                  direct={derivable ? direct.includes(id) : undefined}
                  onValue={onValue}
                  onDirect={(on) =>
                    onChange(
                      situation,
                      on ? [...direct, id] : direct.filter((d) => d !== id),
                    )
                  }
                />
              );
            })}
        </fieldset>
      ))}
    </>
  );
}

/** One vessel: a Sandbox preset in one click, her fact record, her keys. */
function VesselControls({
  vessel,
  situation,
  direct,
  onChange,
}: {
  vessel: Vessel;
  situation: Situation;
  direct: string[];
  onChange: OnChange;
}) {
  const intl = useIntl();
  const headingId = useId();
  const facts = situation[vessel]?.fact;
  const current = PRESETS.find((p) => sameFacts(facts, p.facts))?.id;
  const setFacts = (f: FactRecord) =>
    onChange(withVesselFacts(situation, vessel, f), direct);
  return (
    <section className="situation-vessel" data-vessel={vessel} aria-labelledby={headingId}>
      <h3 id={headingId}>
        <FormattedMessage id={`situation.${vessel}`} />
      </h3>
      <div
        className="presets vessel-presets"
        role="radiogroup"
        onKeyDown={rovingKeyDown}
        aria-label={intl.formatMessage(
          { id: 'situation.presets.label' },
          { vessel: intl.formatMessage({ id: `situation.${vessel}` }) },
        )}
      >
        {PRESETS.map((p) => {
          const on = current === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`preset-card${on ? ' active' : ''}`}
              role="radio"
              aria-checked={on}
              tabIndex={(current ?? PRESETS[0]!.id) === p.id ? 0 : -1}
              data-preset={p.id}
              onClick={() => setFacts(p.facts)}
            >
              <span className="preset-name">
                {intl.formatMessage({ id: `preset.${p.id}` })}
              </span>
            </button>
          );
        })}
      </div>
      <details className="situation-facts">
        <summary>
          <FormattedMessage id="drawer.factRecord" />
        </summary>
        <FactControls facts={facts ?? ({} as FactRecord)} onFacts={setFacts} idPrefix={`${vessel}-`} />
      </details>
      <SubjectKeys
        subject={vessel}
        situation={situation}
        direct={direct}
        onChange={onChange}
      />
    </section>
  );
}

export function SituationControls({
  situation,
  direct,
  onChange,
}: {
  situation: Situation;
  /** the derivable keys set directly, by id */
  direct: string[];
  /** the record and the keys set directly, as one change */
  onChange: OnChange;
}) {
  const pairHeading = useId();
  const othersHeading = useId();
  const props = { situation, direct, onChange };
  return (
    <section className="panel situation-controls">
      <h2>
        <FormattedMessage id="situation.title" />
      </h2>
      <div className="situation-vessels">
        <VesselControls vessel="self" {...props} />
        <VesselControls vessel="other" {...props} />
      </div>
      <section className="situation-pair" aria-labelledby={pairHeading}>
        <h3 id={pairHeading}>
          <FormattedMessage id="situation.pair" />
        </h3>
        <SubjectKeys subject="pair" {...props} />
      </section>
      <section className="situation-pair" aria-labelledby={othersHeading}>
        <h3 id={othersHeading}>
          <FormattedMessage id="situation.others" />
        </h3>
        <SubjectKeys subject="others" {...props} />
      </section>
    </section>
  );
}
