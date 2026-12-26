// Where own ship lies off the other vessel's bow, in words and degrees. A
// named sector will not do where a verdict hangs on it: "on her quarter" is
// both sides of 13(b)'s line, 22.5 degrees abaft her beam.

import type { IntlShape } from 'react-intl';

/** "own ship 46° off her bow to port", or the span of several bearings. */
export function aspectText(intl: IntlShape, thetas: number[]): string {
  const off = thetas.map((t) => (t > 180 ? 360 - t : t));
  const [from, to] = [Math.min(...off), Math.max(...off)];
  const toStarboard = thetas.some((t) => t > 0 && t < 180);
  const toPort = thetas.some((t) => t > 180);
  const side =
    toStarboard && toPort
      ? 'either'
      : toStarboard
        ? 'starboard'
        : toPort
          ? 'port'
          : from !== to
            ? 'either'
            : from === 0
              ? 'ahead'
              : 'astern';
  return intl.formatMessage(
    { id: 'quiz.sighting.aspect' },
    { side, deg: from === to ? `${from}` : `${from}–${to}` },
  );
}
