// The quiz's modes and its exam: ten questions against the clock, the score
// kept back until the end. The light quiz and the encounter quiz share both.

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { usePatch, useSlice } from '../state/store';
import type { QuizMode } from '../state/urlState';

export const EXAM_COUNT = 10;
export const EXAM_SECONDS = 600;

export function QuizModes({
  modes,
  mode,
  onPick,
  children,
}: {
  modes: QuizMode[];
  mode: QuizMode;
  onPick: (m: QuizMode) => void;
  children?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <div
      className="chips"
      role="radiogroup"
      aria-label={intl.formatMessage({ id: 'quiz.mode.label' })}
    >
      {modes.map((m) => (
        <button
          key={m}
          className={`chip${mode === m ? ' active' : ''}`}
          role="radio"
          aria-checked={mode === m}
          data-quiz-mode={m}
          onClick={() => onPick(m)}
        >
          <FormattedMessage id={`quiz.mode.${m}`} />
        </button>
      ))}
      {children}
    </div>
  );
}

/** An answer button's class once `picked` is in; an exam keeps the verdict back
 * until the end. */
export function optionClass<T>(choice: T, picked: T | null, right: boolean, exam = false): string {
  if (picked === null) return 'quiz-option';
  if (exam) return choice === picked ? 'quiz-option selected' : 'quiz-option';
  if (right) return 'quiz-option right';
  return choice === picked ? 'quiz-option wrong' : 'quiz-option';
}

/** An exam run. It is local, and starts on the button, not on the link.
 * `onStart` clears what the last question left. */
export function useExam(onStart: () => void) {
  const patch = usePatch();
  const { mode, n } = useSlice('quiz');
  const [run, setRun] = useState<{ deadline: number; log: boolean[] } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const active = mode === 'exam';
  const done =
    active && run !== null && (run.log.length >= EXAM_COUNT || now >= run.deadline);

  useEffect(() => {
    if (!run || done) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run, done]);

  const start = () => {
    onStart();
    setNow(Date.now());
    setRun({ deadline: Date.now() + EXAM_SECONDS * 1000, log: [] });
    patch({ quiz: { seed: Math.floor(Math.random() * 1_000_000) + 1, n: 1 } });
  };

  const secondsLeft = run ? Math.max(0, Math.ceil((run.deadline - now) / 1000)) : EXAM_SECONDS;
  const clock = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  const panel = !active ? null : !run ? (
    <div>
      <p>
        <FormattedMessage
          id="quiz.exam.intro"
          values={{ count: EXAM_COUNT, minutes: EXAM_SECONDS / 60 }}
        />
      </p>
      <button className="mode-tab" onClick={start}>
        <FormattedMessage id="quiz.exam.start" />
      </button>
    </div>
  ) : done ? (
    <div role="status">
      <p>
        <FormattedMessage
          id={run.log.length >= EXAM_COUNT ? 'quiz.exam.done' : 'quiz.exam.timeUp'}
          values={{
            score: run.log.filter(Boolean).length,
            total: EXAM_COUNT,
            answered: run.log.length,
          }}
        />
      </p>
      <button className="mode-tab" onClick={start}>
        <FormattedMessage id="quiz.exam.again" />
      </button>
    </div>
  ) : (
    <p className="elim">
      <FormattedMessage id="quiz.exam.progress" values={{ n, count: EXAM_COUNT, time: clock }} />
    </p>
  );

  return {
    /** the intro, the clock or the score, whichever is due */
    panel,
    done,
    /** whether a question is on the page */
    asking: !active || (run !== null && !done),
    record: (ok: boolean) => {
      if (active && run) setRun({ ...run, log: [...run.log, ok] });
    },
    clear: () => setRun(null),
  };
}
