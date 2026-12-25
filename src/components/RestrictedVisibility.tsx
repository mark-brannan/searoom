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
  onRestricted,
}: {
  sighting: Sighting;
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
      {sighting === 'out-of-sight' && (
        <p className="elim">
          <FormattedMessage id="encounters.visibility.neither" />
        </p>
      )}
    </div>
  );
}

/** One vessel's Rule 35 signal: in words, to play, and how often. */
export function FogSignal({ signals, lengthM }: { signals: FogSignals; lengthM: number }) {
  const player = usePlayer(lengthM);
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

/** What own ship sees of a vessel not in sight: nothing. In restricted
 * visibility, what she may hear of her instead. */
export function UnseenView({
  jurisdiction,
  facts,
  restricted,
}: {
  jurisdiction: string;
  facts: FactRecord;
  restricted: boolean;
}) {
  const signals = fogSignalsIn(jurisdiction, facts);
  return (
    <section className="panel encounter-unseen">
      <h2>
        <FormattedMessage id="encounters.bearing.title" />
      </h2>
      <div className={`unseen-view${restricted ? ' fog' : ''}`} data-unseen>
        <p>
          <FormattedMessage id="encounters.fog.nothing" />
        </p>
      </div>
      <p className="encounter-legend">
        <FormattedMessage id="encounters.fog.lights" />
      </p>
      {restricted && (signals.entries.length > 0 || signals.exempt) && (
        <>
          <h3>
            <FormattedMessage id="encounters.fog.hear" />
          </h3>
          <FogSignal signals={signals} lengthM={Number(facts['fact:length_m'] ?? 50)} />
        </>
      )}
    </section>
  );
}
