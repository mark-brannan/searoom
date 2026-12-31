import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { LIVE_CHECK_FILE, readLiveCheck } from '../data/liveCheck';
import type { LiveCheckResult } from '../data/liveCheck';

/** The last live check of this site, in the footer: when it ran, how it went
 * and what failed. Draws nothing on a build that was never checked. */
export function LiveCheck() {
  const intl = useIntl();
  const [result, setResult] = useState<LiveCheckResult | null>(null);
  useEffect(() => {
    let gone = false;
    // no-cache: the file changes under one name with every deploy
    fetch(`${import.meta.env.BASE_URL}${LIVE_CHECK_FILE}`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        if (!gone) setResult(readLiveCheck(raw));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  if (!result) return null;
  const { checked, run, finished, total, failed } = result;
  const outcome = !finished ? 'unfinished' : failed.length ? 'failed' : 'passed';
  return (
    <div className={`live-check ${outcome}`} data-outcome={outcome}>
      <a href={run}>
        <FormattedMessage
          id={`liveCheck.${outcome}`}
          values={{
            date: intl.formatDate(checked, { dateStyle: 'medium' }),
            total,
            failed: failed.length,
          }}
        />
      </a>
      {failed.length > 0 && (
        <ul lang="en">
          {failed.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
