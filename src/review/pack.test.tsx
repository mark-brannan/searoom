// The expert review pack (searoom #124): a page for every entry of every
// jurisdiction, each reachable at its own hash, each able to file a finding
// that carries its record.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import type { ReactNode } from 'react';
import situationsJson from 'colregs/fixtures/situation-fixtures.json';
import { catalogs } from '../i18n';
import { JURISDICTION_IDS, resolveEntries } from '../data/jurisdictions';
import {
  LINK_CAP,
  PACK_URL,
  PAGES,
  appHashOf,
  evaluationOf,
  exampleFor,
  findingLinks,
  firesHere,
  isSignal,
  noRecordNote,
  notReadyReason,
  openingOf,
  pageAt,
  pageHash,
  signalLines,
} from './pack';
import { evaluateSignalsIn } from '../engine/evaluate';
import { deserialize, isDay } from '../state/urlState';
import { EntryPage, Index } from './ReviewPack';

const html = (n: ReactNode) =>
  renderToStaticMarkup(
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      {n}
    </IntlProvider>,
  );

const page = (j: string, id: string) => {
  const p = pageAt(`#/${j}/${id}`);
  if (!p) throw new Error(`no page ${j} ${id}`);
  return p;
};

describe('expert review pack', () => {
  it('has one page per entry per jurisdiction', () => {
    for (const j of JURISDICTION_IDS) {
      const ids = PAGES.filter((p) => p.jurisdiction === j).map((p) => p.entry.id);
      expect(ids).toEqual(resolveEntries(j).map((e) => e.id));
    }
    expect(new Set(PAGES.map(pageHash)).size).toBe(PAGES.length);
  });

  it('finds every page by its own hash, a slashed jurisdiction included', () => {
    for (const p of PAGES) expect(pageAt(pageHash(p))).toBe(p);
    expect(pageAt('#/us/inland/rule:25a')?.jurisdiction).toBe('us/inland');
    expect(pageAt('#/')).toBeUndefined();
    expect(pageAt('#/intl/rule:nope')).toBeUndefined();
    expect(pageAt('#/intl/rule%E0')).toBeUndefined();
  });

  it('prefers the fixture written for the jurisdiction in view', () => {
    const own = PAGES.filter(
      (p) => p.jurisdiction !== 'intl' && p.example?.jurisdiction === p.jurisdiction,
    );
    expect(own.length).toBeGreaterThan(0);
    expect(exampleFor(page('intl', 'rule:25a').entry, 'intl')?.jurisdiction).toBe('intl');
  });

  it('shows a record that fires the entry wherever a fixture is written for it', () => {
    const misses = PAGES.filter(
      (p) =>
        p.example?.jurisdiction === p.jurisdiction &&
        !evaluationOf(p)!.applied.includes(p.entry.id),
    ).map(pageHash);
    expect(misses).toEqual([]);
  });

  it('files a colregs finding with the failing record, a searoom one on the form', () => {
    const p = page('intl', 'rule:25a');
    const { colregs, searoom } = findingLinks(p);
    const c = new URL(colregs);
    expect(c.pathname).toBe('/mark-brannan/colregs/issues/new');
    expect(c.searchParams.get('body')).toContain('"fact:propulsion":"propulsion:sail"');
    expect(c.searchParams.get('body')).toContain(PACK_URL + '#/intl/rule:25a');
    const s = new URL(searoom);
    expect(s.searchParams.get('template')).toBe('expert-review.yml');
    expect(s.searchParams.get('record')).toContain('propulsion:sail');
    expect(s.searchParams.get('page')).toBe(PACK_URL + '#/intl/rule:25a');
  });

  it('keeps every finding link under the cap, dropping a record too long to carry', () => {
    for (const p of PAGES) {
      const l = findingLinks(p);
      expect(Math.max(l.colregs.length, l.searoom.length)).toBeLessThanOrEqual(LINK_CAP);
    }
    const p = PAGES.find((x) => !x.example)!;
    const huge = { ...p, entry: { ...p.entry, when: { pad: 'x'.repeat(LINK_CAP) } } };
    const l = findingLinks(huge as typeof p);
    expect(l.carriesRecord).toBe(false);
    expect(new URL(l.searoom).searchParams.has('record')).toBe(false);
    expect(l.colregs).not.toContain('xxxx');
    expect(html(<EntryPage page={huge as typeof p} />)).toContain('Copy the record');
  });

  it('renders a light entry with its record, views, displays and verbatim text', () => {
    const out = html(<EntryPage page={page('intl', 'rule:25a')} />);
    expect(out).toContain('The three views');
    expect(out).toContain('3 lawful displays');
    expect(out).toContain('25(a)');
    expect(out).toContain('rule-text');
    expect(out).toContain('colregs/issues/new');
  });

  it('draws and names her day shapes on a page whose record is by day', () => {
    const p = PAGES.find(
      (x) => !!x.example && isDay(x.example.facts) && !!evaluationOf(x)?.displays[0]?.shapes.length,
    )!;
    const out = html(<EntryPage page={p} />);
    expect(out).toContain('By day, from');
    expect(out).toContain('Day shapes, from above');
    expect(out).toContain('day-stage');
  });

  it('heads a page with the modality the record resolves to, as the rules panel does', () => {
    const shifted = PAGES.find((p) => {
      const m = evaluationOf(p)?.modalities[p.entry.id];
      return m !== undefined && m !== p.entry.modality;
    });
    expect(shifted).toBeDefined();
    if (!shifted) return;
    const m = evaluationOf(shifted)!.modalities[shifted.entry.id]!.replace(/^modality:/, '');
    const meta = /<p class="review-meta">(.*?)<\/p>/.exec(html(<EntryPage page={shifted} />))![1];
    expect(meta).toContain(catalogs.en[`modality.${m}`]);
  });

  it('says so, on the page and in the finding, when the record does not fire the entry', () => {
    const own = page('intl', 'rule:25a');
    const other = PAGES.find(
      (x) => x.jurisdiction === 'intl' && !evaluationOf(own)!.applied.includes(x.entry.id),
    )!;
    // the 25(a) record shown on a page whose entry it does not fire
    const gap = { ...own, entry: other.entry };
    expect(firesHere(gap)).toBe(false);
    const gapPage = html(<EntryPage page={gap} />);
    expect(gapPage).toContain('a data gap, please flag it');
    expect(gapPage).not.toContain(': the fixture was written for');
    const elsewhere = { ...gap, example: { ...gap.example!, jurisdiction: 'us/inland' } };
    const elsewherePage = html(<EntryPage page={elsewhere} />);
    expect(elsewherePage).toContain('the fixture was written for us/inland');
    expect(elsewherePage).not.toContain('a data gap');
    const l = findingLinks(gap);
    expect(new URL(l.colregs).searchParams.get('body')).toContain('does NOT fire this entry under intl');
    expect(new URL(l.searoom).searchParams.get('entry')).toContain('does NOT fire');
    const fired = findingLinks(own);
    expect(new URL(fired.colregs).searchParams.get('body')).not.toContain('does NOT fire');
    expect(new URL(fired.searoom).searchParams.get('entry')).toBe('rule:25a (25(a)), intl');
  });

  it('renders an entry no single-vessel fixture fires with its conditions and no views', () => {
    const p = PAGES.find((x) => !x.example)!;
    const out = html(<EntryPage page={p} />);
    expect(out).toContain('conditions as written');
    expect(out).not.toContain('The three views');
  });

  it('names the two-vessel fixture that fires an entry, on its page, the index and the finding', () => {
    const fixture = /34\(d\): self is in doubt/;
    for (const j of JURISDICTION_IDS) {
      const p = page(j, 'rule:34d');
      expect(p.situations[0]).toMatch(fixture);
      expect(html(<EntryPage page={p} />)).toMatch(fixture);
      expect(new URL(findingLinks(p).colregs).searchParams.get('body')).toMatch(fixture);
    }
    expect(html(<Index />)).toMatch(fixture);
  });

  it('reports a coverage gap only where no fixture of either kind fires the entry', () => {
    const fired = new Set(
      situationsJson.cases.flatMap((c) =>
        c.expect.map((e: string | { entry: string }) => (typeof e === 'string' ? e : e.entry)),
      ),
    );
    for (const p of PAGES.filter((x) => !x.example && fired.has(x.entry.id)))
      expect(p.situations, pageHash(p)).not.toEqual([]);
    expect(noRecordNote({ ...page('intl', 'rule:34d'), situations: [] })).toBe(
      'no fixture fires it',
    );
  });

  it('says a page with no lawful display is not ready for review, and why', () => {
    // the invariant, not a snapshot of the engine's current gaps: a page is
    // held exactly when its entry draws something and the engine returns no display
    for (const p of PAGES) {
      const e = evaluationOf(p);
      const bare = !!e && isSignal(p.entry) && e.displays.length === 0;
      expect(notReadyReason(p) !== undefined).toBe(bare);
    }
    const held = PAGES.filter((p) => notReadyReason(p) !== undefined);
    for (const p of held) {
      const out = html(<EntryPage page={p} />);
      expect(out).toContain('Not ready for review');
      expect(out).toContain('two-step replacement');
      expect(out).not.toContain('The three views');
      expect(out).not.toContain('lawful display</h2>');
      expect(out).not.toContain('lawful displays</h2>');
    }
  });

  it('opens every drawable page on its own entry, by the marks its hour shows', () => {
    const drawable = PAGES.filter((p) => p.example && firesHere(p) && isSignal(p.entry) && !notReadyReason(p));
    const missed = drawable.filter((p) => {
      const { displayIndex, additionsOn } = openingOf(p);
      const e = evaluationOf(p)!;
      const shown =
        e.displays[displayIndex].entries.includes(p.entry.id) || additionsOn.includes(p.entry.id);
      const marks = isDay(p.example!.facts) ? p.entry.shapes : p.entry.lights;
      return !shown || !marks?.length;
    });
    expect(missed.map(pageHash)).toEqual([]);
    // the page itself, not only the helper: a later display, and an addition
    const later = drawable.find((p) => openingOf(p).displayIndex > 0)!;
    const checked = html(<EntryPage page={later} />).match(/aria-checked="(true|false)"/g)!;
    expect(checked.indexOf('aria-checked="true"')).toBe(openingOf(later).displayIndex);
    const added = drawable.find((p) => openingOf(p).additionsOn.length > 0)!;
    expect(html(<EntryPage page={added} />)).toContain('aria-pressed="true"');
  });

  it('links to the app only where the app answers for the same record, on the same display', () => {
    const offered = PAGES.filter((p) => appHashOf(p) !== undefined);
    expect(offered.length).toBeGreaterThan(0);
    for (const p of offered) {
      const back = deserialize(appHashOf(p)!);
      expect(evaluateSignalsIn(back.jurisdiction, back.facts)).toEqual(evaluationOf(p));
      const { displayIndex, additionsOn } = back.sandbox;
      expect({ displayIndex, additionsOn }).toEqual(openingOf(p));
    }
    // a record silent on making way is still offered, and opens stopped
    const silent = offered.find((p) => !('fact:making_way' in p.example!.facts))!;
    expect(deserialize(appHashOf(silent)!).facts['fact:making_way']).toBe(false);
  });

  it('shows every signal the data holds, its counts and intervals', () => {
    const signalled = PAGES.filter((p) => 'signal' in p.entry);
    expect(signalled.length).toBeGreaterThan(0);
    for (const p of signalled) {
      const lines = signalLines(p.entry)!;
      // an element this module has no words for would show its raw id
      expect(lines.join(' ')).not.toMatch(/sound:|flash:/);
      const out = html(<EntryPage page={p} />);
      if (lines.length === 0) expect(out).toContain('The data sets no pattern');
      for (const line of lines) expect(out).toContain(line);
    }
    const words = (id: string) => signalLines(page('intl', id).entry);
    expect(words('rule:35c')).toEqual([
      '1 prolonged blast, then 2 short blasts; repeated at intervals of not more than 120 s.',
    ]);
    expect(words('rule:35b')![0]).toContain('2 prolonged blasts (2 s between them)');
    expect(words('rule:34d')![0]).toContain('at least 5 short blasts; in rapid succession');
    expect(words('rule:34b:port')![0]).toContain('not less than 10 s');
    expect(html(<EntryPage page={page('intl', 'rule:25a')} />)).not.toContain('review-signal');
  });

  it('indexes every page', () => {
    const out = html(<Index />);
    expect(out.match(/data-review-page=/g)?.length).toBe(PAGES.length);
  });
});
