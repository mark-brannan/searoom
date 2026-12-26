// The phases of Rules 13(d) and 17 as a run reaches them (searoom#96 item 4):
// for each vessel, a bar of the time she has spent under each paragraph, and
// the same in words. The phases are the engine's (engine/trace.ts).

import { FormattedMessage, useIntl } from 'react-intl';
import { clock } from './EncounterPlayer';
import { SEATS } from '../engine/encounter';
import type { PhaseSpan } from '../engine/trace';

/** What each paragraph asks of the vessel under it, in the words the
 * manoeuvre guidance already gives it. */
const GIST: Record<string, string> = {
  '16': 'encounters.manoeuvre.line.giveWay',
  '17(a)(i)': 'encounters.manoeuvre.line.hold',
  '17(a)(ii)': 'encounters.manoeuvre.line.ownAction',
  '13(d)': 'encounters.manoeuvre.line.pastAndClear',
  '8(f)(i)': 'encounters.manoeuvre.line.seaRoom',
  '18(f)(i)': 'encounters.manoeuvre.line.keepClear',
};

/** The narrowest stretch of the bar its paragraph fits in on a phone, %; the
 * list under the bar names every one. */
const LABEL_PERCENT = 20;

export function PhaseHistory({
  history,
  t,
  length,
}: {
  history: PhaseSpan[];
  t: number;
  length: number;
}) {
  const intl = useIntl();
  const arrived = history.filter((s) => s.from <= t);
  // a recording of one sample has no length: its bar is full
  const percent = (s: number) => (length > 0 ? (100 * s) / length : 0);
  return (
    <section className="panel phase-history">
      <h2>
        <FormattedMessage id="encounters.phases.title" />
      </h2>
      {arrived.length === 0 && (
        <p className="elim">
          <FormattedMessage id="encounters.phases.none" />
        </p>
      )}
      {SEATS.map((seat) => {
        const spans = arrived.filter((s) => s.seat === seat);
        if (spans.length === 0) return null;
        return (
          <div key={seat} className="phase-vessel" data-seat={seat}>
            <h3>{intl.formatMessage({ id: `encounters.phases.${seat}` })}</h3>
            <div className="phase-bar" aria-hidden="true">
              {spans.map((s) => {
                const width =
                  length > 0 ? percent(Math.min(t, s.to ?? t)) - percent(s.from) : 100;
                return (
                  <span
                    key={s.from}
                    data-phase={s.phase}
                    style={{ left: `${percent(s.from)}%`, width: `${width}%` }}
                  >
                    {width >= LABEL_PERCENT && s.phase}
                  </span>
                );
              })}
            </div>
            <ol>
              {spans.map((s) => {
                const now = s.to === undefined || t < s.to;
                return (
                  <li key={s.from} className={now ? 'now' : undefined} data-phase={s.phase}>
                    <span className="phase-time">{clock(s.from)}</span>{' '}
                    <strong>{s.phase}</strong>{' '}
                    {now && (
                      <span className="badge now">
                        <FormattedMessage id="encounters.conduct.now" />
                      </span>
                    )}{' '}
                    {GIST[s.phase] && intl.formatMessage({ id: GIST[s.phase] })}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      {arrived.some((s) => s.phase.startsWith('17')) && (
        <p className="elim">
          <FormattedMessage id="encounters.phases.limits" />
        </p>
      )}
    </section>
  );
}
