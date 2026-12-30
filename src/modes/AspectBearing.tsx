// The aspect trainer's second step (#120): two looks at one vessel's lights,
// minutes apart, each where she bears off own ship's bow; then whether her
// bearing drew ahead, held steady or drew aft.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { AspectRuns } from '../components/AspectRuns';
import { QuizDirections } from '../components/QuizDirections';
import { Scene } from '../components/Scene';
import { describeFacts } from '../components/factLabel';
import { ANSWER_MS } from '../engine/aspect';
import {
  BEARING_PAIRS,
  DRIFTS,
  GAP_MS,
  INTERVAL_MIN,
  LOOK_MS,
  bearingPairs,
} from '../engine/bearingDrift';
import type { BearingPair, Drift, Look } from '../engine/bearingDrift';
import { loadAspectRuns, recordAspectRun } from '../engine/quizProgress';
import type { DrillRun } from '../engine/quizProgress';
import { useJurisdiction } from '../state/store';

type Phase = 'idle' | 'first' | 'gap' | 'second' | 'ask' | 'done';
/** What each timed phase gives way to, and after how long. */
const NEXT = {
  first: ['gap', LOOK_MS],
  gap: ['second', GAP_MS],
  second: ['ask', LOOK_MS],
} as const;

const W = 440;
const H = 240;
const HORIZON = 196;
const sideOf = (bearing: number) => (bearing < 0 ? 'port' : 'starboard');
/** Where a bearing off the bow falls across the field: the bow at one edge,
 * the beam toward the other, on the side she is on. */
const across = (off: number, side: string) => {
  const x = W * (0.08 + (off / 90) * 0.76);
  return side === 'port' ? W - x : x;
};

/** Her lights where she bears, over a scale in tens of degrees off the bow. */
function BearingField({ pair, look }: { pair: BearingPair; look?: Look }) {
  const side = sideOf(pair.looks[0].bearing);
  return (
    <div className="aspect-field">
      {look && (
        <div
          className="aspect-seen"
          style={{ left: `${(across(Math.abs(look.bearing), side) / W) * 100}%` }}
        >
          <Scene
            facts={pair.facts}
            lights={pair.lights}
            settings={{ view: 'model', theta: look.theta }}
            presentation="mini"
            hideBearing
          />
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="aspect-scale" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <line
            key={i}
            x1={across(i * 10, side)}
            x2={across(i * 10, side)}
            y1={HORIZON}
            y2={HORIZON + (i % 9 ? 8 : 16)}
            className="aspect-tick"
          />
        ))}
        {(['bow', 'beam'] as const).map((id) => (
          <text
            key={id}
            x={across(id === 'bow' ? 0 : 90, side)}
            y={HORIZON + 33}
            // the bow's label grows inward from its edge, the beam's is centred
            textAnchor={id === 'beam' ? 'middle' : side === 'port' ? 'end' : 'start'}
            dx={id === 'beam' ? 0 : side === 'port' ? 24 : -24}
          >
            <FormattedMessage id={`aspect.bearing.${id}`} />
          </text>
        ))}
      </svg>
    </div>
  );
}

function Choices({ onPick }: { onPick: (d: Drift) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // the clock is already running: a keyboard should not have to find the answers
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div
      ref={ref}
      className="chips"
      role="group"
      aria-labelledby="aspect-bearing-ask"
      tabIndex={-1}
      onKeyDown={(e) => {
        const d = DRIFTS[Number(e.key) - 1];
        if (d) onPick(d);
      }}
    >
      {DRIFTS.map((d) => (
        <button key={d} className="chip" data-drift={d} onClick={() => onPick(d)}>
          <FormattedMessage id={`aspect.bearing.${d}`} />
        </button>
      ))}
    </div>
  );
}

function Review({ pairs, picks }: { pairs: BearingPair[]; picks: (Drift | null)[] }) {
  const intl = useIntl();
  return (
    <ol className="aspect-review">
      {pairs.map((p, i) => {
        const pick = picks[i] ?? null;
        const said = pick === null ? 'none' : pick === p.drift ? 'right' : 'wrong';
        return (
          <li key={i}>
            <FormattedMessage
              id={`aspect.bearing.said.${said}`}
              values={{
                line: intl.formatMessage(
                  { id: `aspect.bearing.review.${p.drift}` },
                  {
                    name: describeFacts(intl, p.facts),
                    from: Math.round(Math.abs(p.looks[0].bearing)),
                    to: Math.round(Math.abs(p.looks[1].bearing)),
                    side: sideOf(p.looks[0].bearing),
                  },
                ),
                pick: pick && intl.formatMessage({ id: `aspect.bearing.${pick}` }),
              }}
            />
          </li>
        );
      })}
    </ol>
  );
}

export function BearingDrill({ steps }: { steps: ReactNode }) {
  const jurisdiction = useJurisdiction();
  // drawn once at the start, so a change of jurisdiction waits for the next drill
  const [pairs, setPairs] = useState<BearingPair[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [picks, setPicks] = useState<(Drift | null)[]>([]);
  const [runs, setRuns] = useState<DrillRun[]>(loadAspectRuns);
  const index = picks.length;
  const pair = pairs[index];
  const resting = phase === 'idle' || phase === 'done';
  const rightOf = (ps: (Drift | null)[]) => ps.filter((d, i) => d === pairs[i]?.drift).length;

  const start = () => {
    const drawn = bearingPairs(Math.floor(Math.random() * 1e9) + 1, jurisdiction);
    if (drawn.length === 0) return;
    setPairs(drawn);
    setPicks([]);
    setPhase('first');
  };

  const pick = (d: Drift | null) => {
    const next = [...picks, d];
    setPicks(next);
    if (next.length < pairs.length) {
      setPhase('first');
      return;
    }
    setRuns(
      recordAspectRun({
        at: Date.now(),
        step: 'bearing',
        pairs: pairs.length,
        right: rightOf(next),
      }),
    );
    setPhase('done');
  };

  // the clock: look, dark, look, question, and an unanswered question to a miss
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    if (phase === 'idle' || phase === 'done') return;
    const t =
      phase === 'ask'
        ? setTimeout(() => pickRef.current(null), ANSWER_MS)
        : setTimeout(() => setPhase(NEXT[phase][0]), NEXT[phase][1]);
    return () => clearTimeout(t);
  }, [phase, index]);

  const look =
    phase === 'first' ? pair?.looks[0] : phase === 'second' ? pair?.looks[1] : undefined;

  return (
    <div className="aspect">
      <div className="panel">
        <h2>
          <FormattedMessage id="aspect.title" />
        </h2>
        {resting && (
          <>
            <QuizDirections />
            {steps}
          </>
        )}
        <p className="elim">
          <FormattedMessage
            id="aspect.bearing.intro"
            values={{
              pairs: BEARING_PAIRS,
              minutes: INTERVAL_MIN,
              look: LOOK_MS / 1000,
              answer: ANSWER_MS / 1000,
            }}
          />
        </p>
        {resting && (
          <p className="elim">
            <FormattedMessage id="aspect.bearing.keys" />
          </p>
        )}
        {!resting && pair && (
          <>
            <p className="quiz-score-line" role="status" id="aspect-bearing-ask">
              <FormattedMessage
                id={`aspect.bearing.${phase}`}
                values={{ n: index + 1, of: pairs.length, minutes: INTERVAL_MIN }}
              />
              {look && (
                <span className="sr-only">
                  {' '}
                  <FormattedMessage
                    id="aspect.bearing.at"
                    values={{
                      deg: Math.round(Math.abs(look.bearing)),
                      side: sideOf(look.bearing),
                    }}
                  />
                </span>
              )}
            </p>
            <div className="aspect-stage">
              {phase === 'ask' ? (
                <Choices onPick={pick} />
              ) : (
                <BearingField pair={pair} look={look} />
              )}
            </div>
          </>
        )}
        {resting && (
          <div className="chips">
            <button className="chip aspect-start" onClick={start}>
              <FormattedMessage id={phase === 'idle' ? 'aspect.start' : 'aspect.again'} />
            </button>
          </div>
        )}
        {phase === 'done' && (
          <>
            <p className="quiz-score-line" role="status">
              <FormattedMessage
                id="aspect.bearing.score"
                values={{ right: rightOf(picks), pairs: pairs.length }}
              />
            </p>
            <Review pairs={pairs} picks={picks} />
          </>
        )}
      </div>
      <AspectRuns runs={runs} />
    </div>
  );
}
