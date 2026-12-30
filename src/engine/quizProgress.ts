// Quiz v2's learner model: per-scenario right/wrong counts kept in the
// browser (no account), a file export/import for moving them between
// devices, and a weighted choice of the next question. The generator in
// quiz.ts stays pure; weighting works by choosing which seed to ask next,
// so a question stays reproducible from its seed in the URL.

import { evaluateSignalsIn } from './evaluate';
import {
  DIFFICULTY_LEVELS,
  QUIZ_DIFFICULTIES,
  citeOf,
  makeForward,
  makeReverse,
  scenarioPoolAt,
} from './quiz';
import { judged } from './unlawful';
import type { QuizDifficulty, QuizQuestion } from './quiz';

export interface Tally {
  right: number;
  wrong: number;
}
/** keyed by the fixture scenario's name */
export type Progress = Record<string, Tally>;

// v2 keeps the quiz tallies and the aspect trainer's runs side by side;
// v1 held the tallies alone and is read once, then left behind.
const STORE_KEY = 'searoom.progress.v2';
const LEGACY_KEY = 'searoom.quiz.progress.v1';
export const EXPORT_VERSION = 2;
/** The newest runs kept: enough for a trend, small enough for localStorage. */
export const MAX_ASPECT_RUNS = 200;

/** One finished aspect-trainer drill. */
export interface AspectRun {
  /** finish time, ms since the epoch: also the run's identity on a merge */
  at: number;
  scenes: number;
  /** mean angular error over the drill, degrees */
  meanError: number;
  /** scenes answered within the trainer's tolerance */
  within: number;
}

/** One finished drill of its second step: what her bearing did. */
export interface BearingRun {
  at: number;
  step: 'bearing';
  pairs: number;
  /** pairs answered right */
  right: number;
}

export type DrillRun = AspectRun | BearingRun;

interface Store {
  entries: Progress;
  aspect: DrillRun[];
}

function readStore(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const json: unknown = JSON.parse(raw);
      return { entries: parseProgress(json) ?? {}, aspect: parseAspectRuns(json) };
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    // v1 stored the bare tally map, not an export-shaped object
    return {
      entries: legacy ? parseProgress({ entries: JSON.parse(legacy) }) ?? {} : {},
      aspect: [],
    };
  } catch {
    return { entries: {}, aspect: [] };
  }
}

/** False for a saved store readStore takes as empty. */
function isReadable(raw: string): boolean {
  try {
    return parseProgress(JSON.parse(raw)) !== null;
  } catch {
    return false;
  }
}

function writeStore(s: Store): void {
  try {
    // an unreadable store is copied aside first; if the copy fails, nothing is written over it
    const old = localStorage.getItem(STORE_KEY);
    if (old && !isReadable(old)) localStorage.setItem(`${STORE_KEY}.unreadable.${Date.now()}`, old);
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ version: EXPORT_VERSION, entries: s.entries, aspect: s.aspect }),
    );
  } catch {
    /* private window or blocked storage: progress lasts this visit only */
  }
}

export function loadProgress(): Progress {
  return readStore().entries;
}

export function saveProgress(p: Progress): void {
  writeStore({ ...readStore(), entries: p });
}

export function loadAspectRuns(): DrillRun[] {
  return readStore().aspect;
}

export function saveAspectRuns(runs: DrillRun[]): void {
  writeStore({ ...readStore(), aspect: runs.slice(-MAX_ASPECT_RUNS) });
}

export function recordAspectRun(run: DrillRun): DrillRun[] {
  const runs = mergeAspectRuns(loadAspectRuns(), [run]);
  saveAspectRuns(runs);
  return runs.slice(-MAX_ASPECT_RUNS);
}

export function record(p: Progress, scenario: string, correct: boolean): Progress {
  const t = p[scenario] ?? { right: 0, wrong: 0 };
  return {
    ...p,
    [scenario]: {
      right: t.right + (correct ? 1 : 0),
      wrong: t.wrong + (correct ? 0 : 1),
    },
  };
}

const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9 ? v : null;

/** Untrusted input (a hand-edited or stale file): anything malformed is dropped. */
export function parseProgress(json: unknown): Progress | null {
  if (typeof json !== 'object' || json === null) return null;
  const entries = (json as { entries?: unknown }).entries;
  if (typeof entries !== 'object' || entries === null) return null;
  const out: Progress = {};
  for (const [name, t] of Object.entries(entries)) {
    if (name === '__proto__') continue; // would set out's prototype, not a key
    const right = count((t as Tally)?.right);
    const wrong = count((t as Tally)?.wrong);
    if (right !== null && wrong !== null) out[name] = { right, wrong };
  }
  return out;
}

const degrees = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 180 ? v : null;

/** Untrusted input, as parseProgress: a malformed run is dropped. */
export function parseAspectRuns(json: unknown): DrillRun[] {
  if (typeof json !== 'object' || json === null) return [];
  const runs = (json as { aspect?: unknown }).aspect;
  if (!Array.isArray(runs)) return [];
  const out: DrillRun[] = [];
  for (const r of runs as (Partial<AspectRun> & Partial<BearingRun>)[]) {
    const at =
      typeof r?.at === 'number' && Number.isInteger(r.at) && r.at > 0 && r.at < 1e14
        ? r.at
        : null;
    if (r?.step === 'bearing') {
      const pairs = count(r.pairs);
      const right = count(r.right);
      if (at !== null && pairs && right !== null && right <= pairs)
        out.push({ at, step: 'bearing', pairs, right });
      continue;
    }
    const scenes = count(r?.scenes);
    const within = count(r?.within);
    const meanError = degrees(r?.meanError);
    if (at === null || scenes === null || within === null || meanError === null) continue;
    if (scenes === 0 || within > scenes) continue;
    out.push({ at, scenes, meanError, within });
  }
  return out;
}

/** Oldest first; a run already held (same finish time) is not added twice. */
export function mergeAspectRuns(a: DrillRun[], b: DrillRun[]): DrillRun[] {
  const byAt = new Map<number, DrillRun>();
  for (const r of [...a, ...b]) byAt.set(r.at, r);
  return [...byAt.values()].sort((x, y) => x.at - y.at);
}

export function exportProgress(p: Progress, aspect: DrillRun[] = []): string {
  return JSON.stringify(
    { app: 'searoom', version: EXPORT_VERSION, entries: p, aspect },
    null,
    2,
  );
}

/**
 * Importing the same file twice must not double the counts, so a merge keeps
 * the larger of each count rather than summing.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const out: Progress = { ...a };
  for (const [name, t] of Object.entries(b)) {
    if (name === '__proto__') continue;
    const o = out[name];
    out[name] = o
      ? { right: Math.max(o.right, t.right), wrong: Math.max(o.wrong, t.wrong) }
      : t;
  }
  return out;
}

/**
 * How much a scenario wants asking again: each miss adds, each success
 * takes a little back, never below the floor (a mastered scenario still
 * comes up). Unseen scenarios sit between: new material is worth a look.
 */
export function weight(p: Progress, scenario: string): number {
  const t = p[scenario];
  if (!t) return 1.5;
  return Math.max(0.25, 1 + 2 * t.wrong - 0.5 * t.right);
}

/** Which way round a question asks; 'mixed' takes it from the seed, so a
 *  mixed run still reopens from its URL. */
export type QuizWay = boolean | 'mixed';

// A 32-bit integer hash's top bit, not the seed's parity: consecutive seeds must
// not alternate. Its constants differ from nextDrillSeed's draw so the two stay
// uncorrelated; Math.imul keeps it exact for any URL seed.
const mixBit = (seed: number): boolean => {
  let h = Math.imul(seed, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h >>> 31 === 1;
};
export const isReverseAt = (seed: number, way: QuizWay): boolean =>
  way === 'mixed' ? mixBit(seed) : way;

/**
 * The question before any judging: `judged` only swaps the display, never the
 * cite or fixture, so drill scans that read those use this and skip the
 * unlawful-variant build.
 */
function baseQuestionFor(
  seed: number,
  way: QuizWay,
  jurisdiction: string,
  difficulty: QuizDifficulty,
): QuizQuestion {
  return isReverseAt(seed, way)
    ? makeReverse(seed, jurisdiction, difficulty)
    : makeForward(seed, jurisdiction, difficulty);
}

export function questionFor(
  seed: number,
  reverse: QuizWay,
  jurisdiction: string,
  difficulty: QuizDifficulty = 'extreme',
): QuizQuestion {
  const q = baseQuestionFor(seed, reverse, jurisdiction, difficulty);
  if (q.kind !== 'reverse') return q;
  // a reverse question is judged first, lawful or not; some show an unlawful display
  return judged(q, seed, jurisdiction, DIFFICULTY_LEVELS[q.difficulty].thetas);
}

/** "27(a)(i), 27(b)" -> ["27"] */
export function rulesOfCite(cite: string): string[] {
  const rules = cite
    .split(',')
    .map((c) => c.trim().match(/^\d+/)?.[0])
    .filter((r): r is string => !!r);
  return [...new Set(rules)];
}

const poolRules = new Map<string, string[]>();
/** Rule numbers a jurisdiction's scenarios exercise at one difficulty, for the per-rule set. */
export function rulesInPool(
  jurisdiction: string,
  difficulty: QuizDifficulty = 'extreme',
): string[] {
  const key = `${jurisdiction}|${difficulty}`;
  const hit = poolRules.get(key);
  if (hit) return hit;
  const found = new Set<string>();
  for (const c of scenarioPoolAt(jurisdiction, difficulty)) {
    for (const d of evaluateSignalsIn(jurisdiction, c.facts).displays)
      for (const r of rulesOfCite(citeOf(jurisdiction, d))) found.add(r);
  }
  const list = [...found].sort((a, b) => Number(a) - Number(b));
  poolRules.set(key, list);
  return list;
}

/**
 * The level a drill asks at: the chosen one, or the first harder one whose
 * scenarios exercise the drilled rule, so a rule filter never runs dry.
 */
export function drillDifficulty(
  jurisdiction: string,
  rule: string,
  difficulty: QuizDifficulty,
): QuizDifficulty {
  if (!rule) return difficulty;
  const levels = QUIZ_DIFFICULTIES.slice(QUIZ_DIFFICULTIES.indexOf(difficulty));
  return levels.find((d) => rulesInPool(jurisdiction, d).includes(rule)) ?? difficulty;
}

const CANDIDATES = 16;
const MAX_SCAN = 200;

/**
 * The next question's seed after `after`: scan upward from it, keep the
 * first few that fit the rule filter, and pick among them with the
 * scenario weights. The pick is made from the seed alone plus local
 * progress, so what lands in the URL is reproducible by anyone.
 */
export function nextDrillSeed(
  after: number,
  reverse: QuizWay,
  jurisdiction: string,
  progress: Progress,
  rule: string,
  difficulty: QuizDifficulty = 'extreme',
): number {
  const cands: { seed: number; w: number }[] = [];
  for (let s = after + 1; s <= after + MAX_SCAN && cands.length < CANDIDATES; s++) {
    let q: QuizQuestion;
    try {
      q = baseQuestionFor(s, reverse, jurisdiction, difficulty);
    } catch {
      continue;
    }
    if (rule && !rulesOfCite(q.cite).includes(rule)) continue;
    cands.push({ seed: s, w: weight(progress, q.fixtureName) });
  }
  if (cands.length === 0) return after + 1;
  const total = cands.reduce((n, c) => n + c.w, 0);
  // deterministic in (after, progress): the draw is seeded by `after`
  let r = (((after * 2654435761) >>> 0) / 4294967296) * total;
  for (const c of cands) {
    r -= c.w;
    if (r < 0) return c.seed;
  }
  return cands[cands.length - 1].seed;
}

/**
 * The seed a drill keeps when its level changes: the current one if its
 * question at the new level still asks about the drilled rule, else the next
 * drill seed from it. A seed picked for one level can ask about another rule
 * at the next.
 */
export function drillSeedAt(
  seed: number,
  reverse: QuizWay,
  jurisdiction: string,
  progress: Progress,
  rule: string,
  difficulty: QuizDifficulty,
): number {
  if (!rule) return seed;
  try {
    if (rulesOfCite(baseQuestionFor(seed, reverse, jurisdiction, difficulty).cite).includes(rule))
      return seed;
  } catch {
    // no question at this seed: pick another
  }
  return nextDrillSeed(seed, reverse, jurisdiction, progress, rule, difficulty);
}
