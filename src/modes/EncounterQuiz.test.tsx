// The encounter quiz's screen (searoom#130): each kind of question renders in
// every language, with its options and nothing that gives the answer away.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { catalogs } from '../i18n';
import {
  ENCOUNTER_KINDS,
  makeEncounterQuestion,
  optionId,
} from '../engine/encounterQuiz';
import type { EncounterKind } from '../engine/encounterQuiz';
import { useApp } from '../state/store';
import { stateWith } from '../state/urlState';
import { Quiz } from './Quiz';

function render(direction: EncounterKind, seed: number, locale: 'en' | 'fi'): string {
  // server rendering reads the store's initial snapshot, not its live one
  Object.assign(useApp.getInitialState(), {
    state: stateWith({ mode: 'quiz', quiz: { direction, seed, n: 1 } }),
  });
  return renderToStaticMarkup(
    <IntlProvider
      locale={locale}
      messages={catalogs[locale]}
      defaultLocale="en"
      onError={(e) => {
        throw e;
      }}
    >
      <Quiz />
    </IntlProvider>,
  );
}

describe.each(['en', 'fi'] as const)('the encounter quiz in %s', (locale) => {
  it.each(ENCOUNTER_KINDS)('asks a %s question with its four options', (kind) => {
    for (let seed = 1; seed <= 25; seed++) {
      const q = makeEncounterQuestion(kind, seed);
      const html = render(kind, seed, locale);
      const shown = [...html.matchAll(/data-option="([^"]+)"[^>]*>([^<]+)</g)];
      expect(shown.map((m) => m[1])).toEqual(q.options.map((_, i) => optionId(q, i)));
      // no two buttons read alike
      expect(new Set(shown.map((m) => m[2])).size, `${kind} ${seed}`).toBe(4);
      expect(html).not.toContain('quiz-feedback');
    }
  });

  it('has the words for each reason a verdict is not the answer', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const q = makeEncounterQuestion('verdict', seed);
      if (q.kind !== 'verdict') continue;
      for (const { change } of q.options)
        if (change) expect(catalogs[locale]).toHaveProperty([`quiz.change.${change}`]);
    }
  });
});

it.each(ENCOUNTER_KINDS)('an exam of %s questions waits for its start button', (direction) => {
  Object.assign(useApp.getInitialState(), {
    state: stateWith({ mode: 'quiz', quiz: { direction, mode: 'exam' } }),
  });
  const html = renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <Quiz />
    </IntlProvider>,
  );
  expect(html).toContain(catalogs.en['quiz.exam.start']);
  expect(html).not.toContain('data-option');
});

it('a question in fog is asked on own ship’s radar, and never says what the other vessel is', () => {
  const seed = Array.from({ length: 100 }, (_, i) => i + 1).find((n) => {
    const q = makeEncounterQuestion('verdict', n);
    return q.verdict.type === 'restricted';
  })!;
  const html = render('verdict', seed, 'en');
  expect(html).toContain('radar');
  expect(html).not.toContain('The other vessel:');
});
