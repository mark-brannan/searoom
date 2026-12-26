// Encounter recordings (searoom#96 item 3): pick a scripted run or a trace
// file to replay, or save the run on screen as one. What a recording is, and
// why a file is turned away, is engine/trace.ts's.

import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { SCRIPTED_RUNS } from '../data/scriptedRuns';
import { runLength } from '../engine/kinematics';
import { readTrace, recordRun } from '../engine/trace';
import type { Trace, TraceProblem } from '../engine/trace';

export interface Recording {
  trace: Trace;
  /** a scripted run's id, or the file's name */
  script?: string;
  file?: string;
}

function save(trace: Trace) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(trace, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'searoom-encounter.trace.json';
  a.click();
  // after the click has been taken up: some browsers read the URL late
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Recordings({
  jurisdiction,
  playing,
  run,
  onReplay,
  onClose,
}: {
  jurisdiction: string;
  /** the recording being replayed */
  playing: Recording | null;
  /** the live run, recorded; null when there is none to save */
  run: Trace | null;
  onReplay: (r: Recording) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [problem, setProblem] = useState<(TraceProblem & { file: string }) | null>(null);
  const replay = (r: Recording) => {
    setProblem(null);
    onReplay(r);
  };
  const open = async (file: File) => {
    const read = readTrace(jurisdiction, await file.text());
    if ('problem' in read) setProblem({ ...read.problem, file: file.name });
    else replay({ trace: read.trace, file: file.name });
  };
  return (
    <section className="panel recordings">
      <details>
        <summary>
          <FormattedMessage id="encounters.recordings.title" />
        </summary>
        <div className="chips">
          {SCRIPTED_RUNS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip${playing?.script === s.id ? ' active' : ''}`}
              data-script={s.id}
              onClick={() => {
                const trace = recordRun(
                  jurisdiction,
                  s.start,
                  s.orders,
                  s.lengthS ?? runLength(s.start, s.orders),
                );
                if (trace) replay({ trace, script: s.id });
              }}
            >
              {intl.formatMessage({ id: `encounters.script.${s.id}` })}
            </button>
          ))}
        </div>
        <div className="chips">
          <label className="chip recordings-file">
            <FormattedMessage id="encounters.recordings.open" />
            <input
              type="file"
              id="trace-file"
              className="sr-only"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // cleared, so the same file edited and picked again is read again
                e.target.value = '';
                if (file) void open(file);
              }}
            />
          </label>
          {run && (
            <button type="button" className="chip" data-save-trace onClick={() => save(run)}>
              <FormattedMessage id="encounters.recordings.save" />
            </button>
          )}
        </div>
        <p className="elim">
          <FormattedMessage id="encounters.recordings.explain" />
        </p>
        {problem && (
          <p className="recordings-problem" role="alert">
            <FormattedMessage
              id="encounters.recordings.problem"
              values={{ file: problem.file, kind: problem.kind, detail: problem.detail ?? '' }}
            />
          </p>
        )}
      </details>
      {playing && (
        <p className="recordings-now" role="status">
          <span>
            <FormattedMessage
              id="encounters.recordings.now"
              values={{
                name: playing.script
                  ? intl.formatMessage({ id: `encounters.script.${playing.script}` })
                  : playing.file,
                samples: playing.trace.samples.length,
              }}
            />
          </span>
          <button
            type="button"
            className="chip"
            data-close-trace
            onClick={() => {
              setProblem(null);
              onClose();
            }}
          >
            <FormattedMessage id="encounters.recordings.close" />
          </button>
        </p>
      )}
    </section>
  );
}
