// A quiz verdict in words, "Crossing (Rule 15): own ship gives way": the
// encounter quiz and Identify say it alike.

import type { IntlShape } from 'react-intl';
import type { QuizVerdict } from '../engine/encounterQuiz';

export const verdictText = (intl: IntlShape, v: QuizVerdict): string =>
  intl.formatMessage({ id: `quiz.verdict.${v.type}.${v.role}` });
