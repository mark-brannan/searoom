// What the quiz asks: a vessel's lights, either way round, an encounter
// (searoom#130), or her heading (the aspect trainer, searoom#120). One picker
// for all of them, so each leads to the others.

import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { isEncounterKind } from '../engine/encounterQuiz';
import { useMode, usePatch, useSlice } from '../state/store';
import { QUIZ_DIRECTIONS } from '../state/urlState';

export function QuizDirections({
  onPick,
  children,
}: {
  onPick?: () => void;
  /** what stands at the end of the row: the score */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const patchApp = usePatch();
  const { direction, mode } = useSlice('quiz');
  const aspect = useMode() === 'aspect';
  return (
    <div
      className="chips"
      role="radiogroup"
      aria-label={intl.formatMessage({ id: 'quiz.direction.label' })}
    >
      {QUIZ_DIRECTIONS.map((d) => (
        <button
          key={d}
          className={`chip${!aspect && direction === d ? ' active' : ''}`}
          role="radio"
          aria-checked={!aspect && direction === d}
          data-direction={d}
          onClick={() => {
            onPick?.();
            // no misses are kept on encounters, so there are none to drill
            const drill = isEncounterKind(d) && mode === 'drill';
            patchApp({
              mode: 'quiz',
              quiz: { direction: d, ...(drill ? { mode: 'practice' } : {}) },
            });
          }}
        >
          <FormattedMessage id={`quiz.${d}.name`} />
        </button>
      ))}
      <button
        className={`chip${aspect ? ' active' : ''}`}
        role="radio"
        aria-checked={aspect}
        data-direction="aspect"
        onClick={() => patchApp({ mode: 'aspect' })}
      >
        <FormattedMessage id="quiz.aspect.name" />
      </button>
      {children}
    </div>
  );
}
