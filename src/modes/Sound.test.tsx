// The Sound mode under the real IntlProvider, server-rendered: every signal
// the data carries is a row, and Rule 36's paragraph is quoted from the
// corpus, since it is the one paragraph with no pattern to play.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Sound } from './Sound';
import { catalogs } from '../i18n';
import { signals } from '../data/soundSignals';
import { resolveParagraph, DEFAULT_CORPUS_ID } from '../data/corpusText';

const html = renderToStaticMarkup(
  <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
    <Sound />
  </IntlProvider>,
);
const decoded = html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

describe('the Sound mode', () => {
  it('lists a row for every signal in the table', () => {
    for (const s of signals) {
      expect(decoded).toContain(catalogs.en[`signal.${s.id}.situation`]);
    }
  });

  it('quotes Rule 36 from the corpus, with the corpus named', () => {
    const r = resolveParagraph('intl', '36', DEFAULT_CORPUS_ID);
    expect(r.shown?.para.text).toBeTruthy();
    expect(decoded).toContain(r.shown!.para.text!.slice(0, 60));
    expect(html).toContain('data-testid="signal-text-36"');
  });

  it('says nothing is provisional any more', () => {
    expect(decoded).not.toMatch(/provisional|Q-1/i);
  });
});
