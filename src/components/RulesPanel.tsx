import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { selectHull } from 'nav-wright';
import type { PlacedLight } from 'nav-wright';
import { RuleParagraphs } from './RuleParagraphs';
import { entryById } from './entryById';
import { paragraphsForCite } from '../data/cites';
import { corpusHandle, resolveParagraphs } from '../data/corpusText';
import { lights as lightCatalog } from '../data/colregs';
import { annexIJurisdiction, placeLights } from '../render/navWright';
import { useCorpusId } from '../state/corpusContext';
import type {
  DisplayEvaluation,
  DisplayLight,
  Entry,
  FactRecord,
} from '../engine/types';

/** What the panel reads of an evaluation: the entries that applied and
 * each one's modality. A display's and an encounter's both carry it. */
type Applied = Pick<DisplayEvaluation, 'applied' | 'modalities'>;

function imageUrl(name: string): string {
  return `${import.meta.env.BASE_URL}rule-images/${name}`;
}

/** The lights an entry put up whose height Annex I set, highest first,
 * keyed by the applied entry that required them: a light another entry's
 * import brought in (24(b) lights a composite unit by 23(a)) is that
 * entry's, since the imported one has no row of its own. */
function annexIHeights(
  placed: readonly PlacedLight[],
  lights: readonly DisplayLight[],
  applied: readonly string[],
) {
  const via = new Map(lights.map((l) => [l.source_entry, l.via]));
  const byEntry = new Map<string, PlacedLight[]>();
  for (const l of placed) {
    if (!l.basis?.length || l.heightM === undefined) continue;
    const id = applied.includes(l.sourceEntry)
      ? l.sourceEntry
      : (via.get(l.sourceEntry) ?? l.sourceEntry);
    byEntry.set(id, [...(byEntry.get(id) ?? []), l]);
  }
  for (const ls of byEntry.values())
    ls.sort((a, b) => b.heightM! - a.heightM!);
  return byEntry;
}

/** Where Annex I put each of an entry's lights, and the paragraphs that put
 * it there (searoom#94): read with the entry's text, not instead of it.
 * The heading names whose Annex I it is, and under another jurisdiction a
 * note says the heights are not that jurisdiction's own. */
function AnnexIBasis({
  heights,
  jurisdiction,
}: {
  heights: readonly PlacedLight[];
  jurisdiction: string;
}) {
  const intl = useIntl();
  const short = (id: string) =>
    intl.formatMessage({ id: `jurisdiction.short.${id}`, defaultMessage: id });
  const source = short(annexIJurisdiction);
  return (
    <div className="annex-basis">
      <h3>
        <FormattedMessage id="sandbox.rules.annexI.title" values={{ source }} />
      </h3>
      {jurisdiction !== annexIJurisdiction && (
        <p className="elim">
          <FormattedMessage
            id="sandbox.rules.annexI.otherSource"
            values={{ source, jurisdiction: short(jurisdiction) }}
          />
        </p>
      )}
      <ul>
        {heights.map((l) => (
          <li key={l.key}>
            {intl.formatMessage(
              { id: 'sandbox.rules.annexI.height' },
              {
                light: intl.formatMessage({
                  id: `light.${l.lightId.replace(/^light:/, '')}`,
                }),
                height: intl.formatNumber(l.heightM!, {
                  maximumFractionDigits: 1,
                }),
                cites: intl.formatList(
                  l.basis!.map((c) => c.replace(/^AnxI\./, '')),
                ),
              },
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryRow({
  entry,
  evaln,
  jurisdiction,
  heights,
}: {
  entry: Entry;
  evaln: Applied;
  jurisdiction: string;
  heights?: readonly PlacedLight[];
}) {
  const intl = useIntl();
  // closed vocabularies are prefixed identifiers (colregs ADR 0017); the
  // catalog and the badge class both key off the suffix, as every other
  // vocabulary in the app does
  const modality = (evaln.modalities[entry.id] ?? entry.modality).replace(
    /^modality:/,
    '',
  );
  // the badge names the corpus that actually supplies this entry's text —
  // inherited or fallen back — not merely the one the reader picked, which
  // may carry none of it yet (REQ-LANG-3, REQ-LANG-7)
  const corpusId = useCorpusId();
  const { items } = resolveParagraphs(
    jurisdiction,
    paragraphsForCite(entry.cite, jurisdiction),
    corpusId,
  );
  const sources = new Map(
    items.flatMap((r) =>
      r.shown ? [[r.shown.corpus.id, r.shown.corpus]] : [],
    ),
  );
  return (
    <div className="entry">
      <div className="entry-head">
        <span className="entry-id">{entry.id}</span>
        <strong>{entry.cite}</strong>
        <span className={`badge ${modality}`}>
          {intl.formatMessage({ id: `modality.${modality}` })}
        </span>
        {[...sources.values()].map((corpus) => (
          <span className="badge tier" key={corpus.id}>
            {corpusHandle(corpus)} ·{' '}
            {intl.formatMessage({ id: `corpus.tier.${corpus.tier}` })} ·{' '}
            {corpus.language}
          </span>
        ))}
      </div>
      <details>
        <summary>
          <FormattedMessage id="sandbox.rules.showText" />
        </summary>
        <RuleParagraphs cite={entry.cite} jurisdiction={jurisdiction} />
        {(entry.images ?? []).map((img) => (
          <img
            key={img}
            className="rule-image"
            src={imageUrl(img)}
            alt={`USCG diagram for ${entry.cite}`}
            loading="lazy"
          />
        ))}
        {heights && (
          <AnnexIBasis heights={heights} jurisdiction={jurisdiction} />
        )}
      </details>
    </div>
  );
}

/** The entries that applied, each with its modality badge and its text:
 * any evaluation result, any mode. Given the lights on show, an entry whose
 * lights Annex I placed also cites the paragraphs behind their heights. */
export function RulesPanel({
  evaln,
  jurisdiction,
  facts,
  lights,
  titleId = 'sandbox.rules.title',
  explainId = 'sandbox.rules.explain',
}: {
  evaln: Applied;
  jurisdiction: string;
  facts?: FactRecord;
  lights?: DisplayLight[];
  titleId?: string;
  explainId?: string;
}) {
  const heights = useMemo(
    () =>
      facts && lights
        ? annexIHeights(
            placeLights(lights, selectHull(facts).spec, facts, lightCatalog),
            lights,
            evaln.applied,
          )
        : new Map<string, PlacedLight[]>(),
    [facts, lights, evaln.applied],
  );
  return (
    <div className="panel">
      <h2>
        <FormattedMessage id={titleId} />
      </h2>
      <p className="elim">
        <FormattedMessage id={explainId} />
      </p>
      {evaln.applied
        .map((id) => entryById.get(id)!)
        .map((e) => (
          <EntryRow
            key={e.id}
            entry={e}
            evaln={evaln}
            jurisdiction={jurisdiction}
            heights={heights.get(e.id)}
          />
        ))}
    </div>
  );
}
