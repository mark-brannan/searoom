// Encounters playback (searoom#96): play, pause, scrub and speed for the run,
// and own ship's helm, which a replayed recording has none of. The run itself
// is the mode's state; this draws its controls and says what the helm and the
// CPA come to.

import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { wrapDegrees } from '../engine/situation';

export const PLAY_RATES = [1, 10, 30, 60] as const;
/** A helm order's step on the course buttons, deg. */
const COURSE_STEP = 10;

/** m:ss of a count of seconds; a negative one counts as its size. */
export function clock(s: number): string {
  const whole = Math.round(Math.abs(s));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A helm number box. What is typed is a draft; the order is given once, on
 * Enter or on leaving the box, so typing 270 orders 270, never 2 and 27. */
function HelmNumber({
  id,
  max,
  value,
  onOrder,
}: {
  id: string;
  max: number;
  value: number;
  onOrder: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const give = () => {
    if (draft === null) return;
    setDraft(null);
    const v = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(v) && v !== value) onOrder(v);
  };
  return (
    <input
      type="number"
      id={id}
      min={0}
      max={max}
      step={1}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={give}
      onKeyDown={(e) => {
        if (e.key === 'Enter') give();
      }}
    />
  );
}

/** Own ship's heading now, the course last ordered and her speed. */
interface Helm {
  heading: number;
  ordered: number;
  sog: number;
  turning?: 'starboard' | 'port';
  onHelm: (order: { headingDeg?: number; sogKn?: number }) => void;
}

export function EncounterPlayer({
  t,
  length,
  playing,
  rate,
  onPlaying,
  onSeek,
  onRestart,
  onRate,
  helm,
  cpaM,
  tcpaS,
  bearingRate,
}: {
  t: number;
  length: number;
  playing: boolean;
  rate: number;
  onPlaying: (playing: boolean) => void;
  onSeek: (t: number) => void;
  /** back to the start, the helm orders dropped */
  onRestart: () => void;
  onRate: (rate: number) => void;
  /** absent when the run is a recording: it is replayed, not steered */
  helm?: Helm;
  cpaM?: number;
  tcpaS?: number;
  bearingRate?: number;
}) {
  const intl = useIntl();
  const atEnd = t >= length;
  return (
    <section className="panel encounter-player">
      <h2>
        <FormattedMessage id="encounters.play.title" />
      </h2>
      <div className="player-transport">
        <button
          type="button"
          className="player-play"
          data-playing={playing}
          onClick={() => {
            // play from the end starts the run again
            if (!playing && atEnd) onSeek(0);
            onPlaying(!playing);
          }}
        >
          <FormattedMessage id={playing ? 'encounters.play.pause' : 'encounters.play.play'} />
        </button>
        <button type="button" className="player-restart" onClick={onRestart}>
          <FormattedMessage id="encounters.play.restart" />
        </button>
        <label className="player-scrub">
          <span className="sr-only">
            <FormattedMessage id="encounters.play.time" />
          </span>
          <input
            type="range"
            id="encounter-time"
            min={0}
            max={length}
            // a recording's samples fall where they fall, its last included
            step={helm ? 1 : 'any'}
            value={helm ? Math.round(t) : t}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-valuetext={intl.formatMessage(
              { id: 'encounters.play.clock' },
              { time: clock(t), length: clock(length) },
            )}
          />
        </label>
        <output
          className="player-clock"
          htmlFor="encounter-time"
          aria-live={playing ? 'off' : 'polite'}
        >
          <FormattedMessage
            id="encounters.play.clock"
            values={{ time: clock(t), length: clock(length) }}
          />
        </output>
        <label className="player-rate">
          <FormattedMessage id="encounters.play.rate" />{' '}
          <select value={rate} onChange={(e) => onRate(Number(e.target.value))}>
            {PLAY_RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
      {cpaM !== undefined && tcpaS !== undefined && bearingRate !== undefined && (
        <p className="player-cpa" aria-live={playing ? 'off' : 'polite'}>
          <FormattedMessage
            id="encounters.play.cpa"
            values={{
              cpa: (cpaM / 1852).toFixed(2),
              past: tcpaS < 0 ? 'yes' : 'no',
              tcpa: clock(tcpaS),
              // a rate that rounds to nothing is 0.0, never -0.0
              rate: (Math.round(bearingRate * 10) / 10 || 0).toFixed(1),
            }}
          />
        </p>
      )}
      {helm && <HelmControls {...helm} />}
    </section>
  );
}

function HelmControls({ heading, ordered, sog, turning, onHelm }: Helm) {
  return (
    <fieldset className="player-helm">
      <legend>
        <FormattedMessage id="encounters.helm.title" />
      </legend>
      <button
        type="button"
        data-helm="port"
        onClick={() => onHelm({ headingDeg: wrapDegrees(ordered - COURSE_STEP) })}
      >
        <FormattedMessage id="encounters.helm.port" values={{ step: COURSE_STEP }} />
      </button>
      <label>
        <FormattedMessage id="encounters.helm.course" />{' '}
        <HelmNumber
          id="helm-course"
          max={359}
          value={Math.round(ordered) % 360}
          onOrder={(v) => onHelm({ headingDeg: wrapDegrees(v) })}
        />
      </label>
      <button
        type="button"
        data-helm="starboard"
        onClick={() => onHelm({ headingDeg: wrapDegrees(ordered + COURSE_STEP) })}
      >
        <FormattedMessage id="encounters.helm.starboard" values={{ step: COURSE_STEP }} />
      </button>
      <label>
        <FormattedMessage id="encounters.helm.speed" />{' '}
        <HelmNumber
          id="helm-speed"
          max={40}
          value={sog}
          onOrder={(v) => {
            const s = Math.min(40, Math.max(0, v));
            if (s !== sog) onHelm({ sogKn: s });
          }}
        />
      </label>
      <span className="player-heading">
        <FormattedMessage
          id="encounters.helm.heading"
          values={{ heading: Math.round(heading) % 360, side: turning ?? 'steady' }}
        />
      </span>
    </fieldset>
  );
}
