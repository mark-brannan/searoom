// The day-shape figures in the Rules reference (#85 item 4).
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { Rules } from './Rules';
import { catalogs } from '../i18n';
import { applicability, images } from '../data/colregs';
import { shapeFiguresByParagraph } from '../data/shapeFigures';
import { evaluateSignalsIn } from '../engine/evaluate';
import { deserialize } from '../state/urlState';
import { useApp } from '../state/store';

function render(): string {
  // server rendering reads the store's initial snapshot, not its live one
  Object.assign(useApp.getInitialState(), { state: deserialize('#/rules') });
  return renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <Rules />
    </IntlProvider>,
  );
}

/** The markup from one paragraph's row up to the next paragraph's. */
function paragraph(html: string, path: string): string {
  const from = html.indexOf(`data-path="${path}"`);
  if (from === -1) return '';
  const to = html.indexOf('data-path="', from + 1);
  return html.slice(from, to === -1 ? undefined : to);
}

const drawn = Object.entries(images.images).filter(([, f]) => f.shapes?.length);

describe('day-shape figures in the Rules reference', () => {
  const html = render();

  it.each(drawn)('shows %s beside its paragraph, linked by day', (name, f) => {
    const near = paragraph(html, f.paragraphs![0]!);
    expect(near).toMatch(
      new RegExp(`<a href="#/sandbox[^"]*t=day[^"]*"><img[^>]*${name}`),
    );
    // and only there, not again in the rule's collapsed list
    expect(html.split(`rule-images/${name}"`)).toHaveLength(2);
  });

  const entries = applicability.entries.filter(
    (e) => e.shapes?.length && e.images?.length,
  );

  it.each(entries.map((e) => [e.id, e] as const))(
    'shows the figure of %s',
    (_id, e) => {
      for (const name of e.images!) {
        expect(html).toContain(`rule-images/${name}"`);
      }
    },
  );

  it('leaves out a figure whose entries Inland tombstones', () => {
    const names = [...shapeFiguresByParagraph('us/inland').values()]
      .flat()
      .map((f) => f.name);
    expect(names).not.toContain('NRHB_28.png');
  });

  // no fixture puts 29(a)(iii)'s pilot vessel at anchor, so she opens underway
  it('opens every figure but 29(a)(iii) on a Sandbox that draws shapes', () => {
    const links = [...html.matchAll(/<a href="(#\/sandbox[^"]*)"><img[^>]*?(NRHB_[^"]*)"/g)];
    expect(links).toHaveLength(drawn.length);
    const bare = links.filter(([, href]) => {
      const { jurisdiction, facts } = deserialize(href!.replaceAll('&amp;', '&'));
      const ev = evaluateSignalsIn(jurisdiction, facts);
      return ![...ev.displays.slice(0, 1), ...ev.optionalAdditions].some(
        (d) => d.shapes.length > 0,
      );
    });
    expect(bare.map((m) => m[2])).toEqual(['NRHB_29_aiii.png']);
  });
});
