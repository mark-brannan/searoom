import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ASPECT_RUNS,
  exportProgress,
  loadAspectRuns,
  loadProgress,
  mergeAspectRuns,
  parseAspectRuns,
  parseProgress,
  recordAspectRun,
  saveProgress,
} from './quizProgress';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

const run = (at: number, meanError = 30) => ({ at, scenes: 10, meanError, within: 4 });

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
});

describe('the local progress store, v2', () => {
  it('keeps quiz tallies across a reload', () => {
    saveProgress({ trawler: { right: 1, wrong: 2 } });
    expect(loadProgress()).toEqual({ trawler: { right: 1, wrong: 2 } });
  });

  it('reads tallies a v1 store left behind', () => {
    localStorage.setItem('searoom.quiz.progress.v1', '{"sloop":{"right":3,"wrong":0}}');
    expect(loadProgress()).toEqual({ sloop: { right: 3, wrong: 0 } });
  });

  it('appends an aspect drill beside the quiz tallies, losing neither', () => {
    saveProgress({ trawler: { right: 1, wrong: 0 } });
    recordAspectRun(run(1_800_000_000_000));
    saveProgress({ trawler: { right: 2, wrong: 0 } });
    expect(loadAspectRuns()).toEqual([run(1_800_000_000_000)]);
    expect(loadProgress()).toEqual({ trawler: { right: 2, wrong: 0 } });
  });

  it.each(['{"entries":', '{"version":2}', 'null'])(
    'keeps a copy of an unreadable store (%s) through a save',
    (raw) => {
      localStorage.setItem('searoom.progress.v2', raw);
      saveProgress({ trawler: { right: 1, wrong: 0 } });
      const kept = [...Array(localStorage.length).keys()]
        .map((i) => localStorage.key(i)!)
        .filter((k) => k.startsWith('searoom.progress.v2.unreadable.'));
      expect(kept.map((k) => localStorage.getItem(k))).toEqual([raw]);
      expect(loadProgress()).toEqual({ trawler: { right: 1, wrong: 0 } });
    },
  );

  it('leaves an unreadable store in place when the copy cannot be saved', () => {
    localStorage.setItem('searoom.progress.v2', '{"entries":');
    const set = localStorage.setItem;
    localStorage.setItem = (k, v) => {
      if (k.includes('.unreadable.')) throw new Error('quota');
      set(k, v);
    };
    saveProgress({ trawler: { right: 1, wrong: 0 } });
    expect(localStorage.getItem('searoom.progress.v2')).toBe('{"entries":');
  });

  it('keeps only the newest runs', () => {
    for (let i = 1; i <= MAX_ASPECT_RUNS + 5; i++) recordAspectRun(run(i));
    const runs = loadAspectRuns();
    expect(runs).toHaveLength(MAX_ASPECT_RUNS);
    expect(runs[0].at).toBe(6);
  });

  it('carries the runs through an export, and importing twice adds none', () => {
    const json = JSON.parse(exportProgress({}, [run(5), run(9)]));
    expect(json.version).toBe(2);
    const once = mergeAspectRuns([], parseAspectRuns(json));
    expect(mergeAspectRuns(once, parseAspectRuns(json))).toEqual([run(5), run(9)]);
    expect(parseProgress(json)).toEqual({});
  });

  it('keeps a bearing drill beside a heading one, through a reload and an export', () => {
    const bearing = { at: 7, step: 'bearing' as const, pairs: 5, right: 3 };
    recordAspectRun(run(5));
    recordAspectRun(bearing);
    expect(loadAspectRuns()).toEqual([run(5), bearing]);
    expect(parseAspectRuns(JSON.parse(exportProgress({}, loadAspectRuns())))).toEqual([
      run(5),
      bearing,
    ]);
  });

  it.each([
    { at: 7, step: 'bearing', pairs: 5, right: 6 },
    { at: 7, step: 'bearing', pairs: 0, right: 0 },
    { at: 7, step: 'bearing', right: 1 },
    { step: 'bearing', pairs: 5, right: 1 },
  ])('drops a malformed bearing drill: %o', (bad) => {
    expect(parseAspectRuns({ aspect: [bad] })).toEqual([]);
  });

  it('drops a malformed run from an import', () => {
    expect(
      parseAspectRuns({
        aspect: [run(5), { at: 6, scenes: 10, meanError: 400, within: 1 }, { at: 'x' }, null],
      }),
    ).toEqual([run(5)]);
  });
});
