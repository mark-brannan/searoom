// The roles panel for an encounter (searoom#128): which encounter this is
// and by which Rule, each vessel's role, the paragraph that decides it and
// anything it set aside; what own ship must do now, as a strip of the
// conduct paragraphs with the phase she is in marked; and why this verdict
// and not another, Rule by Rule. Every word of the verdict is the engine's
// (encounter.ts); this file only lays it out.

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import type { CircumstancesEvaluation, VesselRole } from 'colregs-engine';
import { GuidanceLine } from './ManoeuvreGuidance';
import { FogSignal } from './RestrictedVisibility';
import { RuleParagraphs } from './RuleParagraphs';
import { paragraphsForCite, ruleOf } from '../data/cites';
import { resolveParagraphs } from '../data/corpusText';
import { useCorpusId } from '../state/corpusContext';
import {
  ROLE_GOVERNS,
  SITUATION_DUTY,
  citeOf,
  constantNamed,
  eliminate,
  flatValue,
  fogSignalsIn,
  latchChanges,
  unlessRefusal,
  verdictOf,
} from '../engine/encounter';
import type { Clause, Encounter, Seat, Verdict } from '../engine/encounter';
import { NO_ROLES } from '../engine/manoeuvre';
import { sightingOf } from '../engine/situation';
import type { Situation, SituationKey } from '../engine/situation';
import { keyLabelId } from './SituationControls';

const suffix = (id: string) => id.replace(/^[a-z_0-9]+:/, '');

/** A closed-vocabulary value in the reader's words: `propulsion:sail` is
 * the catalog's `propulsion.sail`. */
function valueText(intl: IntlShape, v: unknown): string {
  if (v === undefined || v === null) return intl.formatMessage({ id: 'situation.unset' });
  if (typeof v === 'boolean')
    return intl.formatMessage({ id: v ? 'situation.yes' : 'situation.no' });
  if (typeof v === 'string' && v.includes(':')) {
    const [prefix, rest] = v.split(':');
    return intl.formatMessage({ id: `${prefix}.${rest}`, defaultMessage: v });
  }
  return String(v);
}

const SUBJECT: Record<string, string> = {
  self: 'situation.self',
  other: 'situation.other',
  pair: 'situation.pair',
};

/** The vessel a flat `<subject>:<class>:<key>` key is about, and the
 * catalog id of its label, as the controls label it (keyLabelId): read
 * from her side, the entry's `self` is the other vessel. */
export function keyLabel(flatKey: string, seat: Seat): { who: string; id: string } {
  const [subject, cls, ...rest] = flatKey.split(':');
  const key = rest.join(':');
  const who =
    seat === 'other' && subject === 'self'
      ? 'other'
      : seat === 'other' && subject === 'other'
        ? 'self'
        : subject!;
  const id =
    cls === 'fact'
      ? `fact.${key.replace(/_m$/, '').replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())}`
      : keyLabelId({ subject: who, key: `${cls}:${key}` } as SituationKey);
  return { who, id };
}

/** A flat key in the reader's words, its subject named from the seat the
 * entry was read from. */
function keyText(intl: IntlShape, flatKey: string, seat: Seat): string {
  const { who, id } = keyLabel(flatKey, seat);
  return intl.formatMessage(
    { id: 'encounters.why.key' },
    {
      subject: intl.formatMessage({ id: SUBJECT[who] ?? who, defaultMessage: who }),
      key: intl.formatMessage({ id, defaultMessage: flatKey.replace(/^[a-z]+:/, '') }),
    },
  );
}

/** A number in a predicate, glossed with facts.json's name for it when it
 * is one of the declared situation constants for that key. */
function boundText(intl: IntlShape, n: number, flatKey: string): string {
  const name = constantNamed(n, flatKey);
  return name
    ? intl.formatMessage(
        { id: 'encounters.cond.constant' },
        { n, name: intl.formatMessage({ id: `encounters.constant.${name}` }) },
      )
    : String(n);
}

/** Whether a condition reads as several joined by "and" or "or". */
const isCompound = (cond: unknown): boolean =>
  Array.isArray(cond) ||
  (!!cond &&
    typeof cond === 'object' &&
    ('any_of' in cond || Object.keys(cond).length > 1));

/** The condition a predicate puts on one key, in words. */
function conditionText(intl: IntlShape, cond: unknown, flatKey: string): string {
  if (Array.isArray(cond))
    return cond
      .map((c) => conditionText(intl, c, flatKey))
      .join(` ${intl.formatMessage({ id: 'encounters.cond.or' })} `);
  if (cond && typeof cond === 'object') {
    const o = cond as Record<string, unknown>;
    if ('not' in o) {
      // "not" governs the whole of a compound condition, so it is grouped
      const what = conditionText(intl, o.not, flatKey);
      return intl.formatMessage(
        { id: 'encounters.cond.not' },
        { what: isCompound(o.not) ? `(${what})` : what },
      );
    }
    if ('any_of' in o) return conditionText(intl, o.any_of, flatKey);
    const parts = (['gt', 'gte', 'lt', 'lte'] as const)
      .filter((op) => typeof o[op] === 'number')
      .map((op) =>
        intl.formatMessage(
          { id: `encounters.cond.${op}` },
          { n: boundText(intl, o[op] as number, flatKey) },
        ),
      );
    // an operator this does not know still shows, never a blank need
    return parts.length > 0
      ? parts.join(` ${intl.formatMessage({ id: 'encounters.cond.and' })} `)
      : JSON.stringify(cond);
  }
  return valueText(intl, cond);
}

/** One failing clause: what the key needs, and what it is. */
function ClauseLine({
  clause,
  situation,
  seat,
  derived,
}: {
  clause: Clause;
  situation: Situation;
  seat: Seat;
  derived: Record<string, string>;
}) {
  const intl = useIntl();
  if ('anyOf' in clause) {
    const alternatives = clause.anyOf.map((alt) =>
      Object.entries(alt)
        .map(([k, c]) =>
          intl.formatMessage(
            { id: 'encounters.why.term' },
            {
              key: keyText(intl, k, seat),
              need: conditionText(intl, c, k),
              actual: valueText(intl, flatValue(situation, k, seat, derived)),
            },
          ),
        )
        .join('; '),
    );
    return (
      <li>
        <FormattedMessage id="encounters.why.anyOf" />
        <ul>
          {alternatives.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </li>
    );
  }
  return (
    <li>
      <FormattedMessage
        id="encounters.why.term"
        values={{
          key: keyText(intl, clause.key, seat),
          need: conditionText(intl, clause.condition, clause.key),
          actual: valueText(intl, flatValue(situation, clause.key, seat, derived)),
        }}
      />
    </li>
  );
}

function RoleBadge({ role }: { role?: VesselRole }) {
  const intl = useIntl();
  const r = role?.role ?? 'role:none';
  return (
    <span className={`badge role ${suffix(r)}`}>
      {intl.formatMessage({ id: `role.${suffix(r)}` })}
    </span>
  );
}

/** The rule's own title, from the corpus the reader picked. */
function useRuleTitle(jurisdiction: string) {
  const corpusId = useCorpusId();
  return (cite: string) =>
    resolveParagraphs(jurisdiction, paragraphsForCite(cite, jurisdiction).slice(0, 1), corpusId)
      .items[0]?.shown?.para.rule_title;
}

/** The verdict in one line: the encounter type and the Rule deciding it. */
function verdictLine(intl: IntlShape, v: Verdict): string {
  const rule = v.by ? ruleOf(citeOf(v.by)) : undefined;
  if (v.situation && rule)
    return intl.formatMessage(
      { id: 'encounters.roles.typed' },
      { type: intl.formatMessage({ id: `situation.${suffix(v.situation)}` }), rule },
    );
  if (rule) return intl.formatMessage({ id: 'encounters.roles.byRule' }, { rule });
  return intl.formatMessage({ id: 'encounters.roles.none' });
}

/** One paragraph of the conduct strip, its text a click away. */
function StripItem({
  cite,
  title,
  now,
  note,
  jurisdiction,
}: {
  cite: string;
  title?: string;
  now?: boolean;
  note?: ReactNode;
  jurisdiction: string;
}) {
  return (
    <li className={`conduct-item${now ? ' now' : ''}`} aria-current={now ? 'step' : undefined}>
      <div className="conduct-head">
        <strong>{cite}</strong>
        {title && <span className="conduct-title">{title}</span>}
        {now && (
          <span className="badge now">
            <FormattedMessage id="encounters.conduct.now" />
          </span>
        )}
        {note}
      </div>
      <details>
        <summary>
          <FormattedMessage id="sandbox.rules.showText" />
        </summary>
        <RuleParagraphs cite={cite} jurisdiction={jurisdiction} />
      </details>
    </li>
  );
}

/** What own ship must do: the paragraphs her role puts her under, the
 * phase she is in marked, then Rule 8's action and Rule 2's caveat. In
 * restricted visibility, Rule 19's paragraphs and her Rule 35 signal too. */
function ConductStrip({
  situation,
  encounter,
  jurisdiction,
}: {
  situation: Situation;
  encounter: Encounter;
  jurisdiction: string;
}) {
  const intl = useIntl();
  const titleOf = useRuleTitle(jurisdiction);
  const v = verdictOf(encounter.evaluation);
  const phase = encounter.phases.self;
  const governs =
    (v.self && ROLE_GOVERNS[v.self.role]) ??
    (v.situation ? SITUATION_DUTY[v.situation] : undefined);
  const duties = governs ? paragraphsForCite(governs, jurisdiction) : [];
  // the phase may name a paragraph the role's own list leaves out: 13(d)
  if (phase && !duties.includes(phase)) duties.unshift(phase);
  const restricted = sightingOf(situation) === 'restricted';
  // 19(a) says when the Rule applies; the rest is what she does
  if (restricted)
    duties.push(...paragraphsForCite('19', jurisdiction).filter((c) => c !== '19(a)'));
  const fog = restricted ? fogSignalsIn(jurisdiction, situation.self.fact) : undefined;
  const fogCite = fog && (fog.exempt ?? (fog.entries[0] && citeOf(fog.entries[0])));
  // Rule 2 is carried, never computed: the evaluation says it is there
  const caveat = encounter.evaluation.provenance.represented
    .filter((p) => ruleOf(p.cite) === '2')
    .map((p) => p.cite);
  return (
    <section className="conduct" aria-labelledby="conduct-title">
      <h3 id="conduct-title">
        <FormattedMessage id="encounters.conduct.title" />
      </h3>
      {duties.length === 0 && (
        <p className="elim conduct-none">
          <FormattedMessage id="encounters.conduct.none" />
        </p>
      )}
      <ol className="conduct-strip">
        {duties.map((cite) => (
          <StripItem
            key={cite}
            cite={cite}
            title={titleOf(cite)}
            now={cite === phase}
            jurisdiction={jurisdiction}
          />
        ))}
        {fog && fogCite && (
          <StripItem
            cite={fogCite}
            title={titleOf(fogCite)}
            jurisdiction={jurisdiction}
            note={
              <FogSignal
                signals={fog}
                lengthM={Number(situation.self.fact['fact:length_m'] ?? 50)}
              />
            }
          />
        )}
        <StripItem
          cite="8"
          title={titleOf('8')}
          jurisdiction={jurisdiction}
          note={
            <span className="conduct-note">
              <FormattedMessage id="encounters.conduct.action" />
            </span>
          }
        />
        {caveat.map((cite) => (
          <StripItem
            key={cite}
            cite={cite}
            title={titleOf(cite)}
            jurisdiction={jurisdiction}
            note={
              <span className="conduct-note">
                <FormattedMessage id="encounters.conduct.caveat" />
              </span>
            }
          />
        ))}
      </ol>
      {v.other && (
        <p className="elim">
          <FormattedMessage
            id="encounters.conduct.other"
            values={{
              role: intl.formatMessage({ id: `role.${suffix(v.other.role)}` }),
              phase: encounter.phases.other ?? ROLE_GOVERNS[v.other.role] ?? '',
            }}
          />
        </p>
      )}
    </section>
  );
}

/** Why this verdict and not another: Rule by Rule, what holds or what the
 * nearest miss lacks; then what the 13(d) latch would change. */
function WhyNot({
  situation,
  evaluation,
  jurisdiction,
}: {
  situation: Situation;
  evaluation: CircumstancesEvaluation;
  jurisdiction: string;
}) {
  const intl = useIntl();
  // a few engine passes each: once per record, not once per render; a
  // seat-swapped or latched record the engine refuses loses this section
  // only, never the mode
  const reasons = useMemo(() => {
    try {
      return {
        ...eliminate(jurisdiction, situation, evaluation),
        latch: latchChanges(jurisdiction, situation, evaluation),
      };
    } catch (e) {
      unlessRefusal(e);
      return null;
    }
  }, [jurisdiction, situation, evaluation]);
  const roleText = (r?: VesselRole) =>
    intl.formatMessage({ id: `role.${suffix(r?.role ?? 'role:none')}` });
  if (!reasons)
    return (
      <section className="why-not" aria-labelledby="why-title">
        <h3 id="why-title">
          <FormattedMessage id="encounters.why.title" />
        </h3>
        <p className="elim" role="status">
          <FormattedMessage id="encounters.why.failed" />
        </p>
      </section>
    );
  const { checks, derived, latch } = reasons;
  return (
    <section className="why-not" aria-labelledby="why-title">
      <h3 id="why-title">
        <FormattedMessage id="encounters.why.title" />
      </h3>
      <ul className="why-rules">
        {checks.map((c) =>
          c.holds.length > 0 ? (
            <li key={c.rule} className="why-rule holds" data-rule={c.rule}>
              <span className="tick" aria-hidden="true">
                ✓{' '}
              </span>
              <FormattedMessage
                id="encounters.why.holds"
                values={{ rule: c.rule, cites: [...new Set(c.holds.map(citeOf))].join(', ') }}
              />
            </li>
          ) : (
            <li key={c.rule} className="why-rule misses" data-rule={c.rule}>
              <span className="x" aria-hidden="true">
                ✕{' '}
              </span>
              <FormattedMessage id="encounters.why.misses" values={{ rule: c.rule }} />
              {c.nearest
                // two entries of one paragraph failing alike read as one
                .filter(
                  (m, i, all) =>
                    all.findIndex(
                      (x) =>
                        citeOf(x.id) === citeOf(m.id) &&
                        x.seat === m.seat &&
                        JSON.stringify(x.failing) === JSON.stringify(m.failing),
                    ) === i,
                )
                .map((m) => (
                <div key={m.id} className="why-miss" data-entry={m.id}>
                  <FormattedMessage
                    id="encounters.why.nearest"
                    values={{ cite: citeOf(m.id), seat: m.seat }}
                  />
                  <ul>
                    {m.failing.map((f, i) => (
                      <ClauseLine
                        key={i}
                        clause={f}
                        situation={situation}
                        seat={m.seat}
                        derived={derived}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </li>
          ),
        )}
      </ul>
      {latch.map((l) => (
        <p key={l.seat} className="elim why-latch" data-seat={l.seat}>
          <FormattedMessage
            id="encounters.why.latch"
            values={{
              vessel: intl.formatMessage({ id: `encounters.why.vessel.${l.seat}` }),
              latched: String(l.latched),
              verdict: verdictLine(intl, l.verdict),
              self: roleText(l.verdict.self),
              other: roleText(l.verdict.other),
            }}
          />
        </p>
      ))}
    </section>
  );
}

export function RolesPanel({
  situation,
  encounter,
  jurisdiction,
  children,
}: {
  situation: Situation;
  encounter: Encounter;
  jurisdiction: string;
  /** the manoeuvre guidance, before the conduct strip */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const { evaluation } = encounter;
  const v = verdictOf(evaluation);
  const restricted = sightingOf(situation) === 'restricted';
  // Rule 19 by its scope entry, then any duty of Rules 4-10 that still holds
  const deciding = [
    ...(restricted ? evaluation.scope.filter((id) => citeOf(id) === '19(a)') : []),
    ...(v.by ? [v.by] : []),
  ];
  return (
    <section className="panel roles-panel" aria-labelledby="roles-title">
      <h2 id="roles-title">
        <FormattedMessage
          id={restricted ? 'encounters.roles.titleRestricted' : 'encounters.roles.title'}
        />
      </h2>
      <p className="verdict" aria-live="polite">
        {restricted
          ? intl.formatMessage({ id: 'encounters.roles.restricted' })
          : verdictLine(intl, v)}
      </p>
      <dl className="roles">
        <div>
          <dt>
            <FormattedMessage id="situation.self" />
          </dt>
          <dd data-seat="self">
            <RoleBadge role={v.self} />
          </dd>
        </div>
        <div>
          <dt>
            <FormattedMessage id="situation.other" />
          </dt>
          <dd data-seat="other">
            <RoleBadge role={v.other} />
          </dd>
        </div>
      </dl>
      {deciding.map((id) => (
        <div key={id} className="deciding" data-entry={id}>
          <h3>
            <FormattedMessage id="encounters.roles.decidedBy" values={{ cite: citeOf(id) }} />
          </h3>
          <RuleParagraphs cite={citeOf(id)} jurisdiction={jurisdiction} />
        </div>
      ))}
      {evaluation.overridden.length > 0 && (
        <>
          <h3>
            <FormattedMessage id="encounters.roles.overrides" />
          </h3>
          {evaluation.overridden.map((o) => (
            <p className="elim" key={`${o.id}-${o.by}`}>
              <span className="x">✕ </span>
              <FormattedMessage
                id="encounters.roles.overridden"
                values={{ cite: citeOf(o.id), by: citeOf(o.by) }}
              />
            </p>
          ))}
        </>
      )}
      {children}
      <ConductStrip situation={situation} encounter={encounter} jurisdiction={jurisdiction} />
      {restricted ? (
        // Rules 12-18 all fail on the one ground, so they are not gone through
        <section className="why-not" aria-labelledby="why-title">
          <h3 id="why-title">
            <FormattedMessage id="encounters.why.title" />
          </h3>
          <ul className="manoeuvre-lines">
            <GuidanceLine line={NO_ROLES} kind="note" jurisdiction={jurisdiction} />
          </ul>
        </section>
      ) : (
        <WhyNot situation={situation} evaluation={evaluation} jurisdiction={jurisdiction} />
      )}
    </section>
  );
}
