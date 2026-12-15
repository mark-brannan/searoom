// The tow or pushed group in the Sandbox: every vessel of it drawn at scale
// with her own lawful display, from abeam and from above, the tow length
// against Rule 24's threshold, and each vessel's display in words. The
// threshold is read from the data (nav-wright's towThreshold), never
// written here.

import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { TowPlanView, TowProfileView, towThreshold } from 'nav-wright';
import type { SceneLabels } from 'nav-wright';
import { applicability, lights as lightCatalog } from '../data/colregs';
import type { Display, DisplayEvaluation, DisplayLight, FactRecord } from '../engine/types';
import { towGroupFromRecords } from '../render/navWright';
import { inUnit } from '../engine/group';
import { useLightText } from './displayText';
import { useSceneLabels } from './Scene';

const NO_DISPLAY: Display = { entries: [], lights: [], shapes: [], chosen: [] };

export function useTowLabels(): SceneLabels {
  const intl = useIntl();
  const scene = useSceneLabels();
  return useMemo(
    () => ({
      ...scene,
      towPlanAlt: intl.formatMessage({ id: 'group.plan.alt' }),
      towProfileAlt: intl.formatMessage({ id: 'group.profile.alt' }),
      towLength: (lengthM: number, thresholdM: number | undefined) =>
        intl.formatMessage(
          {
            id:
              thresholdM === undefined
                ? 'group.towLength'
                : lengthM > thresholdM
                  ? 'group.towLength.over'
                  : 'group.towLength.notOver',
          },
          { length: Math.round(lengthM), threshold: thresholdM },
        ),
      towThreshold: (thresholdM: number) =>
        intl.formatMessage({ id: 'group.threshold' }, { threshold: thresholdM }),
    }),
    [intl, scene],
  );
}

export function TowScene({
  jurisdiction,
  lead,
  lights,
  group,
  members,
  day = false,
}: {
  jurisdiction: string;
  /** the record her display was evaluated from, and her own length when that differs */
  lead: { facts: FactRecord; lengthM?: number };
  /** the lead's lights: her display's, plus any optional additions switched on */
  lights: DisplayLight[];
  group: FactRecord[];
  /** each member's own evaluation, in the group's order */
  members: DisplayEvaluation[];
  /** by day: nav-wright's tow views take no time, so say they are night */
  day?: boolean;
}) {
  const intl = useIntl();
  const labels = useTowLabels();
  const lightText = useLightText();
  const threshold = useMemo(
    () => towThreshold(applicability, jurisdiction),
    [jurisdiction],
  );
  const composite = lead.facts['fact:composite_unit'] === true;
  const memberDisplays = members.map((e) => e.displays[0] ?? NO_DISPLAY);
  const tow = useMemo(
    () =>
      towGroupFromRecords(
        { facts: lead.facts, display: { ...NO_DISPLAY, lights }, lengthM: lead.lengthM },
        group.map((facts, i) => ({
          facts,
          display: members[i]?.displays[0] ?? NO_DISPLAY,
        })),
        { lights: lightCatalog },
      ),
    [lead, lights, group, members],
  );
  const leadName = intl.formatMessage({
    id:
      lead.facts['fact:activity'] === 'activity:pushing'
        ? 'group.lead.pushing'
        : 'group.lead.towing',
  });

  return (
    <section className="panel tow-panel" data-members={group.length}>
      <h2>
        <FormattedMessage id={composite ? 'group.title.composite' : 'group.title'} />
      </h2>
      {day && (
        <p className="elim tow-night">
          <FormattedMessage id="group.night" />
        </p>
      )}
      <TowProfileView group={tow} threshold={threshold} labels={labels} />
      <TowPlanView group={tow} threshold={threshold} labels={labels} />
      <ol className="tow-displays">
        <li data-vessel="lead">
          <strong>{leadName}</strong>{' '}
          {lightText(lights)}
        </li>
        {memberDisplays.map((d, i) => (
          <li key={i} data-vessel={`member-${i + 1}`}>
            <strong>
              <FormattedMessage id="group.member" values={{ n: i + 1 }} />
            </strong>{' '}
            {composite && group[i] && inUnit(group[i]) ? (
              <FormattedMessage id="group.member.inUnit" />
            ) : (
              lightText(d.lights)
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
