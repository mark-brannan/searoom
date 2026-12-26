// What the quiz asks: a vessel's lights, either way round, or an encounter
// (searoom#130). One picker for both quizzes, so each leads to the other.

import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { isEncounterKind } from '../engine/encounterQuiz';
import { usePatch, useSlice } from '../state/store';
import { QUIZ_DIRECTIONS } from '../state/urlState';

export function QuizDirections({
  onPick,
  children,
}: {
  onPick: () => void;
  /** what stands at the end of the row: the score */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const patchApp = usePatch();
  const { direction, mode } = useSlice('quiz');
  return (
    <div
      className="chips"
      role="radiogroup"
      aria-label={intl.formatMessage({ id: 'quiz.direction.label' })}
    >
      {QUIZ_DIRECTIONS.map((d) => (
        <button
          key={d}
          className={`chip${direction === d ? ' active' : ''}`}
          role="radio"
          aria-checked={direction === d}
          data-direction={d}
          onClick={() => {
            onPick();
            // no misses are kept on encounters, so there are none to drill
            const drill = isEncounterKind(d) && mode === 'drill';
            patchApp({ quiz: { direction: d, ...(drill ? { mode: 'practice' } : {}) } });
          }}
        >
          <FormattedMessage id={`quiz.${d}.name`} />
        </button>
      ))}
      {children}
    </div>
  );
}
