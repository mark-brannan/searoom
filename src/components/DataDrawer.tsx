import { FormattedMessage } from 'react-intl';
import { entryById } from './entryById';
import {
  colregsVersion,
  engineVersion,
  navWrightVersion,
} from '../data/colregs';
import { corpusHandle } from '../data/corpusText';
import { useCorpus } from '../state/corpusContext';
import type { DisplayEvaluation, FactRecord } from '../engine/types';

/** One raw record the drawer prints: its heading's message id and the value. */
export interface DrawerRecord {
  titleId: string;
  value: unknown;
}

/** The Sandbox's records: the fact record and the entries that applied. */
export function displayRecords(evaln: DisplayEvaluation, facts: FactRecord): DrawerRecord[] {
  return [
    { titleId: 'drawer.factRecord', value: facts },
    { titleId: 'drawer.applied', value: evaln.applied.map((id) => entryById.get(id)) },
  ];
}

export function DataDrawer({
  records,
  jurisdiction,
  open,
  onOpen,
}: {
  records: DrawerRecord[];
  jurisdiction: string;
  open?: boolean;
  onOpen?: (open: boolean) => void;
}) {
  const corpus = useCorpus();
  return (
    <div className="panel drawer">
      <details
        open={open}
        onToggle={(e) => onOpen?.((e.target as HTMLDetailsElement).open)}
      >
        <summary>
          <FormattedMessage id="drawer.title" />
        </summary>
        <h3>
          <FormattedMessage id="drawer.package" />
        </h3>
        <p className="corpus-line">
          <FormattedMessage
            id="drawer.packageLine"
            values={{
              version: colregsVersion,
              engine: engineVersion,
              navWright: navWrightVersion,
              jurisdiction: jurisdiction,
              corpus: `${corpusHandle(corpus)} ${corpus.edition}`,
              tier: corpus.tier,
              language: corpus.language,
            }}
          />
        </p>
        {records.map((r) => (
          <section key={r.titleId}>
            <h3>
              <FormattedMessage id={r.titleId} />
            </h3>
            <pre>{JSON.stringify(r.value, null, 1)}</pre>
          </section>
        ))}
      </details>
    </div>
  );
}
