// A tow or pushed group (Rule 24): the vessel in the situation's fact record
// leads, and the group is the ordered list of vessel records she tows or
// pushes, each her own fact record. The engine evaluates one vessel at a
// time, so a group is evaluated record by record: each vessel shows her own
// lawful display, the towing vessel hers under 24(a) or 24(c), each tow
// hers under 24(e) to 24(h).

import { evaluateSignalsIn } from './evaluate';
import type { DisplayEvaluation, FactRecord, FactValue } from './types';

type FactBag = Record<string, FactValue | undefined>;

/** The activities whose vessel leads a group: she tows or she pushes. */
export const LEAD_ACTIVITIES = ['activity:towing', 'activity:pushing'];

/** colregs' `fact:tow_rigidity` values, in the order the controls offer them. */
export const TIES = [
  'tow_rigidity:line',
  'tow_rigidity:alongside',
  'tow_rigidity:pushed_ahead',
];

/** A barge's length when one is added, m. */
export const BARGE_LENGTH_M = 60;

export function leadsGroup(facts: FactRecord): boolean {
  return LEAD_ACTIVITIES.includes(String(facts['fact:activity']));
}

/** The group the record leads: none unless she tows or pushes. */
export function groupOf(facts: FactRecord, group: FactRecord[]): FactRecord[] {
  return leadsGroup(facts) ? group : [];
}

/** How a vessel joins this lead unless set otherwise: pushed ahead of a
 * pushing vessel, on a line astern of a towing one. */
export function tieFor(lead: FactRecord): string {
  return lead['fact:activity'] === 'activity:pushing'
    ? 'tow_rigidity:pushed_ahead'
    : 'tow_rigidity:line';
}

/** A barge for this lead: being towed or pushed, unpowered, her tie the lead's default. */
export function bargeFor(lead: FactRecord): FactRecord {
  return {
    'fact:activity': 'activity:being_towed',
    'fact:position': 'position:underway',
    'fact:length_m': BARGE_LENGTH_M,
    'fact:tow_rigidity': tieFor(lead),
  } as FactRecord;
}

/** The group re-tied to a lead that changed between towing and pushing. */
export function retie(lead: FactRecord, group: FactRecord[]): FactRecord[] {
  const tie = tieFor(lead);
  return group.map((m) => ({ ...m, 'fact:tow_rigidity': tie }) as FactRecord);
}

/** 24(b): a member of the lead's composite unit is one pushed ahead of her. */
export function inUnit(member: FactRecord): boolean {
  return member['fact:tow_rigidity'] === 'tow_rigidity:pushed_ahead';
}

/**
 * The record the lead's display is evaluated from, and her own length when
 * it differs. 24(b) lights a composite unit as one power-driven vessel of the
 * unit's length, the pusher and the vessels pushed ahead of her end to end,
 * so her record carries that length; her own is what the scene draws. A
 * vessel held any other way is not of the unit and keeps her own display.
 */
export function leadRecord(
  facts: FactRecord,
  group: FactRecord[],
): { facts: FactRecord; lengthM?: number } {
  const members = groupOf(facts, group);
  const own = facts['fact:length_m'];
  if (facts['fact:composite_unit'] !== true || typeof own !== 'number')
    return { facts };
  const pushed = members
    .filter(inUnit)
    .map((m) => m['fact:length_m'])
    .filter((n): n is number => typeof n === 'number');
  if (pushed.length === 0) return { facts };
  const unit = pushed.reduce((s, n) => s + n, own);
  return {
    facts: { ...(facts as FactBag), 'fact:length_m': unit } as FactRecord,
    lengthM: own,
  };
}

/** Each member's own evaluation, in order. */
export function evaluateMembers(
  jurisdiction: string,
  facts: FactRecord,
  group: FactRecord[],
): DisplayEvaluation[] {
  return groupOf(facts, group).map((m) => evaluateSignalsIn(jurisdiction, m));
}
