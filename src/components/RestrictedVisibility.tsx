// Restricted visibility in the Encounters mode (searoom#131): the control
// that takes the pair out of sight of one another, what is left of the view
// from own ship, and the Rule 35 signals each vessel sounds.

import { FormattedMessage, useIntl } from 'react-intl';
import { Signals } from './ManoeuvreGuidance';
import { rovingKeyDown } from './roving';
import { usePlayer } from '../audio/usePlayer';
import { signalByEntry } from '../data/soundSignals';
import { fogSignalsIn } from '../engine/encounter';
import type { FogSignals } from '../engine/encounter';
import type { Sighting } from '../engine/situation';
import type { FactRecord } from '../engine/types';

const CHOICES = ['in-sight', 'restricted'] as const;

/** In sight, or restricted visibility with radar detection only. */
export function VisibilityControl({
  sighting,
  assumed,
  onRestricted,
}: {
  sighting: Sighting;
  /** not in sight, and the restricted visibility 19(a) needs is not stated */
  assumed: boolean;
  onRestricted: (restricted: boolean) => void;
}) {
  const intl = useIntl();
  const chosen = CHOICES.find((c) => c === sighting);
  return (
    <div className="encounter-visibility">
      <div
        className="chips"
        role="radiogroup"
        onKeyDown={rovingKeyDown}
        aria-label={intl.formatMessage({ id: 'encounters.visibility.label' })}
      >
        {CHOICES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === chosen}
            tabIndex={c === (chosen ?? CHOICES[0]) ? 0 : -1}
            className={`chip${c === chosen ? ' active' : ''}`}
            data-visibility={c}
            onClick={() => onRestricted(c === 'restricted')}
          >
            {intl.formatMessage({ id: `encounters.visibility.${c}` })}
          </button>
        ))}
      </div>
      {assumed && (
        <p className="elim">
          <FormattedMessage id="encounters.visibility.assumed" />
        </p>
      )}
    </div>
  );
}

/** One vessel's Rule 35 signal: in words, to play, and how often. */
export function FogSignal({ signals, facts }: { signals: FogSignals; facts: FactRecord }) {
  // the whistle's pitch goes by her length: a middling one if it is not stated
  const player = usePlayer(Number(facts['fact:length_m'] ?? 50));
  const every = signals.entries
    .map((id) => signalByEntry(id)?.pattern.repeatEveryS)
    .find((s) => s !== undefined);
  return (
    <div className="fog-signal">
      <Signals entries={signals.entries} act="turn" player={player} />
      {every !== undefined && (
        <p>
          <FormattedMessage id="sound.repeat" values={{ seconds: every }} />
        </p>
      )}
      {signals.exempt && (
        <p>
          <FormattedMessage id="encounters.fog.exempt" values={{ cite: signals.exempt }} />
        </p>
      )}
    </div>
  );
}

/** What own ship sees of a vessel not in sight, nothing, and what she may
 * hear of her instead. */
export function UnseenView({
  jurisdiction,
  facts,
}: {
  jurisdiction: string;
  facts: FactRecord;
}) {
  const signals = fogSignalsIn(jurisdiction, facts);
  return (
    <section className="panel encounter-unseen">
      <h2>
        <FormattedMessage id="encounters.bearing.title" />
      </h2>
      <div className="unseen-view" data-unseen>
        <p>
          <FormattedMessage id="encounters.fog.nothing" />
        </p>
      </div>
      <p className="encounter-legend">
        <FormattedMessage id="encounters.fog.lights" />
      </p>
      {(signals.entries.length > 0 || signals.exempt) && (
        <>
          <h3>
            <FormattedMessage id="encounters.fog.hear" />
          </h3>
          <FogSignal signals={signals} facts={facts} />
        </>
      )}
    </section>
  );
}
