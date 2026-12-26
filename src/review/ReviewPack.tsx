// The expert review pack's pages (searoom #124): an index of every entry per
// jurisdiction, and one page per entry with the fact record in prose, the
// three views, the lawful displays and the verbatim paragraphs, ending in
// the two links a finding is filed through. The pack is for an instructor
// or examiner checking the app against the rules, so it speaks English and
// shows identifiers raw where the app's learner copy would hide them: the
// reviewer quotes them back.

import { useEffect, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { Arcs, BearingAside, Scene } from '../components/Scene';
import { DisplayChips } from '../components/DisplayChips';
import { RuleParagraphs } from '../components/RuleParagraphs';
import { describeFacts } from '../components/factLabel';
import { CorpusContext } from '../state/corpusContext';
import { defaultCorpusFor, DEFAULT_SANDBOX, isDay } from '../state/urlState';
import { JURISDICTION_IDS, jurisdictionMeta } from '../data/jurisdictions';
import type { SceneSettings } from '../components/Scene';
import {
  PACK_URL,
  PAGES,
  VERSIONS,
  appHashOf,
  evaluationOf,
  findingLinks,
  firesHere,
  isSignal,
  notReadyReason,
  openingOf,
  pageAt,
  pageHash,
  recordJson,
  signalLines,
} from './pack';
import type { ReviewPage } from './pack';

/** The pack, routed by the hash: the index, or one entry's page. */
export function ReviewPack() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const page = pageAt(hash);
  return page ? <EntryPage key={pageHash(page)} page={page} /> : <Index />;
}

function jurisdictionName(id: string): string {
  return jurisdictionMeta(id)?.instrument ?? id;
}

export function Index() {
  return (
    <main className="review" data-review-ready="index">
      <h1>Searoom — expert review pack</h1>
      <p>
        One page per applicability entry per jurisdiction: the fact record
        that fires it, the three views the app draws, every lawful display,
        any sound or flash signal, and the paragraphs it cites, quoted verbatim. Each page should take
        under a minute. Where the app contradicts the rule, file a finding
        from the foot of the page: the rule data goes to colregs, the
        drawing or wording to searoom.
      </p>
      <p className="review-meta">{VERSIONS}</p>
      {JURISDICTION_IDS.map((j) => {
        const pages = PAGES.filter((p) => p.jurisdiction === j);
        return (
          <section key={j} className="review-index">
            <h2>
              {jurisdictionName(j)} <code>{j}</code> — {pages.length} entries
            </h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Cite</th>
                  <th scope="col">Entry</th>
                  <th scope="col">Record</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((p) => (
                  <tr key={p.entry.id}>
                    <td>{p.entry.cite}</td>
                    <td>
                      <a href={pageHash(p)} data-review-page={pageHash(p)}>
                        <code>{p.entry.id}</code>
                      </a>
                    </td>
                    <td>{p.example?.name ?? '— (no fixture fires it)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}

function neighbours(p: ReviewPage) {
  const i = PAGES.indexOf(p);
  return { prev: PAGES[i - 1], next: PAGES[i + 1], n: i + 1 };
}

export function EntryPage({ page }: { page: ReviewPage }) {
  const intl = useIntl();
  const { entry, jurisdiction, example } = page;
  const evaln = useMemo(() => evaluationOf(page), [page]);
  const [displayIndex, setDisplayIndex] = useState(() => openingOf(page).displayIndex);
  const [additionsOn, setAdditionsOn] = useState(() => openingOf(page).additionsOn);
  const [settings, setSettings] = useState<SceneSettings>({ ...DEFAULT_SANDBOX });
  const patch = (s: Partial<SceneSettings>) => setSettings((o) => ({ ...o, ...s }));
  const { prev, next, n } = neighbours(page);
  const links = useMemo(() => findingLinks(page), [page]);
  const fires = useMemo(() => firesHere(page), [page]);
  const notReady = useMemo(() => notReadyReason(page), [page]);
  const [copyFailed, setCopyFailed] = useState(false);
  const display = evaln?.displays[Math.min(displayIndex, evaln.displays.length - 1)];
  const lights = useMemo(() => {
    if (!evaln || !display) return [];
    const extra = evaln.optionalAdditions
      .filter((a) => additionsOn.includes(a.id))
      .flatMap((a) => a.lights);
    return [...display.lights, ...extra];
  }, [evaln, display, additionsOn]);
  // by day the views draw her shapes in place of her lights
  const day = !!example && isDay(example.facts);
  const shapes = useMemo(() => {
    if (!evaln || !display || !day) return [];
    const extra = evaln.optionalAdditions
      .filter((a) => additionsOn.includes(a.id))
      .flatMap((a) => a.shapes);
    return [...display.shapes, ...extra];
  }, [evaln, display, day, additionsOn]);
  const appHash = useMemo(() => appHashOf(page), [page]);
  const appLink = appHash && `../${appHash}`;
  const signal = signalLines(entry);
  // the modality the app's rules panel shows: Rule 20(c) can shift it for
  // the page's record
  const modality = evaln?.modalities[entry.id] ?? entry.modality;

  return (
    <CorpusContext.Provider value={defaultCorpusFor(jurisdiction)}>
      <main className="review review-page" data-review-ready={pageHash(page)}>
        <nav className="review-nav" aria-label="Pack">
          <a href="#/">Index</a>
          {prev && <a href={pageHash(prev)}>‹ {prev.entry.cite}</a>}
          <span>
            {n} of {PAGES.length}
          </span>
          {next && <a href={pageHash(next)}>{next.entry.cite} ›</a>}
        </nav>
        <h1>
          {entry.cite} <code>{entry.id}</code>
        </h1>
        <p className="review-meta">
          {jurisdictionName(jurisdiction)} <code>{jurisdiction}</code>
          {modality && (
            <>
              {' · '}
              {intl.formatMessage({
                id: `modality.${modality.replace(/^modality:/, '')}`,
                defaultMessage: modality,
              })}
            </>
          )}
          {' · '}
          {VERSIONS}
        </p>

        <section>
          <h2>The fact record</h2>
          {example ? (
            <>
              <p className="review-prose">
                <strong>{example.name}</strong>
                {' — '}
                {describeFacts(intl, example.facts)}.
              </p>
              {!fires && (
                <p className="review-warn" role="note">
                  This record does not fire {entry.id} under {jurisdiction}
                  {example.jurisdiction === jurisdiction
                    ? ', though the fixture was written for it: a data gap, please flag it. '
                    : `: the fixture was written for ${example.jurisdiction}. `}
                  The views and displays below are this record&apos;s, not the
                  entry&apos;s.
                </p>
              )}
            </>
          ) : (
            <p className="review-prose">
              No fixture fires this entry, so the page shows its conditions
              as written: a situation between vessels, or a signal the
              engine does not draw.
            </p>
          )}
          <pre className="review-record">{recordJson(page)}</pre>
          {appLink && (
            <p>
              <a href={appLink}>Open this record in the app</a>
            </p>
          )}
          {example && !appLink && (
            <p className="review-prose">
              The app cannot open this record: its link does not carry every
              fact the page shows.
            </p>
          )}
        </section>

        {notReady && (
          <section>
            <p className="review-warn" role="note">
              <strong>Not ready for review</strong>: {notReady}
            </p>
          </section>
        )}

        {evaln && !notReady && isSignal(entry) && (
          <section>
            <h2>The three views</h2>
            <div className="review-views">
              <figure className="review-view review-model">
                <Scene
                  facts={example!.facts}
                  lights={lights}
                  shapes={shapes}
                  settings={settings}
                  onChange={patch}
                  views={['model']}
                />
                <figcaption>
                  {day ? 'By day' : '3D'}, from θ {Math.round(settings.theta)}°
                </figcaption>
              </figure>
              <figure className="review-view">
                <BearingAside
                  facts={example!.facts}
                  lights={lights}
                  theta={settings.theta}
                  onTheta={(theta) => patch({ theta })}
                  sky={settings.sky}
                />
                <figcaption>Bearing: lights only</figcaption>
              </figure>
              <figure className="review-view">
                <Arcs
                  facts={example!.facts}
                  lights={lights}
                  shapes={shapes}
                  theta={settings.theta}
                  onTheta={(theta) => patch({ theta })}
                />
                <figcaption>
                  {day ? 'Day shapes, from above' : "Arcs: each light's sector, from above"}
                </figcaption>
              </figure>
            </div>
          </section>
        )}

        {evaln && !notReady && (
          <section>
            <DisplayChips
              evaln={evaln}
              displayIndex={displayIndex}
              onDisplayIndex={setDisplayIndex}
              additionsOn={additionsOn}
              onAdditionsOn={setAdditionsOn}
              day={day}
            />
          </section>
        )}

        {signal && (
          <section>
            <h2>The signal, as the data has it</h2>
            {signal.map((line) => (
              <p className="review-prose review-signal" key={line}>
                {line}
              </p>
            ))}
            {signal.length === 0 && (
              <p className="review-prose review-signal">
                The data sets no pattern for this entry.
              </p>
            )}
          </section>
        )}

        <section>
          <h2>The paragraphs, verbatim</h2>
          <RuleParagraphs cite={entry.cite} jurisdiction={jurisdiction} />
        </section>

        <section className="review-finding">
          <h2>A finding</h2>
          <p>
            <a href={links.colregs} target="_blank" rel="noreferrer">
              The rule data is wrong → a colregs issue with this record
            </a>
          </p>
          <p>
            <a href={links.searoom} target="_blank" rel="noreferrer">
              The data is right, the drawing or wording is wrong, or not sure → a
              searoom finding
            </a>
          </p>
          {!links.carriesRecord && (
            <p className="review-warn" role="note">
              This record is too long to ride in a link: copy it, and paste it
              into the finding.{' '}
              <button
                type="button"
                onClick={() => {
                  setCopyFailed(false);
                  Promise.resolve()
                    .then(() => navigator.clipboard.writeText(recordJson(page)))
                    .catch(() => setCopyFailed(true));
                }}
              >
                Copy the record
              </button>
              {copyFailed && ' Copy failed: select the record above and copy it.'}
            </p>
          )}
          <p className="review-url">Page: {PACK_URL + pageHash(page)}</p>
        </section>
      </main>
    </CorpusContext.Provider>
  );
}
