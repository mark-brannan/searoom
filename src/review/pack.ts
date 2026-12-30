// The expert review pack (searoom #124): one page per applicability entry per
// jurisdiction, so an instructor or examiner can check every entry against
// the rule text without clicking through the app. This module is the pack's
// table of contents: which pages exist, the fact record each one shows, and
// the links a reviewer files a finding through. The pages themselves are
// ReviewPack.tsx; scripts/expert-review-pack.mjs prints them to one PDF.

import fixturesJson from 'colregs/fixtures/applicability-fixtures.json';
import situationsJson from 'colregs/fixtures/situation-fixtures.json';
import { colregsVersion, engineVersion, navWrightVersion } from '../data/colregs';
import { JURISDICTION_IDS, resolveEntries } from '../data/jurisdictions';
import { evaluateCircumstancesIn, evaluateSignalsIn } from '../engine/evaluate';
import type { Situation } from '../engine/situation';
import {
  DEFAULT_SANDBOX,
  DEFAULT_STATE,
  defaultCorpusFor,
  deserialize,
  isDay,
  serialize,
} from '../state/urlState';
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

const situations = situationsJson as unknown as {
  cases: { name: string; situation: Situation }[];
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
  /** the single-vessel fixture that fires this entry, preferring one written
   *  for this jurisdiction; none for an entry no such fixture exercises */
  example?: Example;
  /** with no example: the names of the two-vessel situation fixtures that
   *  fire the entry under this jurisdiction, its own rule's first */
  situations: string[];
}

const expects = (c: (typeof fixtures.cases)[number], id: string) =>
  c.expect.some((e) => (typeof e === 'string' ? e : e.entry) === id);

/** What the page's views and chips open on. */
export interface Opening {
  displayIndex: number;
  additionsOn: string[];
}

/** Where an answer draws an entry: the first display that holds it, or the
 *  usual display with the entry's own optional addition switched on. */
function drawnIn(evaln: DisplayEvaluation, entryId: string): Opening | undefined {
  const displayIndex = evaln.displays.findIndex((d) => d.entries.includes(entryId));
  if (displayIndex >= 0) return { displayIndex, additionsOn: [] };
  if (evaln.optionalAdditions.some((a) => a.id === entryId))
    return { displayIndex: 0, additionsOn: [entryId] };
  return undefined;
}

/** True when the views can show the entry on this record: it is drawn, and
 *  by the marks the hour calls for, shapes by day and lights by night. */
function showsOn(entry: Entry, jurisdiction: string, facts: FactRecord): boolean {
  const marks = isDay(facts) ? entry.shapes : entry.lights;
  return !!marks?.length && !!drawnIn(evaluateSignalsIn(jurisdiction, facts), entry.id);
}

/**
 * The fact record a page shows: a fixture written for this jurisdiction
 * that expects the entry, else one written for any jurisdiction (an
 * inherited entry is exercised by the base's fixtures). Among those, the
 * first whose views show an entry that draws something.
 */
export function exampleFor(entry: Entry, jurisdiction: string): Example | undefined {
  const all = fixtures.cases
    .filter((c) => expects(c, entry.id))
    .map((c) => ({
      name: c.name,
      facts: c.facts,
      jurisdiction: c.jurisdiction ?? fixtures.jurisdiction,
    }));
  const own = all.filter((c) => c.jurisdiction === jurisdiction);
  const pool = own.length > 0 ? own : all;
  const shown = isSignal(entry)
    ? pool.find((c) => showsOn(entry, jurisdiction, c.facts))
    : undefined;
  return shown ?? pool[0];
}

/** Every page, jurisdiction by jurisdiction, entries in the data's order. */
export const PAGES: ReviewPage[] = JURISDICTION_IDS.flatMap((jurisdiction) => {
  const replayed = situations.cases.map((c) => ({
    name: c.name,
    applied: evaluateCircumstancesIn(jurisdiction, c.situation).applied,
  }));
  return resolveEntries(jurisdiction).map((entry) => {
    const example = exampleFor(entry, jurisdiction);
    const names = example
      ? []
      : replayed.filter((c) => c.applied.includes(entry.id)).map((c) => c.name);
    const own = (name: string) => name.startsWith(`${entry.cite}:`);
    return {
      jurisdiction,
      entry,
      example,
      situations: [...names.filter(own), ...names.filter((n) => !own(n))],
    };
  });
});

/** What is true of a page with no record to show: which kind of fixture
 *  fires its entry, if any. */
export function noRecordNote(p: ReviewPage): string {
  const [first, ...more] = p.situations;
  if (first === undefined) return 'no fixture fires it';
  const rest = more.length > 0 ? `, and so do ${more.length} more` : '';
  return `no single-vessel fixture fires it; the two-vessel fixture "${first}" does${rest}`;
}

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

/** What a page opens on: its own entry drawn, wherever the record draws it. */
export function openingOf(p: ReviewPage): Opening {
  const evaln = evaluationOf(p);
  return (evaln && drawnIn(evaln, p.entry.id)) ?? { displayIndex: 0, additionsOn: [] };
}

/**
 * The app's hash for the page's record, opened on the same display; undefined
 * where the app would answer for a different record. The URL carries only some
 * facts, and the app fills an absent one from its defaults: she makes way
 * unless told otherwise, so a record silent on it says no.
 */
export function appHashOf(p: ReviewPage): string | undefined {
  if (!p.example) return undefined;
  const facts: FactRecord = { 'fact:making_way': false, ...p.example.facts };
  const hash = serialize({
    ...DEFAULT_STATE,
    mode: 'sandbox',
    jurisdiction: p.jurisdiction,
    corpus: defaultCorpusFor(p.jurisdiction),
    facts,
    sandbox: { ...DEFAULT_SANDBOX, ...openingOf(p) },
  });
  const back = deserialize(hash).facts;
  const carried = Object.entries(p.example.facts).every(
    ([k, v]) => JSON.stringify((back as Record<string, unknown>)[k]) === JSON.stringify(v),
  );
  const same =
    JSON.stringify(evaluateSignalsIn(p.jurisdiction, back)) === JSON.stringify(evaluationOf(p));
  return carried && same ? hash : undefined;
}

interface SignalItem {
  element: string;
  count?: number;
  at_least?: boolean;
  gap_s?: number;
  duration_s?: number;
  placement?: string;
}
interface SignalData {
  sequence: SignalItem[];
  repeat?: { max_interval_s?: number; min_interval_s?: number };
  rapid?: boolean;
  modality?: string;
}

/** An element's name in Rule 32, 34 and 35's words: one, and several. */
const ELEMENT_WORDS: Record<string, [string, string]> = {
  'sound:short_blast': ['short blast', 'short blasts'],
  'sound:prolonged_blast': ['prolonged blast', 'prolonged blasts'],
  'sound:bell_stroke': ['stroke on the bell', 'strokes on the bell'],
  'sound:bell_rapid': ['rapid ringing of the bell', 'rapid ringings of the bell'],
  'sound:gong_rapid': ['rapid sounding of the gong', 'rapid soundings of the gong'],
  'flash:manoeuvring': ['flash of the manoeuvring light', 'flashes of the manoeuvring light'],
};

function itemWords(x: SignalItem): string {
  const n = x.count ?? 1;
  const names = ELEMENT_WORDS[x.element];
  const details = [
    x.duration_s !== undefined && `about ${x.duration_s} s`,
    x.gap_s !== undefined && `${x.gap_s} s between them`,
    x.placement,
  ].filter(Boolean);
  return [
    x.at_least ? 'at least ' : '',
    `${n} ${names ? names[n === 1 ? 0 : 1] : x.element}`,
    details.length > 0 ? ` (${details.join(', ')})` : '',
  ].join('');
}

/**
 * The entry's sound or flash signals as the data holds them, one line each:
 * every count, gap, duration and interval, so a wrong one is there to be
 * seen. Undefined for an entry with no signal; empty for one whose data sets
 * no pattern (35(i), 35(j)).
 */
export function signalLines(e: Entry): string[] | undefined {
  const signals = (e as { signal?: SignalData[] }).signal;
  return signals?.map((s) => {
    const parts = [s.sequence.map(itemWords).join(', then ')];
    if (s.rapid) parts.push('in rapid succession');
    if (s.modality) parts.push(s.modality.replace(/^modality:/, ''));
    if (s.repeat?.max_interval_s !== undefined)
      parts.push(`repeated at intervals of not more than ${s.repeat.max_interval_s} s`);
    if (s.repeat?.min_interval_s !== undefined)
      parts.push(`repeated at intervals of not less than ${s.repeat.min_interval_s} s`);
    return `${parts.join('; ')}.`;
  });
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
 *  conditions where no single-vessel fixture fires it. */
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
  if (!p.example) return `the entry's own conditions (${noRecordNote(p)})`;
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
