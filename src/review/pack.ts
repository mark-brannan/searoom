// The expert review pack (searoom #124): one page per applicability entry per
// jurisdiction, so an instructor or examiner can check every entry against
// the rule text without clicking through the app. This module is the pack's
// table of contents: which pages exist, the fact record each one shows, and
// the links a reviewer files a finding through. The pages themselves are
// ReviewPack.tsx; scripts/expert-review-pack.mjs prints them to one PDF.

import fixturesJson from 'colregs/fixtures/applicability-fixtures.json';
import { colregsVersion, engineVersion, navWrightVersion } from '../data/colregs';
import { JURISDICTION_IDS, resolveEntries } from '../data/jurisdictions';
import { evaluateSignalsIn } from '../engine/evaluate';
import type { DisplayEvaluation, Entry, FactRecord } from '../engine/types';

const fixtures = fixturesJson as unknown as {
  jurisdiction: string;
  cases: {
    name: string;
    facts: FactRecord;
    expect: (string | { entry: string })[];
    jurisdiction?: string;
  }[];
};

/** A fixture case: a named fact record and the jurisdiction it was written for. */
export interface Example {
  name: string;
  facts: FactRecord;
  jurisdiction: string;
}

/** One page of the pack. */
export interface ReviewPage {
  jurisdiction: string;
  entry: Entry;
  /** the fixture that fires this entry, preferring one written for this
   *  jurisdiction; none for an entry no fixture exercises */
  example?: Example;
}

const expects = (c: (typeof fixtures.cases)[number], id: string) =>
  c.expect.some((e) => (typeof e === 'string' ? e : e.entry) === id);

/**
 * The fact record a page shows: a fixture written for this jurisdiction
 * that expects the entry, else one written for any jurisdiction (an
 * inherited entry is exercised by the base's fixtures).
 */
export function exampleFor(entryId: string, jurisdiction: string): Example | undefined {
  const all = fixtures.cases
    .filter((c) => expects(c, entryId))
    .map((c) => ({
      name: c.name,
      facts: c.facts,
      jurisdiction: c.jurisdiction ?? fixtures.jurisdiction,
    }));
  return all.find((c) => c.jurisdiction === jurisdiction) ?? all[0];
}

/** Every page, jurisdiction by jurisdiction, entries in the data's order. */
export const PAGES: ReviewPage[] = JURISDICTION_IDS.flatMap((jurisdiction) =>
  resolveEntries(jurisdiction).map((entry) => ({
    jurisdiction,
    entry,
    example: exampleFor(entry.id, jurisdiction),
  })),
);

/** The page's own hash: `#/intl/rule:25a`, `#/us/inland/rule:25a`. */
export function pageHash(p: Pick<ReviewPage, 'jurisdiction' | 'entry'>): string {
  return `#/${p.jurisdiction}/${p.entry.id}`;
}

/** The page a hash names; undefined for the index or an unknown page. */
export function pageAt(hash: string): ReviewPage | undefined {
  let path: string;
  try {
    path = decodeURIComponent(hash.replace(/^#\/?/, ''));
  } catch {
    return undefined;
  }
  const cut = path.lastIndexOf('/');
  if (cut <= 0) return undefined;
  const jurisdiction = path.slice(0, cut);
  const id = path.slice(cut + 1);
  return PAGES.find((p) => p.jurisdiction === jurisdiction && p.entry.id === id);
}

/** The engine's answer for the page's record, under the page's jurisdiction. */
export function evaluationOf(p: ReviewPage): DisplayEvaluation | undefined {
  return p.example ? evaluateSignalsIn(p.jurisdiction, p.example.facts) : undefined;
}

/** True when the page's record fires its entry under the page's jurisdiction. */
export function firesHere(p: ReviewPage): boolean {
  return evaluationOf(p)?.applied.includes(p.entry.id) ?? false;
}

/** True when the entry draws something: lights or day shapes. */
export function isSignal(e: Entry): boolean {
  const x = e as { lights?: unknown[]; shapes?: unknown[] };
  return (x.lights?.length ?? 0) + (x.shapes?.length ?? 0) > 0;
}

/**
 * Why a page cannot be reviewed yet: its entry draws something, but the
 * engine returns no lawful display for its record. Undefined for a page
 * that is ready.
 */
export function notReadyReason(p: ReviewPage): string | undefined {
  const evaln = evaluationOf(p);
  if (!evaln || !isSignal(p.entry) || evaln.displays.length > 0) return undefined;
  const replaces = new Map(
    resolveEntries(p.jurisdiction).map((e) => [
      e.id,
      (e as { 'rel:in_lieu_of'?: string[] })['rel:in_lieu_of'] ?? [],
    ]),
  );
  const applied = (id: string) => replaces.get(id)!.filter((r) => evaln.applied.includes(r));
  for (const top of evaln.applied)
    for (const middle of applied(top))
      for (const base of applied(middle))
        return `the record applies ${top} in lieu of ${middle}, itself in lieu of ${base}. colregs-engine does not follow that two-step replacement, so it returns no lawful display.`;
  return 'colregs-engine returns no lawful display for this record; the cause has not been checked.';
}

/** The data releases a page was built from, for a finding to quote. */
export const VERSIONS = `colregs ${colregsVersion} · colregs-engine ${engineVersion} · nav-wright ${navWrightVersion}`;

/**
 * Where the pack is published, under the base it was built for (a preview
 * site's own path included); a finding links back to its page here.
 */
export const PACK_URL = new URL(
  `${import.meta.env.BASE_URL}review/`,
  'https://mark-brannan.github.io/',
).href;

const COLREGS_ISSUES = 'https://github.com/mark-brannan/colregs/issues/new';
const SEAROOM_ISSUES = 'https://github.com/mark-brannan/searoom/issues/new';
/** The searoom findings form, .github/ISSUE_TEMPLATE/expert-review.yml. */
export const FINDINGS_TEMPLATE = 'expert-review.yml';

/** The page's record as a finding carries it: the facts, or the entry's own
 *  conditions where no fixture fires it. */
export function recordJson(p: ReviewPage, indent = 2): string {
  return JSON.stringify(p.example?.facts ?? p.entry.when ?? {}, null, indent);
}

function title(p: ReviewPage): string {
  return `Expert review: ${p.entry.cite} (${p.entry.id}, ${p.jurisdiction})`;
}

/** GitHub refuses a new-issue URL much past 8 KB. A finding link longer than
 *  this drops the record, and the page offers the record to copy instead. */
export const LINK_CAP = 8000;

/** What a finding says the record is: a record that does not fire the entry
 *  is named as such, so the maintainer does not debug it as the failing one. */
function recordNote(p: ReviewPage, fires: boolean): string {
  if (!p.example) return "the entry's own conditions (no fixture fires it)";
  const named = `fixture "${p.example.name}"`;
  return fires ? named : `${named}, which does NOT fire this entry under ${p.jurisdiction}`;
}

/** The two finding links, carrying the record compact, or none at all. */
function linksWith(p: ReviewPage, fires: boolean, record: string | undefined) {
  const page = PACK_URL + pageHash(p);
  const note = recordNote(p, fires);
  const colregsBody = [
    `Found in the searoom expert review pack: ${page}`,
    '',
    `- Entry: \`${p.entry.id}\`, cited ${p.entry.cite}`,
    `- Jurisdiction: \`${p.jurisdiction}\``,
    `- Data: ${VERSIONS}`,
    `- Record: ${note}`,
    '',
    ...(record === undefined
      ? ['<!-- the record is too long for a link: copy it from the page and paste it here -->']
      : ['```json', record, '```']),
    '',
    '## What the rule says, and what the data says instead',
    '',
    '<!-- your note: the paragraph, what it requires, and where this entry departs from it -->',
    '',
  ].join('\n');
  const colregs = `${COLREGS_ISSUES}?${new URLSearchParams({
    title: title(p),
    body: colregsBody,
  })}`;
  const searoom = `${SEAROOM_ISSUES}?${new URLSearchParams({
    template: FINDINGS_TEMPLATE,
    title: title(p),
    page,
    entry: `${p.entry.id} (${p.entry.cite}), ${p.jurisdiction}${fires || !p.example ? '' : `; record: ${note}`}`,
    ...(record === undefined ? {} : { record }),
    versions: VERSIONS,
  })}`;
  return { colregs, searoom };
}

/**
 * The two ways a reviewer's note becomes an issue. The rule data is wrong:
 * a colregs issue carrying the failing record. The data is right and the
 * drawing or wording is wrong, or the reviewer is not sure which: the
 * searoom findings form, filled in with the page and the record. Where the
 * record would push a link past LINK_CAP, both links go without it and
 * `carriesRecord` is false.
 */
export function findingLinks(p: ReviewPage): {
  colregs: string;
  searoom: string;
  carriesRecord: boolean;
} {
  const fires = firesHere(p);
  const full = linksWith(p, fires, recordJson(p, 0));
  if (Math.max(full.colregs.length, full.searoom.length) <= LINK_CAP)
    return { ...full, carriesRecord: true };
  return { ...linksWith(p, fires, undefined), carriesRecord: false };
}
