// The rules reference: paragraph-keyed, deep-linkable (#/rules/27(a)(i)),
// quoted from the corpus the reader picked, with the USCG diagrams inline
// (those that draw a day shape beside their paragraph),
// the recorded known_omissions shown as first-class gaps, and the
// amendment state read from the declared edition (editions.json).
//
// Everything below is keyed off the jurisdiction in view: the skeleton is
// that jurisdiction's resolved one, so an Inland-only path appears and a path
// Inland does not spell does not. A restated path is marked as reading
// differently here, and a path the source voids carries colregs' own reason
// for the absence rather than going silently missing (colregs ADR 0020).
// The corpus is one of that jurisdiction's; an inherited path reads from the
// base corpus and says so, a missing one falls back visibly (REQ-LANG-7).

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  applyPatch,
  useApp,
  usePatch,
  useJurisdiction,
  useSituation,
  useSlice,
} from '../state/store';
import { BoatFilter } from '../components/MyBoat';
import { boatParagraphs } from '../engine/myBoat';
import { CorpusSwitcher } from '../components/CorpusSwitcher';
import { CorpusLine, MixedNote, Paragraph } from '../components/RuleParagraphs';
import {
  entriesForRule,
  factsForEntry,
  jurisdictionForEntry,
  ruleOf,
} from '../data/cites';
import { applicability, images as imagesData } from '../data/colregs';
import {
  corpusHandle,
  editionOf,
  gapsFor,
  instrumentOf,
  resolveParagraphs,
  ruleTitleFor,
} from '../data/corpusText';
import type { FactRecord } from '../engine/types';
import type { Corpus } from '../data/corpusText';
import {
  BASE_JURISDICTION,
  entrySuppressionsFor,
  isJurisdictionOnly,
  jurisdictionMeta,
  pathSuppressionsFor,
  resolveEntries,
  resolveSkeleton,
  restatedPathsFor,
} from '../data/jurisdictions';
import {
  entriesByParagraph,
  partOf,
  searchParagraphs,
} from '../data/rulesSearch';
import { shapeFiguresByParagraph } from '../data/shapeFigures';
import type { ShapeFigure } from '../data/shapeFigures';
import { jurisdictionExplainers } from '../data/signposts';
import { useCorpus } from '../state/corpusContext';
import { serialize, DEFAULT_STATE, defaultCorpusFor } from '../state/urlState';

function imageUrl(name: string): string {
  return `${import.meta.env.BASE_URL}rule-images/${name}`;
}

function sandboxHref(facts: FactRecord, jurisdiction: string): string {
  return serialize({
    ...DEFAULT_STATE,
    mode: 'sandbox',
    jurisdiction,
    corpus: defaultCorpusFor(jurisdiction),
    facts,
  });
}

function sandboxLink(entryId: string, jurisdiction: string): string | undefined {
  const facts = factsForEntry(entryId);
  if (!facts) return undefined;
  return sandboxHref(facts, jurisdictionForEntry(entryId) ?? jurisdiction);
}

/** A click that sets the Sandbox up in place, without a reload. */
function openLink(link: string | undefined) {
  return (ev: React.MouseEvent) => {
    if (!link) return;
    ev.preventDefault();
    history.pushState(null, '', link);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
}

export function Rules() {
  const jurisdiction = useJurisdiction();
  const { path: rulePath } = useSlice('rules');
  const patch = usePatch();
  // a paragraph's own link: this state, on that paragraph
  const pathHref = (p: string) =>
    serialize(applyPatch(useApp.getState().state, { mode: 'rules', rules: { path: p } }));
  const intl = useIntl();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const meta = jurisdictionMeta(jurisdiction);
  const corpus = useCorpus();
  const edition = editionOf(corpus);
  const instrument = instrumentOf(corpus);

  // identifiers never render raw in learner-facing copy (REQ-LANG-2): the
  // jurisdiction reaches prose as its catalog label, not as `us/inland`
  const jurisdictionName = intl.formatMessage({
    id: `jurisdiction.${jurisdiction}`,
    defaultMessage: meta?.instrument ?? jurisdiction,
  });

  // the short form is what fits a badge beside a paragraph path
  const jurisdictionShort = intl.formatMessage({
    id: `jurisdiction.short.${jurisdiction}`,
    defaultMessage: jurisdictionName,
  });

  const skeleton = useMemo(() => resolveSkeleton(jurisdiction), [jurisdiction]);
  const restated = useMemo(
    () => new Set(restatedPathsFor(jurisdiction)),
    [jurisdiction],
  );
  // A path the source spells but voids reaches the reader two ways: the
  // skeleton delta drops paths the source does not spell at all, and an entry
  // tombstone names a paragraph whose norm the source deliberately withholds
  // — Rule 28's "[Reserved]" is the second kind.
  const voided = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of pathSuppressionsFor(jurisdiction)) m.set(s.path, s.why);
    for (const s of entrySuppressionsFor(jurisdiction)) {
      if (!m.has(s.cite)) m.set(s.cite, s.why);
    }
    return m;
  }, [jurisdiction]);

  const byRule = useMemo(() => {
    const groups = new Map<string, string[]>();
    // every rule the jurisdiction spells, plus the rules whose only trace
    // here is an absence, so a voided path is never silently missing
    const paths = [...Object.keys(skeleton), ...voided.keys()];
    for (const path of paths) {
      const rule = ruleOf(path);
      if (!groups.has(rule)) groups.set(rule, []);
      const list = groups.get(rule)!;
      if (!list.includes(path)) list.push(path);
    }
    return [...groups.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [skeleton, voided]);

  // rule -> images that illustrate it, via the entries actually in force
  // here: a tombstoned entry's figure would illustrate a norm this
  // jurisdiction does not carry
  const imagesByRule = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of resolveEntries(jurisdiction)) {
      const rule = ruleOf(e.cite);
      if (!m.has(rule)) m.set(rule, new Set());
      for (const img of e.images ?? []) m.get(rule)!.add(img);
    }
    return m;
  }, [jurisdiction]);

  const shapeFigures = useMemo(
    () => shapeFiguresByParagraph(jurisdiction),
    [jurisdiction],
  );
  // those are beside their paragraphs, so the rule's own list leaves them out
  const besideParagraphs = useMemo(
    () => new Set([...shapeFigures.values()].flat().map((f) => f.name)),
    [shapeFigures],
  );

  // a corpus's recorded gaps for paths the skeleton does not carry; a gap
  // on a skeleton path is already reported inline, beside the paragraph
  const looseGaps = useMemo(
    () => gapsFor(corpus).filter((g) => !skeleton[g.path]),
    [corpus, skeleton],
  );

  // every spelled paragraph resolved once against the corpus in view: the
  // search reads the same words the reader is shown
  const allResolved = useMemo(
    () =>
      resolveParagraphs(jurisdiction, Object.keys(skeleton), corpus.id).items,
    [jurisdiction, skeleton, corpus.id],
  );
  const resolvedByPath = useMemo(
    () => new Map(allResolved.map((r) => [r.path, r])),
    [allResolved],
  );
  const hits = useMemo(
    () =>
      searchParagraphs(
        allResolved.map((r) => ({ path: r.path, text: r.shown?.para.text })),
        query,
      ),
    [allResolved, query],
  );
  const searching = query.trim().length > 0;
  // my boat: only the paragraphs her situations' rules cite
  const [mine, setMine] = useState(false);
  const { facts } = useSituation();
  const herPaths = useMemo(
    () => (mine ? boatParagraphs(jurisdiction, facts).filter((p) => resolvedByPath.has(p)) : null),
    [mine, jurisdiction, facts, resolvedByPath],
  );
  const listed = herPaths
    ? searching
      ? hits.filter((p) => herPaths.includes(p))
      : herPaths
    : hits;

  // part -> rules, for the browse tree
  const tree = useMemo(() => {
    const parts = new Map<string, [string, string[]][]>();
    for (const [rule, paths] of byRule) {
      const part = partOf(rule);
      if (!parts.has(part)) parts.set(part, []);
      parts.get(part)!.push([rule, paths]);
    }
    return [...parts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [byRule]);

  const goTo = (p: string) => (ev: React.MouseEvent) => {
    ev.preventDefault();
    patch({ rules: { path: p } });
  };

  const sandboxChip = (e: { id: string }) => {
    const link = sandboxLink(e.id, jurisdiction);
    return (
      <a
        key={e.id}
        className="chip"
        href={link}
        onClick={openLink(link)}
        title={intl.formatMessage({ id: 'rules.openInSandbox' })}
      >
        {e.id} → <FormattedMessage id="rules.openInSandbox" />
      </a>
    );
  };

  // entries citing a paragraph, each one click from the Sandbox
  const citing = useMemo(
    () => entriesByParagraph(jurisdiction),
    [jurisdiction],
  );
  const entriesFooter = (p: string) => {
    const es = citing.get(p) ?? [];
    if (es.length === 0) return null;
    return (
      <div className="chips" data-testid={`cited-by-${p}`}>
        <span className="corpus-line">
          <FormattedMessage id="rules.entriesCiting" />
        </span>
        {es.map(sandboxChip)}
      </div>
    );
  };

  const ruleImage = (img: string) => (
    <img
      className="rule-image"
      src={imageUrl(img)}
      alt={imagesData.images[img]?.captions?.[0] ?? `USCG diagram ${img}`}
      loading="lazy"
    />
  );

  const shapeFigure = ({ name, situation }: ShapeFigure) => {
    const link =
      situation && sandboxHref(situation.facts, situation.jurisdiction);
    return (
      <figure key={name} className="rule-figure">
        {link ? (
          <a href={link} onClick={openLink(link)}>
            {ruleImage(name)}
            <figcaption className="corpus-line">
              <FormattedMessage id="rules.openInSandboxByDay" />
            </figcaption>
          </a>
        ) : (
          ruleImage(name)
        )}
      </figure>
    );
  };

  useEffect(() => {
    if (rulePath && containerRef.current) {
      const el = containerRef.current.querySelector(
        `[data-path="${CSS.escape(rulePath)}"]`,
      );
      el?.scrollIntoView({ block: 'center' });
    }
  }, [rulePath, jurisdiction]);

  return (
    <div ref={containerRef}>
      <div className="panel">
        <h2>
          <FormattedMessage id="rules.title" />
        </h2>
        <p className="elim">
          <FormattedMessage id="rules.subtitle" />
        </p>
        <p className="corpus-line">
          <FormattedMessage id="rules.corpusNote" />
        </p>
        <p className="corpus-line">
          <FormattedMessage
            id="rules.instrument"
            values={{
              instrument: meta?.instrument ?? jurisdiction,
              edition: meta?.skeleton ?? '',
              amendedThrough: meta?.amendedThrough ?? '',
            }}
          />
        </p>
      </div>

      <div className="panel">
        <input
          type="search"
          className="rules-search"
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
          placeholder={intl.formatMessage({ id: 'rules.search.placeholder' })}
          aria-label={intl.formatMessage({ id: 'rules.search.label' })}
        />
        <div className="chips">
          <BoatFilter mine={mine} onMine={setMine} />
        </div>
        <p className="corpus-line" data-testid="rules-corpus-top">
          <CorpusLine corpus={corpus} /> ·{' '}
          <FormattedMessage
            id="rules.instrument"
            values={{
              instrument: meta?.instrument ?? jurisdiction,
              edition: meta?.skeleton ?? '',
              amendedThrough: meta?.amendedThrough ?? '',
            }}
          />
        </p>
        {searching || herPaths ? (
          <div data-testid="rules-results">
            <p className="elim">
              <FormattedMessage
                id={searching ? 'rules.search.count' : 'rules.myBoat.count'}
                values={{ count: listed.length }}
              />
            </p>
            {listed.map((p) => {
              const r = resolvedByPath.get(p)!;
              return (
                <Paragraph
                  key={p}
                  r={r}
                  highlight={searching ? query : undefined}
                  footer={entriesFooter(p)}
                  label={
                    <a
                      href={pathHref(p)}
                      onClick={goTo(p)}
                      style={{ textDecoration: 'none' }}
                    >
                      <strong>{p}</strong>
                    </a>
                  }
                />
              );
            })}
          </div>
        ) : (
          <nav aria-label={intl.formatMessage({ id: 'rules.tree.label' })}>
            {tree.map(([part, rules]) => (
              <details
                key={part}
                open={rules.some(([r]) => r === ruleOf(rulePath ?? ''))}
              >
                <summary>
                  <FormattedMessage id={`rules.part.${part}`} />
                </summary>
                {rules.map(([rule, paths]) => (
                  <details
                    key={rule}
                    className="rules-tree-rule"
                    open={rule === ruleOf(rulePath ?? '')}
                  >
                    <summary>
                      <a
                        href={pathHref(paths[0])}
                        onClick={goTo(paths[0])}
                      >
                        Rule {rule}
                      </a>
                      {' — '}
                      {ruleTitleFor(
                        jurisdiction,
                        paths.filter((x) => skeleton[x]),
                        corpus.id,
                      ) ?? ''}
                    </summary>
                    <div className="chips">
                      {paths.map((p) => (
                        <a
                          key={p}
                          className={`chip${rulePath === p ? ' active' : ''}`}
                          href={pathHref(p)}
                          onClick={goTo(p)}
                        >
                          {p}
                        </a>
                      ))}
                    </div>
                  </details>
                ))}
              </details>
            ))}
          </nav>
        )}
      </div>

      <div className="panel">
        <h3>
          <FormattedMessage id="corpus.switcher.title" />
        </h3>
        <CorpusSwitcher
          corpusId={corpus.id}
          jurisdiction={jurisdiction}
          onPick={(id) => patch({ corpus: id })}
        />
        <p className="picker-note">
          <FormattedMessage id="corpus.switcher.note" />
        </p>
        <p className="corpus-line">
          <CorpusLine corpus={corpus} link /> ·{' '}
          <FormattedMessage
            id="corpus.retrieved"
            values={{ retrieved: corpus.source.retrieved ?? '—' }}
          />
        </p>
        <p className="corpus-line">
          <FormattedMessage
            id="corpus.rights"
            values={{
              text: corpus.rights.source_text,
              basis: corpus.rights.redistribution_basis,
            }}
          />
        </p>
        {corpus.rights.attribution && (
          <p className="corpus-line">{corpus.rights.attribution}</p>
        )}
        {corpus.note && <p className="corpus-line">{corpus.note}</p>}
      </div>

      {jurisdiction !== BASE_JURISDICTION && (
        <div className="panel">
          <h3>
            <FormattedMessage
              id="rules.differs.title"
              values={{ jurisdiction: jurisdictionName }}
            />
          </h3>
          <p className="elim">
            <FormattedMessage
              id="rules.differs.p1"
              values={{
                restated: restated.size,
                voided: voided.size,
                instrument: meta?.instrument ?? jurisdiction,
              }}
            />
          </p>
          {(jurisdictionExplainers[jurisdiction] ?? []).map((key) => (
            <p className="elim" key={key}>
              <FormattedMessage id={key} />
            </p>
          ))}
          <div className="chips">
            {[...restated]
              .sort()
              .map((p) => (
                <a
                  key={p}
                  className="chip"
                  href={pathHref(p)}
                  onClick={(ev) => {
                    ev.preventDefault();
                    patch({ rules: { path: p } });
                  }}
                >
                  {p}
                  {isJurisdictionOnly(jurisdiction, p) ? ' +' : ''}
                </a>
              ))}
          </div>
          <p className="elim">
            <a
              href="https://github.com/mark-brannan/colregs/blob/main/docs/adr/0020-skeleton-is-a-delta.md"
              target="_blank"
              rel="noreferrer"
            >
              <FormattedMessage id="rules.differs.link" />
            </a>
          </p>
        </div>
      )}

      <div className="panel">
        <h3>
          <FormattedMessage id="rules.amendment.title" />
        </h3>
        <p className="elim">
          <FormattedMessage
            id="rules.amendment.p1"
            values={{
              instrument: instrument ?? corpus.edition,
              edition: corpus.edition,
              amended: edition?.amended_through ?? '—',
              inForce: edition?.in_force ?? '—',
              corpus: corpusHandle(corpus),
              status: intl.formatMessage({
                id: `corpus.editionStatus.${corpus.edition_status}`,
              }),
            }}
          />
        </p>
        {edition?.note && <p className="corpus-line">{edition.note}</p>}
        {jurisdiction === BASE_JURISDICTION && (
          <>
            <p className="elim">
              <FormattedMessage id="rules.amendment.p2" />
            </p>
            <p className="elim">
              <a
                href="https://github.com/mark-brannan/colregs/blob/main/docs/verification/2026-08-30-q6-q8.md"
                target="_blank"
                rel="noreferrer"
              >
                <FormattedMessage id="rules.amendment.link" />
              </a>
            </p>
          </>
        )}
      </div>

      <div className="panel">
        <h3>
          <FormattedMessage id="rules.knownOmissions.title" />
        </h3>
        <p className="elim">
          <FormattedMessage
            id="rules.knownOmissions.intro"
            values={{ count: (applicability.known_omissions ?? []).length }}
          />
        </p>
        {(applicability.known_omissions ?? []).map((o) => (
          <div className="entry" key={o.cite}>
            <div className="entry-head">
              <strong>{o.cite}</strong>
              <span className="badge">gap</span>
            </div>
            <p className="elim">{o.what}</p>
            <p className="corpus-line">{o.why}</p>
          </div>
        ))}
      </div>

      {byRule.map(([rule, paths]) => {
        const entries = entriesForRule(rule, jurisdiction);
        const spelled = paths.filter((p) => skeleton[p]);
        const resolved = resolveParagraphs(jurisdiction, spelled, corpus.id);
        const byPath = new Map(resolved.items.map((r) => [r.path, r]));
        const ruleTitle = ruleTitleFor(jurisdiction, spelled, corpus.id);
        const ruleImages = [...(imagesByRule.get(rule) ?? [])].filter(
          (img) => !besideParagraphs.has(img),
        );
        // every corpus a paragraph of this rule was read from, in order
        const sources = new Map<string, Corpus>();
        for (const r of resolved.items) {
          if (r.shown) sources.set(r.shown.corpus.id, r.shown.corpus);
        }
        return (
          <div className="panel" key={rule} id={`rule-${rule}`}>
            <h3>
              Rule {rule}
              {ruleTitle ? ` — ${ruleTitle}` : ''}
            </h3>
            <MixedNote
              fallbackCount={resolved.fallbackCount}
              total={resolved.items.length}
              fallbackCorpus={resolved.fallbackCorpus}
            />
            {entries.length > 0 && (
              <div className="chips">{entries.map(sandboxChip)}</div>
            )}
            {paths.map((p) => {
              const why = voided.get(p);
              const r = byPath.get(p);
              if (!r) {
                return (
                  <div key={p} data-path={p} className="rule-text">
                    <strong>{p}</strong>{' '}
                    <span className="badge">
                      <FormattedMessage id="rules.voided" />
                    </span>
                    <p className="corpus-line">{why}</p>
                  </div>
                );
              }
              const selected = rulePath === p;
              return (
                <div
                  key={p}
                  data-path={p}
                  style={
                    selected
                      ? { borderLeft: '2px solid var(--green)', paddingLeft: 6 }
                      : undefined
                  }
                >
                  <div className="rule-row">
                    <Paragraph
                      r={r}
                      highlight={searching ? query : undefined}
                      footer={entriesFooter(p)}
                      label={
                        <>
                          <a
                            href={pathHref(p)}
                            onClick={(ev) => {
                              ev.preventDefault();
                              patch({ rules: { path: p } });
                            }}
                            style={{ textDecoration: 'none' }}
                          >
                            <strong>{p}</strong>
                          </a>
                          {restated.has(p) && (
                            <>
                              {' '}
                              <span className="badge">
                                <FormattedMessage
                                  id={
                                    isJurisdictionOnly(jurisdiction, p)
                                      ? 'rules.only'
                                      : 'rules.restated'
                                  }
                                  values={{ jurisdiction: jurisdictionShort }}
                                />
                              </span>
                            </>
                          )}
                        </>
                      }
                    />
                    {shapeFigures.get(p)?.map(shapeFigure)}
                  </div>
                  {why && <p className="corpus-line">{why}</p>}
                </div>
              );
            })}
            {looseGaps
              .filter((g) => ruleOf(g.path) === rule)
              .map((g) => (
                <p key={g.path} className="corpus-line">
                  <FormattedMessage
                    id="rules.gap"
                    values={{ path: g.path, reason: g.reason }}
                  />
                </p>
              ))}
            {[...sources.values()].map((c) => (
              <p className="corpus-line" key={c.id}>
                <CorpusLine corpus={c} link /> — {c.source.publisher}
              </p>
            ))}
            {ruleImages.length > 0 && (
              <details>
                <summary>USCG diagrams ({ruleImages.length})</summary>
                {ruleImages.map((img) => (
                  <Fragment key={img}>{ruleImage(img)}</Fragment>
                ))}
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
