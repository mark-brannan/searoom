// The Rules of the water an encounter is in (searoom#132): in a narrow
// channel the paragraphs of Rule 9, in a traffic separation scheme those of
// Rule 10, each in a line with its text a click away and the ones the engine
// found in force marked. Who holds which role is RolesPanel's.

import { FormattedMessage } from 'react-intl';
import type { CircumstancesEvaluation } from 'colregs-engine';
import { RuleParagraphs } from './RuleParagraphs';
import { citeOf } from '../engine/encounter';
import type { Situation } from '../engine/situation';

/** The paragraphs each kind of water brings, in rule order. */
const PARAGRAPHS = {
  narrow_channel: ['9(a)', '9(b)', '9(c)', '9(d)'],
  traffic_lane: ['10(b)', '10(c)', '10(i)', '10(j)'],
} as const;

/** The cites in force, from either vessel's seat. `applied` is read from own
 * ship's seat only and keeps what was set aside; a duty that fired from the
 * other's shows in the roles and in what it set aside. */
function citesInForce({ applied, overridden, roles }: CircumstancesEvaluation): Set<string> {
  const setAside = new Set(overridden.map((o) => o.id));
  return new Set(
    [
      ...applied.filter((id) => !setAside.has(id)),
      ...[...roles.self, ...roles.other].map((r) => r.by),
      ...overridden.map((o) => o.by),
    ].map(citeOf),
  );
}

export function WaterRules({
  situation,
  evaluation,
  jurisdiction,
}: {
  situation: Situation;
  evaluation: CircumstancesEvaluation;
  jurisdiction: string;
}) {
  const env = situation.pair?.env;
  const inForce = citesInForce(evaluation);
  return (['narrow_channel', 'traffic_lane'] as const)
    .filter((w) => env?.[`env:${w}`] === true)
    .map((w) => (
      <section key={w} className="panel water-rules" data-water={w}>
        <h2>
          <FormattedMessage id={`encounters.water.${w}`} />
        </h2>
        {PARAGRAPHS[w].map((cite) => {
          const live = inForce.has(cite);
          return (
            <details key={cite} className="entry" data-cite={cite} data-live={live || undefined}>
              <summary>
                <span className="entry-head">
                  <strong>{cite}</strong>
                  <span>
                    <FormattedMessage id={`encounters.water.gist.${cite}`} />
                  </span>
                  {live && (
                    <span className="badge in-force">
                      <FormattedMessage id="encounters.water.inForce" />
                    </span>
                  )}
                </span>
              </summary>
              <RuleParagraphs cite={cite} jurisdiction={jurisdiction} />
            </details>
          );
        })}
      </section>
    ));
}
