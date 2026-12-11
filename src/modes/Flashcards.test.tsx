// The Flashcards mode under the real IntlProvider, server-rendered: the
// controls a learner filters by, and the sector a light definition draws.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Flashcards } from './Flashcards';
import { LightArc, sectorPath } from '../components/LightArc';
import { catalogs } from '../i18n';
import { JURISDICTIONS } from '../data/jurisdictions';

const html = renderToStaticMarkup(
  <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
    <Flashcards />
  </IntlProvider>,
);

describe('the Flashcards mode', () => {
  it('filters by jurisdiction, rule and vessel, offering every jurisdiction the data carries', () => {
    expect(html).toContain('Jurisdiction');
    for (const j of JURISDICTIONS) expect(html).toContain(`value="${j.id}"`);
    expect(html).toContain('Rule <select');
    expect(html).toContain('Vessel <select');
  });

  it('opens on a card to turn over', () => {
    expect(html).toContain('data-testid="flashcard"');
    expect(html).toContain('Show the answer');
  });
});

describe('the light arc', () => {
  it('draws the sector from its start, clockwise through its span', () => {
    // a masthead light: 247.5 through 225 degrees, the long way round
    expect(sectorPath(247.5, 225)).toMatch(/A42 42 0 1 1 /);
    // a sidelight: 112.5 degrees is the short way round
    expect(sectorPath(0, 112.5)).toMatch(/A42 42 0 0 1 /);
    // all round is the whole circle
    expect(sectorPath(0, 360)).toContain('a42 42 0 1 0');
  });

  it('is a picture beside words, hidden from the reader', () => {
    const svg = renderToStaticMarkup(<LightArc color="green" from={0} span={112.5} />);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('var(--green)');
  });
});
