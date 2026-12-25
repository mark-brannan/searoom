// Manoeuvre guidance in words (searoom#129). Under the plan, the key to its
// arrows and, for the vessel standing on, the stages of Rule 17 to step
// through; in the roles panel, what each paragraph says of the stage shown,
// its text a click away, and Rule 34's signal for the manoeuvre. What is
// said and drawn is engine/manoeuvre.ts's; this file lays it out.

import { FormattedMessage, useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import type { ReactNode } from 'react';
import { RuleParagraphs } from './RuleParagraphs';
import { rovingKeyDown } from './roving';
import { patternWords } from './signalWords';
import { audioAvailable } from '../audio/synth';
import { patternGlyphs } from '../audio/signalPattern';
import { usePlayer } from '../audio/usePlayer';
import { flashesOf, signalByEntry } from '../data/soundSignals';
import { citeOf } from '../engine/encounter';
import {
  INLAND,
  LEAST_ALTERATION_DEG,
  PASSING_DISTANCE_M,
} from '../engine/manoeuvre';
import type { Intent, Guidance, Line, Manoeuvre, Modality, NoGuidance, Step } from '../engine/manoeuvre';

const NM = 1852;

/** The course drawn, in words: the turn, the new heading, how close. */
function drawnText(intl: IntlShape, m: Manoeuvre): string {
  const turn = intl.formatMessage(
    { id: 'encounters.manoeuvre.turn' },
    {
      side: m.alterDeg === 0 ? 'hold' : m.alterDeg > 0 ? 'starboard' : 'port',
      deg: Math.abs(m.alterDeg),
      heading: String(Math.round(m.heading)).padStart(3, '0'),
    },
  );
  if (!m.cpa) return turn;
  return intl.formatMessage(
    { id: 'encounters.manoeuvre.passing' },
    { turn, nm: intl.formatNumber(m.cpa.cpaM / NM, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), ahead: String(m.ahead) },
  );
}

function ModalityBadge({ modality }: { modality: Modality }) {
  return (
    <span className={`badge ${modality}`}>
      <FormattedMessage id={`modality.${modality}`} />
    </span>
  );
}

/** The key to the plan's arrows, and the stages of the stand-on vessel. */
export function ManoeuvreKey({
  guidance,
  step,
  onStep,
}: {
  guidance: Guidance;
  step: Step;
  onStep: (cite: string) => void;
}) {
  const intl = useIntl();
  return (
    <div className="manoeuvre-key">
      {guidance.steps.length > 1 && (
        <div
          className="chips"
          role="radiogroup"
          onKeyDown={rovingKeyDown}
          aria-label={intl.formatMessage({ id: 'encounters.manoeuvre.stages' })}
        >
          {guidance.steps.map((s) => (
            <button
              key={s.cite}
              type="button"
              role="radio"
              aria-checked={s === step}
              tabIndex={s === step ? 0 : -1}
              className={`chip${s === step ? ' active' : ''}`}
              data-step={s.cite}
              onClick={() => onStep(s.cite)}
            >
              {intl.formatMessage(
                { id: 'encounters.manoeuvre.stage' },
                { cite: s.cite, modality: s.lawful.modality },
              )}
            </button>
          ))}
        </div>
      )}
      <ul aria-live="polite">
        <li className="lawful">
          <FormattedMessage
            id="encounters.manoeuvre.key.lawful"
            values={{
              seat: guidance.seat,
              cite: step.lawful.cites.join(', '),
              drawn: drawnText(intl, step.lawful),
              both: String(step.lawful.with !== undefined),
            }}
          />
        </li>
        {step.prohibited && (
          <li className="prohibited">
            <FormattedMessage
              id="encounters.manoeuvre.key.prohibited"
              values={{
                cite: step.prohibited.cites.join(', '),
                drawn: drawnText(intl, step.prohibited),
              }}
            />
          </li>
        )}
      </ul>
    </div>
  );
}

/** Rule 34's signals: the whistle's, to play, and the light beside it. */
export function Signals({
  entries,
  act,
  intent,
  player,
}: {
  entries: string[];
  intent?: Intent;
  /** `turn` also reads as the bare signal, as Rule 35's are */
  act: 'turn' | 'astern' | 'doubt';
  player: ReturnType<typeof usePlayer>;
}) {
  const intl = useIntl();
  const sounds = entries.flatMap((id) => signalByEntry(id) ?? []);
  const flashes = entries.flatMap((id) => {
    const count = flashesOf(id);
    return count === undefined ? [] : [{ cite: citeOf(id), count }];
  });
  return (
    <>
      {sounds.map((s) => {
        const words = patternWords(intl, s.pattern);
        const playing = player.nowPlaying === s.id;
        return (
          <p key={s.id} className="manoeuvre-signal" data-signal={s.id}>
            <span aria-hidden="true">{patternGlyphs(s.pattern)}</span>{' '}
            <FormattedMessage
              id="encounters.manoeuvre.sound"
              values={{ words, cite: intent?.cite ?? s.paragraph, act }}
            />{' '}
            {intent && (
              <FormattedMessage
                id="encounters.manoeuvre.intent"
                values={{ leaves: intent.leaves, overtaking: String(intent.cite === '34(c)(i)') }}
              />
            )}{' '}
            {audioAvailable() && (
              <button
                type="button"
                className={`chip play${playing ? ' active' : ''}`}
                aria-label={intl.formatMessage({ id: 'sound.playLabel' }, { situation: words })}
                onClick={() => (playing ? player.stop() : player.play(s.id, s.pattern))}
              >
                {playing ? '■' : '▶'}
              </button>
            )}
          </p>
        );
      })}
      {flashes.map((f) => (
        <p key={f.cite} className="manoeuvre-signal manoeuvre-flash">
          <FormattedMessage id="encounters.manoeuvre.flash" values={{ ...f, act }} />
        </p>
      ))}
    </>
  );
}

/** One line: what the paragraphs ask, and their text a click away. */
export function GuidanceLine({
  line,
  kind,
  modality,
  jurisdiction,
  children,
}: {
  line: Line;
  kind: 'lawful' | 'prohibited' | 'note';
  modality?: Modality;
  jurisdiction: string;
  children?: ReactNode;
}) {
  return (
    <li className={`manoeuvre-line ${kind}`} data-line={line.id} data-cites={line.cites.join(' ')}>
      {kind !== 'note' && (
        <span className={kind === 'lawful' ? 'tick' : 'x'} aria-hidden="true">
          {kind === 'lawful' ? '✓ ' : '✕ '}
        </span>
      )}
      {kind === 'prohibited' && (
        <strong>
          <FormattedMessage id="encounters.manoeuvre.not" />{' '}
        </strong>
      )}
      <FormattedMessage id={`encounters.manoeuvre.line.${line.id}`} />{' '}
      {modality && <ModalityBadge modality={modality} />}
      {children}
      <details>
        <summary>{line.cites.join(', ')}</summary>
        {line.cites.map((cite) => (
          <RuleParagraphs key={cite} cite={cite} jurisdiction={jurisdiction} />
        ))}
      </details>
    </li>
  );
}

/** The guidance for the stage shown, as the roles panel carries it. */
export function ManoeuvreLines({
  guidance,
  step,
  jurisdiction,
  lengthM,
}: {
  guidance: Guidance | NoGuidance;
  step?: Step;
  jurisdiction: string;
  /** her length, for the whistle's pitch */
  lengthM: number;
}) {
  const intl = useIntl();
  const player = usePlayer(lengthM);
  if ('none' in guidance || !step)
    return (
      <section className="manoeuvre" aria-labelledby="manoeuvre-title">
        <h3 id="manoeuvre-title">
          <FormattedMessage id="encounters.manoeuvre.title" />
        </h3>
        <p className="elim">
          <FormattedMessage
            id={`encounters.manoeuvre.none.${'none' in guidance ? guidance.none : 'duty'}`}
          />
        </p>
      </section>
    );
  const { lawful, prohibited } = step;
  const inland = jurisdiction === INLAND;
  const silent = lawful.alterDeg !== 0 && lawful.signals.length === 0;
  return (
    <section className="manoeuvre" aria-labelledby="manoeuvre-title" data-step={step.cite}>
      <h3 id="manoeuvre-title">
        <FormattedMessage
          id="encounters.manoeuvre.heading"
          values={{
            seat: guidance.seat,
            duty: intl.formatMessage({
              // role.give-way, situation.head-on, visibility.restricted
              id: guidance.duty.replace(':', '.'),
            }),
            cite: step.cite,
          }}
        />
      </h3>
      {/* where Inland differs is in Rules for vessels in sight; its Rule 19 does not */}
      {inland && guidance.duty !== 'visibility:restricted' && (
        <p className="elim manoeuvre-inland">
          <FormattedMessage id="encounters.manoeuvre.inland" />
        </p>
      )}
      <ul className="manoeuvre-lines">
        <GuidanceLine
          line={lawful}
          kind="lawful"
          modality={lawful.modality}
          jurisdiction={jurisdiction}
        >
          <Signals
            entries={lawful.signals}
            act="turn"
            intent={lawful.intent}
            player={player}
          />
          {silent && (
            <p className="manoeuvre-signal">
              <FormattedMessage
                id={inland ? 'encounters.manoeuvre.silentInland' : 'encounters.manoeuvre.silent'}
              />
            </p>
          )}
        </GuidanceLine>
        {prohibited && (
          <GuidanceLine
            line={prohibited}
            kind="prohibited"
            jurisdiction={jurisdiction}
          />
        )}
        {step.notes.map((n) => (
          <GuidanceLine key={n.id} line={n} kind="note" jurisdiction={jurisdiction}>
            {n.id === 'speed' && <Signals entries={guidance.astern} act="astern" player={player} />}
            {n.id === 'doubt' && <Signals entries={guidance.doubt} act="doubt" player={player} />}
          </GuidanceLine>
        ))}
      </ul>
      <p className="elim">
        <FormattedMessage
          id="encounters.manoeuvre.sizes"
          values={{
            deg: LEAST_ALTERATION_DEG,
            nm: PASSING_DISTANCE_M / NM,
          }}
        />
      </p>
    </section>
  );
}
