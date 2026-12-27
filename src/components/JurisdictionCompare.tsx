// The same vessel under two jurisdictions, side by side (#127 item 3): her
// lights from θ as each rule set resolves them, so a delta the signposts
// describe in words reads as a picture. The jurisdiction in view is the
// left one; the right is the one the URL names to compare against. Each side
// is evaluated by the engine against its own rule set; nothing here says
// what differs, the two displays do.

import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { BearingAside } from './Scene';
import { useLightText } from './displayText';
import { evaluateSignalsIn } from '../engine/evaluate';
import { isDay } from '../state/urlState';
import { JURISDICTIONS, isJurisdiction } from '../data/jurisdictions';
import type { DisplayEvaluation, DisplayLight, FactRecord } from '../engine/types';

/** The lights a jurisdiction shows for a display index and the additions on:
 * the index held to the displays it has, the additions it offers. */
export function lightsOf(
  evaln: DisplayEvaluation,
  displayIndex: number,
  additionsOn: string[],
): DisplayLight[] {
  const display =
    evaln.displays[Math.max(0, Math.min(displayIndex, evaln.displays.length - 1))];
  if (!display) return [];
  const additions = evaln.optionalAdditions
    .filter((a) => additionsOn.includes(a.id))
    .flatMap((a) => a.lights);
  return [...display.lights, ...additions];
}

/** One light set in an order-free form: what is shown, never which entry of
 * which rule set asks for it, since a jurisdiction may restate a light under
 * its own id. */
const lightKey = (lights: DisplayLight[]) =>
  lights
    .map(({ spec }) =>
      JSON.stringify(
        Object.entries(spec)
          .filter(([k]) => k !== 'note')
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
    )
    .sort()
    .join('|');

/** The jurisdiction to compare against: one the data carries, not the one in
 * view; '' when the comparison is off. */
export function compareTarget(jurisdiction: string, compare: string): string {
  return compare && compare !== jurisdiction && isJurisdiction(compare) ? compare : '';
}

export function JurisdictionCompare({
  jurisdiction,
  compare,
  onCompare,
  facts,
  record,
  lights,
  displayIndex,
  additionsOn,
  theta,
  onTheta,
  sky,
}: {
  jurisdiction: string;
  /** the URL's second jurisdiction; '' is off */
  compare: string;
  onCompare: (compare: string) => void;
  /** her own record, which the views draw her hull from, as the scene does */
  facts: FactRecord;
  /** the record her display is evaluated from (a composite unit's lead) */
  record: FactRecord;
  /** her lights under the jurisdiction in view, as the scene draws them */
  lights: DisplayLight[];
  displayIndex: number;
  additionsOn: string[];
  theta: number;
  onTheta: (theta: number) => void;
  sky: number;
}) {
  const intl = useIntl();
  const lightText = useLightText();
  const other = compareTarget(jurisdiction, compare);
  const otherLights = useMemo(
    () =>
      other
        ? lightsOf(evaluateSignalsIn(other, record), displayIndex, additionsOn)
        : [],
    [other, record, displayIndex, additionsOn],
  );
  const short = (id: string) =>
    intl.formatMessage({ id: `jurisdiction.short.${id}`, defaultMessage: id });
  const choices = JURISDICTIONS.filter((j) => j.id !== jurisdiction);
  // by day the views hide her lights, so there is no pair to draw or judge
  const day = isDay(facts);
  const same = other !== '' && lightKey(lights) === lightKey(otherLights);

  return (
    <section className="panel compare-panel" data-compare={other || undefined}>
      <div className="arcs-head">
        <h2>
          <FormattedMessage id="compare.title" />
        </h2>
        <label className="compare-pick">
          <span>
            <FormattedMessage id="compare.with" />
          </span>
          <select value={other} onChange={(e) => onCompare(e.target.value)}>
            <option value="">{intl.formatMessage({ id: 'compare.off' })}</option>
            {choices.map((j) => (
              <option key={j.id} value={j.id}>
                {short(j.id)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {other && day && (
        <p className="elim bearing-day">
          <FormattedMessage id="compare.day" />
        </p>
      )}
      {other && !day && (
        <div className="compare-pair">
          {[
            [jurisdiction, lights] as const,
            [other, otherLights] as const,
          ].map(([id, ls]) => (
            <figure key={id} className="compare-side" data-jurisdiction={id}>
              <figcaption>
                <strong>{short(id)}</strong> {lightText(ls)}
              </figcaption>
              <BearingAside
                facts={facts}
                litAs={record}
                lights={[...ls]}
                theta={theta}
                onTheta={onTheta}
                sky={sky}
              />
            </figure>
          ))}
        </div>
      )}
      {/* the live region stays mounted, empty when off or by day, so a screen reader
          announces the verdict when a jurisdiction is picked */}
      <p className="compare-verdict" role="status">
        {other && !day ? (
          <FormattedMessage
            id={same ? 'compare.same' : 'compare.differ'}
            values={{ a: short(jurisdiction), b: short(other) }}
          />
        ) : null}
      </p>
    </section>
  );
}
