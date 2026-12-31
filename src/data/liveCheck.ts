// What the deploy's live check (scripts/verify-live.mjs) found on this site.
// The deploy publishes it beside index.html; a build that was never checked,
// a local one or a preview, has no such file.

export interface LiveCheckResult {
  /** when the check ran */
  checked: Date;
  /** the workflow run, with the full log */
  run: string;
  /** false when the script stopped before its last check */
  finished: boolean;
  total: number;
  /** the names of the checks that failed, in the order they ran */
  failed: string[];
}

export const LIVE_CHECK_FILE = 'live-check.json';

/** The published file as a result, or null when it is not one. */
export function readLiveCheck(raw: unknown): LiveCheckResult | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { checked, run, finished, checks } = raw as Record<string, unknown>;
  const at = new Date(typeof checked === 'string' ? checked : NaN);
  if (
    Number.isNaN(at.getTime()) ||
    typeof run !== 'string' ||
    typeof finished !== 'boolean' ||
    !Array.isArray(checks)
  )
    return null;
  return {
    checked: at,
    run,
    finished,
    total: checks.length,
    failed: checks.filter((c) => c?.ok !== true).map((c) => String(c?.name)),
  };
}
