// Who does what in an encounter: each vessel's roles as colregs-engine
// assigns them, the paragraph that decides each, and what it set aside.
// Where the water is a narrow channel or a traffic separation scheme, the
// paragraphs of Rule 9 or 10 that govern it follow, those the engine found
// in force marked (searoom#132). The full roles panel is searoom#128.

import { FormattedMessage, useIntl } from 'react-intl';
import type { CircumstancesEvaluation } from 'colregs-engine';
import { RuleParagraphs } from './RuleParagraphs';
import { entryById } from './entryById';
import { evaluateCircumstancesIn } from '../engine/evaluate';
import type { Situation } from '../engine/situation';

/** The paragraphs each kind of water brings, in rule order. */
export const WATER_PARAGRAPHS = {
  narrow_channel: ['9(a)', '9(b)', '9(c)', '9(d)'],
  traffic_lane: ['10(b)', '10(c)', '10(i)', '10(j)'],
} as const;
export type Water = keyof typeof WATER_PARAGRAPHS;

export interface RoleLine {
  /** suffix of the closed vocabulary: `give-way`, `shall-not-impede` */
  role: string;
  cite: string;
}

export interface Verdict {
  /** suffix: `crossing`; absent when no classification fired */
  situation?: string;
  self: RoleLine[];
  other: RoleLine[];
  overridden: { cite: string; by: string }[];
  /** the cites of every entry that applied, from either vessel's seat */
  inForce: Set<string>;
  water: Water[];
}

const cite = (id: string) => entryById.get(id)?.cite ?? id;
const suffix = (v: string) => v.replace(/^[a-z_]+:/, '');

/** The engine's answer, read for the panel; null for a record it refuses,
 * as a half-built one from the controls can be. */
export function encounterVerdict(jurisdiction: string, s: Situation): Verdict | null {
  let r: CircumstancesEvaluation;
  try {
    r = evaluateCircumstancesIn(jurisdiction, s);
  } catch {
    return null;
  }
  const lines = (roles: CircumstancesEvaluation['roles']['self']) =>
    roles.map((x) => ({ role: suffix(x.role), cite: cite(x.by) }));
  const env = s.pair?.env;
  const self = lines(r.roles.self);
  const other = lines(r.roles.other);
  const setAside = new Set(r.overridden.map((o) => o.id));
  const overridden = r.overridden.map((o) => ({ cite: cite(o.id), by: cite(o.by) }));
  return {
    situation: r.situation && suffix(r.situation),
    self,
    other,
    overridden,
    // `applied` is read from own ship's seat only, set-aside entries
    // included; a duty that fired from the other's shows in the roles and in
    // what it set aside
    inForce: new Set([
      ...r.applied.filter((id) => !setAside.has(id)).map(cite),
      ...[...self, ...other].map((l) => l.cite),
      ...overridden.map((o) => o.by),
    ]),
    water: (Object.keys(WATER_PARAGRAPHS) as Water[]).filter(
      (w) => env?.[`env:${w}`] === true,
    ),
  };
}

function Roles({ who, lines }: { who: 'self' | 'other'; lines: RoleLine[] }) {
  const intl = useIntl();
  return (
    <li data-subject={who}>
      <strong>
        <FormattedMessage id={`situation.${who}`} />
      </strong>
      {': '}
      {lines.length === 0 ? (
        <FormattedMessage id="encounters.roles.none" />
      ) : (
        lines.map((l) => (
          <span key={`${l.role}-${l.cite}`} className="role-line" data-role={l.role}>
            <span className={`badge role-${l.role}`}>
              {intl.formatMessage({ id: `role.${l.role}` })}
            </span>{' '}
            {l.cite}
          </span>
        ))
      )}
    </li>
  );
}

export function EncounterRoles({
  jurisdiction,
  situation,
}: {
  jurisdiction: string;
  situation: Situation;
}) {
  const intl = useIntl();
  const v = encounterVerdict(jurisdiction, situation);
  if (!v) return null;
  return (
    <section className="panel encounter-roles">
      <h2>
        <FormattedMessage id="encounters.roles.title" />
      </h2>
      {v.situation && (
        <p className="encounter-situation">
          <FormattedMessage
            id="encounters.roles.situation"
            values={{ situation: intl.formatMessage({ id: `situation.${v.situation}` }) }}
          />
        </p>
      )}
      <ul className="encounter-role-list">
        <Roles who="self" lines={v.self} />
        <Roles who="other" lines={v.other} />
      </ul>
      {v.overridden.map((o) => (
        <p key={`${o.cite}-${o.by}`} className="elim" data-overridden={o.cite}>
          <FormattedMessage id="encounters.roles.overridden" values={o} />
        </p>
      ))}
      {v.water.map((w) => (
        <div key={w} className="encounter-water" data-water={w}>
          <h3>
            <FormattedMessage id={`encounters.water.${w}`} />
          </h3>
          {WATER_PARAGRAPHS[w].map((c) => {
            const live = v.inForce.has(c);
            return (
              <details key={c} className="entry" data-cite={c} data-live={live || undefined}>
                <summary>
                  <span className="entry-head">
                    <strong>{c}</strong>
                    <span>
                      <FormattedMessage id={`encounters.water.gist.${c}`} />
                    </span>
                    {live && (
                      <span className="badge in-force">
                        <FormattedMessage id="encounters.water.inForce" />
                      </span>
                    )}
                  </span>
                </summary>
                <RuleParagraphs cite={c} jurisdiction={jurisdiction} />
              </details>
            );
          })}
        </div>
      ))}
    </section>
  );
}
