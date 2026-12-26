// The signal table, read from colregs' Part D data (ADR 0022): every
// applicability entry that sequences `sound:` elements is a signal here, and
// `data/sounds.json` says what each element is. Nothing in this file is a
// copy of the rule: the sequence, the repeat interval, the modality and the
// citation come from the entries, and the paragraph's words come from the
// corpus the reader picked (`resolveParagraph`, in the mode).
//
// What stays searoom's is the sounding of it — how long a bell stroke rings,
// how a rapid blast is spaced — because the rules name "short", "prolonged"
// and "rapid" and leave the appliance to the sailor. `soundSignals.test.ts`
// checks the durations this app plays against those the data states.
//
// Situation wording is UI chrome in the message catalog, as every other
// label in the app is.
//
// Light signals — Rule 34(b)'s manoeuvring light and 34(d)'s flashes — are
// entries too, and silent: the whistle signal they supplement is the row,
// and `silentEntries` names the entries the table leaves to the eye.

import { applicability, rules } from './colregs';
import {
  DEFAULT_GAP_S,
  RAPID_GAP_S,
  type SignalElement,
  type SignalPattern,
  type Sound,
} from '../audio/signalPattern';

export type SignalCategory =
  | 'manoeuvre' // Rule 34, in sight of one another
  | 'restricted-visibility' // Rule 35
  | 'attention'; // Rule 36

export interface SoundSignal {
  /** the entry's id without `rule:`, `:` read as `.` — stable, and the i18n key stem */
  id: string;
  /** the applicability entry this signal is read from */
  entry: string;
  /** citation unit, as everywhere else in the app */
  paragraph: string;
  rule: string;
  jurisdiction: string;
  category: SignalCategory;
  /** `shall` or `may` — the entry's modality, without its namespace */
  modality: string;
  /** what makes her sound it: the entry's `when`, spelled out */
  trigger: string;
  pattern: SignalPattern;
  /**
   * Hull length in metres the whistle band is chosen from when this signal
   * is sounded on its own — the entry's own length floor where it names one
   * (35(g)'s hundred metres), otherwise the mode's picker decides.
   */
  lengthM?: number;
}

/**
 * sounds.json's `sound:` elements, by the sound this app plays for each.
 * The test checks it names every `sound:` element the file defines; the
 * file itself is not bundled for it.
 */
export const SOUND_OF: Record<string, Sound> = {
  'sound:short_blast': 'short',
  'sound:prolonged_blast': 'prolonged',
  'sound:bell_rapid': 'bell_rapid',
  'sound:bell_stroke': 'bell',
  'sound:gong_rapid': 'gong_rapid',
};

/** 35(h)'s "separate and distinct strokes" of the bell. */
const STROKE_GAP_S = 0.6;
/** Bell forward, gong aft: the gong follows the bell closely. */
const BELL_TO_GONG_GAP_S = 0.5;
/** A rapid blast, as Rule 34(d) asks for: shorter than the Rule 32 second. */
const RAPID_BLAST_S = 0.8;

interface DataElement {
  element: string;
  count?: number;
  gap_s?: number;
  duration_s?: number;
}
interface DataSignal {
  sequence: DataElement[];
  repeat?: { max_interval_s?: number; min_interval_s?: number };
  rapid?: boolean;
  modality?: string;
}
interface DataEntry {
  id: string;
  jurisdiction: string;
  cite: string;
  when?: Record<string, unknown>;
  signal?: DataSignal[];
  modality?: string;
}

/** One entry's signal as a pattern; undefined when it is not for the ear. */
function patternOf(sig: DataSignal): SignalPattern | undefined {
  const flat: { sound: Sound; own?: number; gap?: number }[] = [];
  for (const item of sig.sequence) {
    const sound = SOUND_OF[item.element];
    if (!sound) return undefined; // a flash: the light's, not the ear's
    for (let i = 0; i < (item.count ?? 1); i++) {
      flat.push({ sound, own: item.duration_s, gap: item.gap_s });
    }
  }
  const elements: SignalElement[] = flat.map((f, i) => {
    const next = flat[i + 1];
    let gapAfterS = f.gap;
    if (gapAfterS === undefined && next) {
      if (sig.rapid) gapAfterS = RAPID_GAP_S;
      else if (f.sound === 'bell' && next.sound === 'bell') gapAfterS = STROKE_GAP_S;
      else if (f.sound === 'bell_rapid' && next.sound === 'gong_rapid')
        gapAfterS = BELL_TO_GONG_GAP_S;
      else gapAfterS = DEFAULT_GAP_S;
    }
    const el: SignalElement = { sound: f.sound };
    if (gapAfterS !== undefined) el.gapAfterS = gapAfterS;
    if (sig.rapid) el.durationS = RAPID_BLAST_S;
    else if (f.own !== undefined) el.durationS = f.own;
    return el;
  });
  const pattern: SignalPattern = { elements };
  if (sig.repeat?.max_interval_s) pattern.repeatEveryS = sig.repeat.max_interval_s;
  return pattern;
}

function spell(v: unknown): string {
  if (Array.isArray(v)) return v.join('|');
  if (v && typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** An entry's `when`, one `key=value` per condition. */
function describeWhen(when: Record<string, unknown> | undefined): string {
  return Object.entries(when ?? {})
    .map(([k, v]) => `${k}=${spell(v)}`)
    .join(' · ');
}

const ruleOf = (cite: string) => cite.replace(/\(.*$/, '');

const categoryOf = (rule: string): SignalCategory | undefined =>
  rule === '34'
    ? 'manoeuvre'
    : rule === '35'
      ? 'restricted-visibility'
      : rule === '36'
        ? 'attention'
        : undefined;

const pathOrder = Object.keys(rules.skeletons.intl.paragraphs);

const entries = (applicability.entries as unknown as DataEntry[]).filter(
  (e) => e.jurisdiction === 'intl' && categoryOf(ruleOf(e.cite)),
);

function build(): SoundSignal[] {
  const out: SoundSignal[] = [];
  for (const e of entries) {
    const rule = ruleOf(e.cite);
    for (const sig of e.signal ?? []) {
      const pattern = patternOf(sig);
      if (!pattern) continue;
      const floor = (e.when?.['fact:length_m'] as { gte?: number } | undefined)
        ?.gte;
      out.push({
        id: e.id.replace(/^rule:/, '').replace(/:/g, '.'),
        entry: e.id,
        paragraph: e.cite,
        rule,
        jurisdiction: e.jurisdiction,
        category: categoryOf(rule)!,
        modality: (sig.modality ?? e.modality ?? 'modality:shall').replace(
          /^modality:/,
          '',
        ),
        trigger: describeWhen(e.when),
        pattern,
        ...(floor !== undefined ? { lengthM: floor } : {}),
      });
    }
  }
  // paragraph order as the skeleton spells it; entries of one paragraph keep
  // the data's order
  const rank = (s: SoundSignal) => {
    const i = pathOrder.indexOf(s.paragraph);
    return i < 0 ? pathOrder.length : i;
  };
  return out
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i)
    .map(({ s }) => s);
}

export const signals: SoundSignal[] = build();

/**
 * The Part D entries of Rules 34-36 that carry a signal and no sound: the
 * manoeuvring light's flashes (34(b), 34(d)). Listed so a test can say the
 * silence is accounted for rather than a signal dropped.
 */
export const silentEntries: string[] = entries
  .filter(
    (e) =>
      (e.signal ?? []).length > 0 &&
      (e.signal ?? []).every((s) => patternOf(s) === undefined),
  )
  .map((e) => e.id);

/**
 * Rule 36 prescribes no pattern — any signal that cannot be mistaken for one
 * of these. It is a row in the mode with nothing to play, which is the
 * content, not a gap.
 */
export const attentionParagraph = {
  paragraph: '36',
  rule: '36',
  jurisdiction: 'intl',
  id: '36.attention',
};

/** Signals for a jurisdiction. Only `intl` is modelled; see the mode's note. */
export function signalsFor(jurisdiction: string): SoundSignal[] {
  return jurisdiction === 'intl' ? signals : [];
}

export function signalById(id: string): SoundSignal | undefined {
  return signals.find((s) => s.id === id);
}

/** Signals grouped by the rule they come from, in paragraph order. */
export function signalsByRule(
  jurisdiction: string,
): { rule: string; signals: SoundSignal[] }[] {
  const out: { rule: string; signals: SoundSignal[] }[] = [];
  for (const s of signalsFor(jurisdiction)) {
    const last = out[out.length - 1];
    if (last && last.rule === s.rule) last.signals.push(s);
    else out.push({ rule: s.rule, signals: [s] });
  }
  return out;
}

/**
 * The Rule 34 signal that accompanies a manoeuvre, by the action an
 * encounter recommends. The seam the Encounters milestone plugs into
 * (searoom #89 step 4): it takes an action identifier and gives back the
 * signal, so the encounter panel never has to know the table's shape.
 */
const ACTION_SIGNALS: Record<string, string> = {
  'action:alter_starboard': '34a.starboard',
  'action:alter_port': '34a.port',
  'action:astern_propulsion': '34a.astern',
  'action:doubt': '34d',
  'action:overtake_starboard': '34c_i.starboard',
  'action:overtake_port': '34c_i.port',
};

export function signalForAction(action: string): SoundSignal | undefined {
  const id = ACTION_SIGNALS[action];
  return id ? signalById(id) : undefined;
}

/** An entry's signal for the ear, by the entry's own id. */
export function signalByEntry(entry: string): SoundSignal | undefined {
  return signals.find((s) => s.entry === entry);
}

/** How many flashes of the manoeuvring light an entry prescribes, 34(b) and
 * 34(d); undefined for one that is not the light's. */
export function flashesOf(entry: string): number | undefined {
  const sequence = entries.find((e) => e.id === entry)?.signal?.[0]?.sequence ?? [];
  if (!sequence.some((x) => x.element.startsWith('flash:'))) return undefined;
  return sequence.reduce((n, x) => n + (x.count ?? 1), 0);
}
