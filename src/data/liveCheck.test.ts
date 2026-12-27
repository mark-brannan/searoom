import { describe, expect, it } from 'vitest';
import { readLiveCheck } from './liveCheck';

const file = {
  checked: '2026-12-27T13:48:07.000Z',
  run: 'https://github.com/mark-brannan/searoom/actions/runs/1',
  finished: true,
  checks: [
    { name: 'a', ok: true },
    { name: 'b', ok: false },
  ],
};

describe('readLiveCheck', () => {
  it('counts the checks and names the failed ones', () => {
    expect(readLiveCheck(file)).toEqual({
      checked: new Date(file.checked),
      run: file.run,
      finished: true,
      total: 2,
      failed: ['b'],
    });
  });

  it('never reads a check without a plain pass as passed', () => {
    const checks = [{ name: 'a' }, { name: 'b', ok: 'yes' }];
    expect(readLiveCheck({ ...file, checks })?.failed).toEqual(['a', 'b']);
  });

  it('reads the file the deploy writes when the check left none', () => {
    const r = readLiveCheck({ ...file, finished: false, checks: [] });
    expect(r).toMatchObject({ finished: false, total: 0, failed: [] });
  });

  it.each([
    ['nothing', null],
    ['text', '<!doctype html>'],
    ['no date', { ...file, checked: undefined }],
    ['a bad date', { ...file, checked: 'yesterday' }],
    ['no list of checks', { ...file, checks: undefined }],
    ['no word on whether it finished', { ...file, finished: undefined }],
  ])('is null for %s', (_, raw) => {
    expect(readLiveCheck(raw)).toBeNull();
  });
});
