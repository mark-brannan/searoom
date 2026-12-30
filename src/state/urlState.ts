// The URL hash carries the app state for the mode in view, so any
// configuration is shareable — including which signpost panel is open. Hash
// routing keeps GitHub Pages happy. Deep-link shape for rules: #/rules/27(a)(i).

import type { FactRecord, FactValue } from '../engine/types';
import type { QuizDifficulty } from '../engine/quiz';
import type { EncounterKind } from '../engine/encounterQuiz';
import { BASE_JURISDICTION, isJurisdiction } from '../data/jurisdictions';
import { PRESETS } from '../data/presets';
import { DEFAULT_SITUATION, ENCOUNTER_PRESETS } from '../data/encounterPresets';
import {
  SITUATION_KEYS,
  isDerivable,
  keyId,
  situationValue,
  withDerived,
  withSituationValue,
} from '../engine/situation';
import type { Situation, SituationKey, Subject } from '../engine/situation';
import { DEFAULT_CHOP, DEFAULT_TILT, MAX_TILT } from 'nav-wright/model';
import {
  DEFAULT_CORPUS_ID,
  corpusById,
  corpusIn,
  jurisdictionOf,
  referenceCorpusFor,
} from '../data/corpusText';

// FactRecord (from colregs-engine/schema) has no index signature — each key
// carries its own literal type. The URL codec below reads/writes facts by a
// key it only knows dynamically (from FACT_PARAMS), so it works over this
// looser view and casts back to FactRecord at the boundary.
type FactBag = Record<string, FactValue | undefined>;

export type Mode =
  | 'sandbox'
  | 'identify'
  | 'quiz'
  | 'flashcards'
  | 'aspect'
  | 'rules'
  | 'sound'
  | 'vessels'
  | 'encounters';
// 'profile' is unwired from the Sandbox (refs #218); the type keeps its code compiling.
export type View = 'profile' | 'model' | 'plan';

/** The Sandbox's view state: how the vessel is shown, not what she is. */
export interface SandboxView {
  view: View;
  theta: number;
  /** Camera elevation above the waterline in the 3D views, degrees. */
  tilt: number;
  displayIndex: number;
  additionsOn: string[];
  /** 3D view hull hint, percent: 0 is off, 100 is plain to see. */
  hullHint: number;
  /** 3D view range to her, nautical miles: the hull hint is full at
   *  RANGE_MIN_NM and gone by RANGE_MAX_NM (nav-wright's hullHintOpacity). */
  range: number;
  /** 3D view sky, percent: 0 is black, 100 is a lighter night blue. */
  sky: number;
  /** 3D view sea, percent: 0 is black, 100 is deep navy. It opens near
   *  black (nav-wright's own default); around 30 is a lit sea. */
  sea: number;
  /** 3D view, her lights' reflection on the water, percent; 0 is none. */
  reflection: number;
  /** The waves that break the reflection up, percent: 0 is a flat calm. */
  waves: number;
  /** 3D view bloom, the glare round each light, percent; 0 is none. */
  bloom: number;
  /** 3D view, her own lights falling on her hull, percent; 0 is none. */
  hullLight: number;
  /** 3D view moonlight on her hull, percent: 100 is a full moon. */
  moon: number;
  /** 3D view horizon, its brightness in percent; 0 draws none. */
  horizon: number;
  /** 3D view without the seascape: her lights on black, no sea, sky or
   *  hull hint (the strict exam view). Off by default. */
  lightsOnly: boolean;
  /** 3D view mesh, by nav-wright file name; '' is the hull's default. */
  mesh: string;
  /** The lights-only view beside the 3D view. */
  bearingAside: boolean;
  drawer: boolean;
  /** A second jurisdiction to show her under, beside the one in view; ''
   *  is off. */
  compare: string;
}

/** The Quiz's view state. */
export interface QuizView {
  /** Run seed; question n asks seed + n - 1, so a URL reopens it. */
  seed: number;
  /** Question number within the run, from 1. */
  n: number;
  direction: QuizDirection;
  mode: QuizMode;
  /** Drill: only scenarios exercising this rule number; '' is all. */
  rule: string;
  /** Difficulty; a new run starts on easy. */
  difficulty: QuizDifficulty;
}

/** The Encounters mode's state: the two-vessel situation record in view. */
export interface EncountersView {
  situation: Situation;
  /** The derivable keys (engine/situation.ts DERIVABLE) the user set
   * directly, by id (`pair:geo:cpa_m`); the rest follow what they are
   * derived from. */
  direct: string[];
}

/** The Rules reader's view state. */
export interface RulesView {
  /** The paragraph in view, e.g. 27(a)(i). */
  path: string | null;
}

/**
 * The app state: the situation (jurisdiction and fact record), one view-state
 * slice per mode that has one, and preferences. A mode reads and writes its
 * own slice; a new mode adds a slice without touching another's.
 */
export interface AppState {
  mode: Mode;
  /** which jurisdiction's resolved rule set the app evaluates against */
  jurisdiction: string;
  facts: FactRecord;
  /**
   * The vessels `facts` tows or pushes, in order from her, each her own
   * fact record (Rule 24): a tow or pushed group. Read only while she tows
   * or pushes (engine/group.ts).
   */
  group: FactRecord[];
  sandbox: SandboxView;
  quiz: QuizView;
  rules: RulesView;
  encounters: EncountersView;
  signpost: string | null;
  /** UI language (catalog). Independent of the rule-text corpus — REQ-LANG-1. */
  locale: string;
  /**
   * Rule-text corpus id from colregs data/corpora.json, e.g. intl@2016.es.boe.
   * Belongs to `jurisdiction`; a jurisdiction switch re-picks its reference.
   */
  corpus: string;
}

/** The view-state slices, each owned by the mode of the same name. */
export type SliceKey = 'sandbox' | 'quiz' | 'rules' | 'encounters';
export const SLICES: SliceKey[] = ['sandbox', 'quiz', 'rules', 'encounters'];

/** A change to the state; a slice in it is merged into that slice. */
export type StatePatch = Partial<Omit<AppState, SliceKey>> & {
  [K in SliceKey]?: Partial<AppState[K]>;
};

/** What is asked: a vessel's lights, either way round, or an encounter. */
export type QuizDirection = 'forward' | 'reverse' | 'mixed' | EncounterKind;
export const QUIZ_DIRECTIONS: QuizDirection[] = [
  'forward',
  'reverse',
  'mixed',
  'verdict',
  'sighting',
  'action',
];

export type QuizMode = 'practice' | 'drill' | 'exam';
export const QUIZ_MODES: QuizMode[] = ['practice', 'drill', 'exam'];

export const DEFAULT_FACTS: FactRecord = {
  'fact:propulsion': 'propulsion:sail',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 12,
};

// The 3D view's camera elevation bounds are nav-wright's; re-exported so
// the rest of the app keeps one import path for URL-state constants.
export { DEFAULT_TILT, MAX_TILT };

/** The corpus a jurisdiction reads unless the URL says otherwise. */
export function defaultCorpusFor(jurisdiction: string): string {
  return referenceCorpusFor(jurisdiction)?.id ?? DEFAULT_CORPUS_ID;
}

export const DEFAULT_SANDBOX: SandboxView = {
  view: 'model',
  theta: 45,
  tilt: DEFAULT_TILT,
  displayIndex: 0,
  additionsOn: [],
  hullHint: 30,
  range: 0.5,
  sky: 0,
  sea: 10,
  reflection: 0,
  waves: Math.round(DEFAULT_CHOP * 100),
  bloom: 0,
  hullLight: 0,
  moon: 100,
  horizon: 0,
  lightsOnly: false,
  mesh: '',
  bearingAside: true,
  drawer: false,
  compare: '',
};

export const DEFAULT_QUIZ: QuizView = {
  seed: 1,
  n: 1,
  direction: 'forward',
  mode: 'practice',
  rule: '',
  difficulty: 'easy',
};

export const DEFAULT_RULES: RulesView = { path: null };

export const DEFAULT_ENCOUNTERS: EncountersView = { situation: DEFAULT_SITUATION, direct: [] };

export const DEFAULT_STATE: AppState = {
  mode: 'sandbox',
  jurisdiction: BASE_JURISDICTION,
  facts: DEFAULT_FACTS,
  group: [],
  sandbox: DEFAULT_SANDBOX,
  quiz: DEFAULT_QUIZ,
  rules: DEFAULT_RULES,
  encounters: DEFAULT_ENCOUNTERS,
  signpost: null,
  locale: 'en',
  corpus: DEFAULT_CORPUS_ID,
};

/** A state with the defaults in place of anything left out, slices merged one deep. */
export function stateWith(p: StatePatch = {}): AppState {
  return {
    ...DEFAULT_STATE,
    ...p,
    sandbox: { ...DEFAULT_SANDBOX, ...p.sandbox },
    quiz: { ...DEFAULT_QUIZ, ...p.quiz },
    rules: { ...DEFAULT_RULES, ...p.rules },
    encounters: { ...DEFAULT_ENCOUNTERS, ...p.encounters },
  };
}

/** The percent settings of the 3D view's night and water, by URL key, in the
 * order the Sandbox draws their sliders. */
export const NIGHT_PARAMS = [
  ['rf', 'reflection'],
  ['wv', 'waves'],
  ['hz', 'horizon'],
  ['bm', 'bloom'],
  ['hl', 'hullLight'],
  ['mn', 'moon'],
] as const;
export type NightKey = (typeof NIGHT_PARAMS)[number][1];

const percent = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : null;
};

/** The 3D view's range control: moonlight's reach to where she is gone. */
export const RANGE_MIN_NM = 0.5;
export const RANGE_MAX_NM = 3;
export const RANGE_STEP_NM = 0.1;

/** A range param in nm, clamped to the control and rounded to its step;
 *  junk is null so the default stands. */
const rangeNm = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(RANGE_MAX_NM, Math.max(RANGE_MIN_NM, n));
  return Math.round(clamped * 10) / 10; // RANGE_STEP_NM
};

// short param <-> fact key. The 4th element, for 'enum' params, is the
// accepted suffix set — colregs-engine's validateFacts() throws on anything
// else, and a hand-edited or stale URL is untrusted input.
const FACT_PARAMS: [string, string, 'enum' | 'num' | 'bool', string[]?][] = [
  ['p', 'fact:propulsion', 'enum', ['power', 'sail', 'oars']],
  [
    'a',
    'fact:activity',
    'enum',
    [
      'none',
      'fishing',
      'trawling',
      'towing',
      'pushing',
      'being_towed',
      'nuc',
      'ram',
      'ram_underwater',
      'cbd',
      'mine',
      'pilot',
      'diving',
    ],
  ],
  ['pos', 'fact:position', 'enum', ['underway', 'anchored', 'aground', 'moored']],
  ['mw', 'fact:making_way', 'bool'],
  ['len', 'fact:length_m', 'num'],
  ['tow', 'fact:tow_length_m', 'num'],
  ['spd', 'fact:max_speed_kn', 'num'],
  ['gear', 'fact:gear_extent_m', 'num'],
  ['cu', 'fact:composite_unit', 'bool'],
  ['rig', 'fact:tow_rigidity', 'enum', ['line', 'alongside', 'pushed_ahead']],
  ['nd', 'fact:non_displacement', 'bool'],
  ['wig', 'fact:wig', 'bool'],
  ['wns', 'fact:wig_near_surface', 'bool'],
  ['sea', 'fact:seaplane', 'bool'],
  ['nc', 'fact:near_channel', 'bool'],
  ['ob', 'fact:obstruction_exists', 'bool'],
  ['obs', 'fact:obstruction_side', 'enum', ['port', 'starboard']],
  ['msl', 'fact:motorsailing', 'bool'],
  ['fdi', 'fact:full_display_impracticable', 'bool'],
  ['psub', 'fact:partly_submerged', 'bool'],
  // Rule 20(d)'s gate: absent is night, Rule 20(b)'s default
  ['t', 'fact:time', 'enum', ['day', 'night']],
  // read by Rules 19(a) and 35, set in Encounters
  ['vis', 'fact:visibility', 'enum', ['good', 'restricted']],
  // read by Part B's encounter entries (9(b), 10(j), 27(c)), set in Encounters
  ['cc', 'fact:confined_to_channel', 'bool'],
  ['ftl', 'fact:following_traffic_lane', 'bool'],
  ['trd', 'fact:tow_restricts_deviation', 'bool'],
];

// enum values travel as their suffix ("propulsion:sail" -> "sail")
function enumToParam(v: string): string {
  return v.slice(v.indexOf(':') + 1);
}
function paramToEnum(key: string, v: string): string {
  const prefix = key.slice(key.indexOf(':') + 1); // "propulsion"
  return `${prefix}:${v}`;
}

/** A fact record as [short param, value] pairs, in FACT_PARAMS order. */
function factPairs(facts: FactRecord): [string, string][] {
  const out: [string, string][] = [];
  for (const [short, key, kind] of FACT_PARAMS) {
    const v = (facts as FactBag)[key];
    if (v === undefined) continue;
    if (kind === 'enum') out.push([short, enumToParam(String(v))]);
    else if (kind === 'bool') out.push([short, v ? '1' : '0']);
    else out.push([short, String(v)]);
  }
  return out;
}

/** The facts a param lookup spells out; an unknown or junk value is left out. */
function factsFrom(get: (short: string) => string | null): FactBag {
  const facts: FactBag = {};
  for (const [short, key, kind, enumValues] of FACT_PARAMS) {
    const v = get(short);
    if (v === null) continue;
    if (kind === 'enum') {
      if (enumValues?.includes(v)) facts[key] = paramToEnum(key, v);
    } else if (kind === 'bool') facts[key] = v === '1';
    else {
      const n = Number(v);
      if (Number.isFinite(n)) facts[key] = n;
    }
  }
  return withoutUnseenFacts(facts);
}

// Each of these facts is shown by a control under one setting only (the
// seaplane and motorsailing under power, 3(e) and 3(c); motorsailing
// underway; partly submerged when being towed; 27(e)'s relief when diving),
// and the controls drop the fact when that setting leaves. A link must not
// carry it elsewhere either, or it would be evaluated unseen. A gate the
// record does not state yet is left to the merged record to check.
const GATED: [fact: string, gate: string, want: string][] = [
  ['fact:seaplane', 'fact:propulsion', 'propulsion:power'],
  ['fact:motorsailing', 'fact:propulsion', 'propulsion:power'],
  ['fact:motorsailing', 'fact:position', 'position:underway'],
  ['fact:partly_submerged', 'fact:activity', 'activity:being_towed'],
  ['fact:full_display_impracticable', 'fact:activity', 'activity:diving'],
];
function withoutUnseenFacts(facts: FactBag): FactBag {
  const drop = GATED.filter(
    ([k, gate, want]) =>
      facts[k] !== undefined && facts[gate] !== undefined && facts[gate] !== want,
  ).map(([k]) => k);
  if (drop.length === 0) return facts;
  const rest = { ...facts };
  for (const k of drop) delete rest[k];
  return rest;
}

// A group member travels as one `b` param, her record in the same short
// params as the lead's: `b=a.being_towed-len.60-rig.line`. '-' and '.' are
// left as they are by the query encoder, and no fact value spells either
// one but a decimal point, so a pair splits at its first '.'.
export function encodeMember(facts: FactRecord): string {
  return factPairs(facts)
    .map(([k, v]) => `${k}.${v}`)
    .join('-');
}
export function decodeMember(s: string): FactRecord | null {
  const pairs = new Map<string, string>();
  for (const part of s.split('-')) {
    const dot = part.indexOf('.');
    if (dot > 0) pairs.set(part.slice(0, dot), part.slice(dot + 1));
  }
  const facts = factsFrom((short) => pairs.get(short) ?? null);
  return Object.keys(facts).length > 0 ? (facts as FactRecord) : null;
}

/** Whether the record states day (Rule 20(d)); absent is night. */
export function isDay(facts: FactRecord): boolean {
  return (facts as FactBag)['fact:time'] === 'time:day';
}

// The time of day is the hour she is seen at, not who she is: a preset is
// the same vessel by day, so its alias stands and `t` travels beside it.
const TIME_KEY = 'fact:time';

/** The preset whose fact record this is exactly, the time aside, unless it
 * is the default. */
function presetAlias(facts: FactRecord): string | null {
  const want = JSON.stringify(sortedFacts(facts));
  if (want === JSON.stringify(sortedFacts(DEFAULT_FACTS))) return null;
  return PRESETS.find((p) => JSON.stringify(sortedFacts(p.facts)) === want)?.id ?? null;
}
function sortedFacts(f: FactRecord): [string, unknown][] {
  return Object.entries(f)
    .filter(([k]) => k !== TIME_KEY)
    .sort(([a], [b]) => a.localeCompare(b));
}

// The Encounters situation travels one URL param per schema key, the key's
// colons as dots under its subject: `self:kin:heading_deg` is
// `self.kin.heading_deg`, and a vessel's fact `fact:length_m` is
// `self.fact.length_m`, and the other traffic's `others:ahead:count` is
// `others.ahead.count`. Values as the fact params spell them: an enum by its
// suffix, a boolean 1 or 0, a position `lat,lon`; a null the schema allows,
// `null`.
const FACT_SUBJECTS = ['self', 'other'] as const;
const situationParam = (subject: Subject, key: string) =>
  `${subject}.${key.replace(/:/g, '.')}`;
const keyParam = (k: SituationKey) => keyId(k).replace(/:/g, '.');

function situationValueParam(k: SituationKey, v: unknown): string | null {
  switch (k.type.kind) {
    case 'number':
      if (v === null && k.type.nullable) return 'null';
      return typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
    case 'boolean':
      return typeof v === 'boolean' ? (v ? '1' : '0') : null;
    case 'enum':
      return typeof v === 'string' ? enumToParam(v) : null;
    case 'position': {
      const p = v as { latitude?: unknown; longitude?: unknown } | null;
      return p && typeof p.latitude === 'number' && typeof p.longitude === 'number'
        ? `${p.latitude},${p.longitude}`
        : null;
    }
  }
}

/** A param's value for one key, or undefined for junk: a hand-edited or
 * stale URL is untrusted input, and the engine validates what it is given. */
function situationParamValue(k: SituationKey, v: string): unknown {
  switch (k.type.kind) {
    case 'number': {
      if (v === 'null' && k.type.nullable) return null;
      if (v.trim() === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    }
    case 'boolean':
      return v === '1' ? true : v === '0' ? false : undefined;
    case 'enum': {
      const full = paramToEnum(k.key, v);
      return k.type.values.includes(full) ? full : undefined;
    }
    case 'position': {
      const [lat, lon] = v.split(',').map(Number);
      return v.split(',').length === 2 &&
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        Math.abs(lat!) <= 90 &&
        Math.abs(lon!) <= 180
        ? { latitude: lat, longitude: lon }
        : undefined;
    }
  }
}

/** A situation as [param, value] pairs: each vessel's facts, then every
 * schema key it holds, in schema order. */
export function situationPairs(s: Situation): [string, string][] {
  const out: [string, string][] = [];
  for (const subject of FACT_SUBJECTS) {
    const fact = s[subject]?.fact;
    if (!fact) continue;
    for (const [short, v] of factPairs(fact)) {
      const key = FACT_PARAMS.find(([sh]) => sh === short)![1];
      out.push([situationParam(subject, key), v]);
    }
  }
  for (const k of SITUATION_KEYS) {
    const v = situationValueParam(k, situationValue(s, k));
    if (v !== null) out.push([keyParam(k), v]);
  }
  return out;
}

/** The situation a param lookup spells out, each key it names over `base`. */
export function situationFrom(
  base: Situation,
  get: (param: string) => string | null,
): Situation {
  let s: Situation = base;
  for (const subject of FACT_SUBJECTS) {
    const prefix = `${subject}.fact.`;
    const facts = factsFrom((short) => {
      const key = FACT_PARAMS.find(([sh]) => sh === short)![1];
      return get(`${prefix}${key.slice(key.indexOf(':') + 1)}`);
    });
    if (Object.keys(facts).length === 0) continue;
    const vessel = s[subject] ?? { fact: {} as FactRecord };
    s = {
      ...s,
      [subject]: {
        ...vessel,
        fact: withoutUnseenFacts({ ...vessel.fact, ...facts }) as FactRecord,
      },
    };
  }
  for (const k of SITUATION_KEYS) {
    const raw = get(keyParam(k));
    if (raw === null) continue;
    const v = situationParamValue(k, raw);
    if (v !== undefined) s = withSituationValue(s, k, v);
  }
  return s;
}

/** The derivable key ids a `dk` param names, `pair.geo.cpa_m` for
 * `pair:geo:cpa_m`, comma-separated; anything else dropped. */
function directFrom(v: string | null): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((p) => p.replace(/\./g, ':'))
    .filter(isDerivable);
}
const directParam = (direct: string[]) => direct.map((id) => id.replace(/:/g, '.')).join(',');
/** Whether a query names any situation key: then it spells out the whole
 * record, and a key it leaves out is unset, not the default's. */
const namesSituation = (params: URLSearchParams) =>
  [...params.keys()].some((k) => /^(self|other|pair|others)\./.test(k));

/** An encounter with nothing said: own ship with an empty fact record. */
const EMPTY_SITUATION = { self: { fact: {} as FactRecord } } as Situation;

const situationQuery = (s: Situation) => new URLSearchParams(situationPairs(s)).toString();

/** The encounter preset whose situation this is exactly. */
function encounterAlias(s: Situation): string | null {
  const want = situationQuery(s);
  return ENCOUNTER_PRESETS.find((p) => situationQuery(p.situation) === want)?.id ?? null;
}

// The codec writes the situation and preferences always, and the view state
// of the mode in view only: a link shows one mode. Another mode's slice lives
// in the store for the visit (back/forward keep it, see store.ts) and is not
// in the URL.
export function serialize(state: AppState): string {
  const params = new URLSearchParams();
  for (const [short, v] of factPairs(state.facts)) params.set(short, v);
  for (const m of state.group) params.append('b', encodeMember(m));
  if (state.jurisdiction !== DEFAULT_STATE.jurisdiction)
    params.set('j', state.jurisdiction);
  if (state.signpost) params.set('sp', state.signpost);
  if (state.locale !== 'en') params.set('loc', state.locale);
  const cp = corpusIn(state.jurisdiction, state.corpus).id;
  if (cp !== defaultCorpusFor(state.jurisdiction)) params.set('cp', cp);
  let path = `/${state.mode}`;
  if (state.mode === 'sandbox') {
    const sb = state.sandbox;
    const d = DEFAULT_SANDBOX;
    if (sb.view !== d.view) params.set('view', sb.view);
    if (sb.theta !== d.theta) params.set('th', String(Math.round(sb.theta)));
    if (sb.tilt !== d.tilt) params.set('tl', String(Math.round(sb.tilt)));
    if (sb.displayIndex !== 0) params.set('d', String(sb.displayIndex));
    if (sb.additionsOn.length > 0) params.set('add', sb.additionsOn.join(','));
    if (sb.hullHint !== d.hullHint) params.set('hh', String(Math.round(sb.hullHint)));
    if (sb.range !== d.range) params.set('rg', String(sb.range));
    if (sb.sky !== d.sky) params.set('bg', String(Math.round(sb.sky)));
    if (sb.sea !== d.sea) params.set('wa', String(Math.round(sb.sea)));
    for (const [short, key] of NIGHT_PARAMS)
      if (sb[key] !== d[key]) params.set(short, String(Math.round(sb[key])));
    if (sb.lightsOnly) params.set('lo', '1');
    if (sb.mesh) params.set('ms', sb.mesh);
    if (!sb.bearingAside) params.set('ba', '0');
    if (sb.drawer) params.set('dd', '1');
    if (sb.compare) params.set('cmp', sb.compare);
    // a preset's name stands in for its fact record
    const alias = presetAlias(state.facts);
    if (alias) {
      for (const [short, key] of FACT_PARAMS)
        if (key !== TIME_KEY) params.delete(short);
      path = `/sandbox/${alias}`;
    }
  } else if (state.mode === 'encounters') {
    // a preset's name stands in for its situation record
    const alias = encounterAlias(state.encounters.situation);
    if (alias) path = `/encounters/${alias}`;
    else
      for (const [k, v] of situationPairs(state.encounters.situation))
        params.set(k, v);
    if (state.encounters.direct.length > 0)
      params.set('dk', directParam(state.encounters.direct));
  } else if (state.mode === 'rules') {
    if (state.rules.path) path = `/rules/${encodeURIComponent(state.rules.path)}`;
  } else if (state.mode === 'quiz') {
    const q = state.quiz;
    if (q.direction !== 'forward') params.set('dir', q.direction);
    if (q.mode !== 'practice') params.set('qm', q.mode);
    if (q.rule) params.set('qr', q.rule);
    if (q.difficulty !== 'easy') params.set('qd', q.difficulty);
    if (q.seed !== 1 || q.n !== 1) path = `/quiz/${q.seed}/${q.n}`;
  }
  const q = params.toString();
  return `#${path}${q ? `?${q}` : ''}`;
}

/** The slices a hash carries: those of the mode it names. */
export function slicesIn(mode: Mode): SliceKey[] {
  return (SLICES as string[]).includes(mode) ? [mode as SliceKey] : [];
}

// Every slice's params are read whatever the mode, so a hand-edited link
// loses nothing it spelled out; serialize writes the mode's own.
export function deserialize(hash: string): AppState {
  const state = stateWith();
  const sb = state.sandbox;
  const quiz = state.quiz;
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!h) return state;
  const qIndex = h.indexOf('?');
  const path = qIndex === -1 ? h : h.slice(0, qIndex);
  const query = qIndex === -1 ? '' : h.slice(qIndex + 1);
  const segments = path.split('/').filter(Boolean);
  const modes: Mode[] = [
    'sandbox',
    'identify',
    'quiz',
    'flashcards',
    'aspect',
    'rules',
    'sound',
    'vessels',
    'encounters',
  ];
  if (segments[0] && (modes as string[]).includes(segments[0])) {
    state.mode = segments[0] as Mode;
  }
  if (state.mode === 'rules' && segments[1]) {
    state.rules.path = decodeURIComponent(segments[1]);
  }
  if (state.mode === 'quiz') {
    const seed = Number(segments[1]);
    const n = Number(segments[2]);
    if (Number.isInteger(seed) && seed >= 0) quiz.seed = seed;
    if (Number.isInteger(n) && n >= 1) quiz.n = n;
  }
  const params = new URLSearchParams(query);
  const dir = QUIZ_DIRECTIONS.find((d) => d === params.get('dir'));
  if (dir) quiz.direction = dir;
  const preset =
    state.mode === 'sandbox' && segments[1]
      ? PRESETS.find((p) => p.id === segments[1])
      : undefined;
  const facts = factsFrom((short) => params.get(short));
  // query fields refine the aliased preset, or the default record without one
  const base = preset ? preset.facts : DEFAULT_FACTS;
  if (preset || Object.keys(facts).length > 0)
    state.facts = withoutUnseenFacts({ ...base, ...facts }) as FactRecord;
  state.group = params
    .getAll('b')
    .map(decodeMember)
    .filter((m): m is FactRecord => m !== null);
  // situation params refine the aliased encounter preset; without one they
  // spell out the whole record, and a bare link opens the default. The
  // derived keys are then brought into agreement with what they are derived
  // from, so a link that turns a heading without them must not hand the
  // engine a record no two vessels can occupy.
  const encounterPreset =
    state.mode === 'encounters' && segments[1]
      ? ENCOUNTER_PRESETS.find((p) => p.id === segments[1])
      : undefined;
  const situationBase =
    encounterPreset?.situation ??
    (namesSituation(params) ? EMPTY_SITUATION : DEFAULT_SITUATION);
  state.encounters.direct = directFrom(params.get('dk'));
  state.encounters.situation = withDerived(
    situationFrom(situationBase, (k) => params.get(k)),
    state.encounters.direct,
  );
  const view = params.get('view');
  if (view === 'model' || view === 'plan') sb.view = view;
  // the bearing and profile views live in the 3D model now
  else if (view === 'bearing' || view === 'profile') sb.view = 'model';
  const th = Number(params.get('th'));
  if (params.has('th') && Number.isFinite(th)) sb.theta = ((th % 360) + 360) % 360;
  const tl = Number(params.get('tl'));
  if (params.has('tl') && Number.isFinite(tl)) sb.tilt = Math.min(MAX_TILT, Math.max(0, tl));
  const d = Number(params.get('d'));
  if (params.has('d') && Number.isInteger(d) && d >= 0) sb.displayIndex = d;
  const add = params.get('add');
  if (add) sb.additionsOn = add.split(',').filter(Boolean);
  // an unknown jurisdiction in a hand-edited or stale URL falls back to the
  // base rather than handing the engine a rule set that doesn't exist
  const j = params.get('j');
  if (j && isJurisdiction(j)) state.jurisdiction = j;
  state.signpost = params.get('sp');
  const loc = params.get('loc');
  if (loc) state.locale = loc;
  // a corpus id the package does not ship, or one from another jurisdiction,
  // is a stale or hand-edited URL: read the jurisdiction's reference instead
  state.corpus = defaultCorpusFor(state.jurisdiction);
  const cp = params.get('cp');
  const chosen = cp ? corpusById(cp) : undefined;
  if (chosen && jurisdictionOf(chosen) === state.jurisdiction) state.corpus = chosen.id;
  sb.hullHint = percent(params.get('hh')) ?? sb.hullHint;
  sb.range = rangeNm(params.get('rg')) ?? sb.range;
  sb.sky = percent(params.get('bg')) ?? sb.sky;
  sb.sea = percent(params.get('wa')) ?? sb.sea;
  for (const [short, key] of NIGHT_PARAMS)
    sb[key] = percent(params.get(short)) ?? sb[key];
  if (params.get('lo') === '1') sb.lightsOnly = true;
  sb.mesh = params.get('ms') ?? '';
  if (params.get('ba') === '0') sb.bearingAside = false;
  if (params.get('dd') === '1') sb.drawer = true;
  // one the data does not carry is dropped, as `j` is, and so is the one in
  // view: there is nothing to compare it with
  const cmp = params.get('cmp');
  if (cmp && cmp !== state.jurisdiction && isJurisdiction(cmp)) sb.compare = cmp;
  const qm = params.get('qm');
  if (qm === 'drill' || qm === 'exam') quiz.mode = qm;
  const qr = params.get('qr');
  if (qr && /^\d{1,2}$/.test(qr)) quiz.rule = qr;
  const qd = params.get('qd');
  if (qd === 'medium' || qd === 'hard' || qd === 'extreme') quiz.difficulty = qd;
  return state;
}
