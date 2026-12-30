// The aspect trainer's newest drills, of both its steps.

import { FormattedMessage } from 'react-intl';
import type { DrillRun } from '../engine/quizProgress';

export function AspectRuns({ runs }: { runs: DrillRun[] }) {
  return (
    <div className="panel">
      <h3>
        <FormattedMessage id="aspect.runs.title" />
      </h3>
      {runs.length === 0 ? (
        <p className="elim">
          <FormattedMessage id="aspect.runs.empty" />
        </p>
      ) : (
        <ul className="aspect-runs">
          {runs
            .slice(-5)
            .reverse()
            .map((r) => (
              <li key={r.at}>
                {'step' in r ? (
                  <FormattedMessage
                    id="aspect.runs.bearing"
                    values={{ right: r.right, pairs: r.pairs }}
                  />
                ) : (
                  <FormattedMessage
                    id="aspect.runs.row"
                    values={{ mean: r.meanError, within: r.within, scenes: r.scenes }}
                  />
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
