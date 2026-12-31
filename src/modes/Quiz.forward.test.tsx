// "What must she show?": only the lights tell the options apart, so every
// option's card has the one hull at the one scale (searoom#313).
import { expect, it } from 'vitest';
import { ForwardOption } from './Quiz';
import { QUIZ_DIFFICULTIES, makeForward } from '../engine/quiz';
import { renderIntl } from '../test/renderIntl';

it("a forward question's options share a frame, and no light is cut off", () => {
  let grown = 0;
  for (const difficulty of QUIZ_DIFFICULTIES)
    for (let seed = 1; seed <= 40; seed++) {
      const question = makeForward(seed, 'intl', difficulty);
      const cards = question.options.map((option) =>
        renderIntl(<ForwardOption question={question} option={option} />),
      );
      const frames = new Set(cards.map((c) => /viewBox="(.*?)"/.exec(c)![1]!));
      expect([...frames], `${difficulty} ${seed}`).toHaveLength(1);
      const top = Number([...frames][0]!.split(' ')[1]);
      if (top < 0) grown++;
      for (const [, cy] of cards.join('').matchAll(/ cy="([-\d.]+)"/g))
        expect(Number(cy)).toBeGreaterThan(top);
    }
  // some of these questions do hold a light above the plain frame
  expect(grown).toBeGreaterThan(0);
});
