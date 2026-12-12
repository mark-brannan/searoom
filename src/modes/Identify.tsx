// The reverse field guide: build what you see, and the app runs the
// reverse direction — which fact records could explain these lights,
// from which aspects. Honest about indistinguishability.

import { useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { usePatch, useJurisdiction } from '../state/store';
import { describeFacts } from '../components/factLabel';
import { identifyCandidates } from '../engine/identify';
import { explainOrder, explainUnlawful, isLawfulView } from '../engine/unlawful';
import { reasonText } from '../components/unlawfulText';
import type { Arrangement, SeenLight } from '../engine/identify';
import { bearingLabel, lightFill } from 'nav-wright';
import { Scene } from '../components/Scene';
import { serialize, stateWith } from '../state/urlState';

const COLORS: SeenLight['color'][] = ['white', 'red', 'green', 'yellow'];

// The empty sea's worked example: red over white over red, all-round, in a line.
export const EXAMPLE: SeenLight[] = (['red', 'white', 'red'] as const).map((color) => ({
  color,
  flashing: false,
  kind: 'all_round',
}));

export function Identify() {
  const jurisdiction = useJurisdiction();
  const patch = usePatch();
  const intl = useIntl();
  const [seen, setSeen] = useState<SeenLight[]>([]);
  const [flashing, setFlashing] = useState(false);
  const [kind, setKind] = useState<SeenLight['kind']>(undefined);
  const [arrangement, setArrangement] = useState<Arrangement>('free');

  const candidates = useMemo(
    () => identifyCandidates(seen, jurisdiction, arrangement),
    [seen, jurisdiction, arrangement],
  );

  // A vertical line is matched as a run of a vessel's centreline stack, but
  // the colour fixes read the whole view, so they are shown for "any order"
  // only; a vertical line gets the order check alone.
  const lawfulColours = isLawfulView(seen, jurisdiction);
  const unlawful = useMemo(() => {
    // a candidate is an explanation, so no unlawful verdict beside one
    if (candidates.length > 0) return null;
    if (arrangement === 'vertical') {
      // [] here means no single swap mends the order
      return seen.length >= 2
        ? explainOrder(seen, jurisdiction, arrangement)
        : null;
    }
    return lawfulColours ? null : explainUnlawful(seen, jurisdiction);
  }, [seen, jurisdiction, arrangement, lawfulColours, candidates]);

  const aspectsOf = (thetas: number[]): string => {
    const labels = [...new Set(thetas.map(bearingLabel))];
    return labels
      .map((l) => intl.formatMessage({ id: `aspect.${l}` }))
      .join(' · ');
  };

  return (
    <div>
      <div className="panel">
        <h2>
          <FormattedMessage id="identify.title" />
        </h2>
        <p className="elim">
          <FormattedMessage id="identify.intro" />
        </p>
        <div className="seen-controls">
          <span className="fact-label" style={{ margin: 0 }}>
            <FormattedMessage id="identify.pick.color" />
          </span>
          {COLORS.map((c) => (
            <button
              key={c}
              className="color-btn"
              style={{ background: lightFill(c) }}
              aria-label={`${intl.formatMessage({ id: 'identify.pick.add' })}: ${intl.formatMessage({ id: `color.${c}` })}`}
              onClick={() => setSeen((s) => [...s, { color: c, flashing, kind }])}
            />
          ))}
          <label className="check-row" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={flashing}
              onChange={(e) => setFlashing(e.target.checked)}
            />
            <FormattedMessage id="light.flashing" />
          </label>
        </div>
        <div className="seen-controls">
          <label className="check-row" style={{ margin: 0 }}>
            <FormattedMessage id="identify.kind.label" />{' '}
            <select
              value={kind ?? ''}
              onChange={(e) =>
                setKind((e.target.value || undefined) as SeenLight['kind'])
              }
            >
              <option value="">
                {intl.formatMessage({ id: 'identify.kind.any' })}
              </option>
              <option value="masthead">
                {intl.formatMessage({ id: 'identify.kind.masthead' })}
              </option>
              <option value="all_round">
                {intl.formatMessage({ id: 'identify.kind.all_round' })}
              </option>
            </select>
          </label>
          <label className="check-row" style={{ margin: 0 }}>
            <FormattedMessage id="identify.arrangement.label" />{' '}
            <select
              value={arrangement}
              onChange={(e) => setArrangement(e.target.value as Arrangement)}
            >
              <option value="free">
                {intl.formatMessage({ id: 'identify.arrangement.free' })}
              </option>
              <option value="vertical">
                {intl.formatMessage({ id: 'identify.arrangement.vertical' })}
              </option>
            </select>
          </label>
        </div>

        <h3 style={{ marginTop: 14 }}>
          <FormattedMessage id="identify.picked.title" />
        </h3>
        <Scene presentation="seen" seen={seen} arrangement={arrangement} />
        {seen.length === 0 ? (
          <div className="identify-empty">
            <p className="elim">
              <FormattedMessage id="identify.picked.empty" />
            </p>
            <button
              type="button"
              className="chip"
              onClick={() => {
                setArrangement('vertical');
                setSeen(EXAMPLE);
              }}
            >
              <FormattedMessage id="identify.example" />
            </button>
          </div>
        ) : (
          <>
            <div className="seen-list">
              {seen.map((l, i) => (
                <button
                  key={i}
                  className="seen-light"
                  onClick={() =>
                    setSeen((s) => s.filter((_, j) => j !== i))
                  }
                  aria-label={intl.formatMessage(
                    { id: 'identify.remove' },
                    {
                      light: intl.formatMessage({ id: `color.${l.color}` }),
                    },
                  )}
                >
                  <span
                    className="dot"
                    style={{ background: lightFill(l.color) }}
                  />
                  <FormattedMessage id={`color.${l.color}`} />
                  {l.kind && (
                    <>
                      {' '}
                      <FormattedMessage id={`identify.kind.${l.kind}`} />
                    </>
                  )}
                  {l.flashing && (
                    <>
                      {' '}
                      (<FormattedMessage id="light.flashing" />)
                    </>
                  )}
                  ✕
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {seen.length > 0 && (
        <div className="panel">
          <h2>
            <FormattedMessage
              id="identify.candidates.title"
              values={{ count: candidates.length }}
            />
          </h2>
          {candidates.length === 0 && !unlawful && (
            <p className="elim">
              <FormattedMessage id="identify.candidates.explainNone" />
            </p>
          )}
          {unlawful && (
            <div role="status">
              <p>
                <FormattedMessage
                  id={
                    arrangement === 'vertical'
                      ? 'identify.unlawful.titleOrder'
                      : 'identify.unlawful.title'
                  }
                />
              </p>
              {unlawful.length === 0 ? (
                <p className="elim">
                  <FormattedMessage
                    id={
                      arrangement === 'vertical'
                        ? 'identify.unlawful.noneOrder'
                        : 'identify.unlawful.none'
                    }
                  />
                </p>
              ) : (
                <>
                  <p className="elim">
                    <FormattedMessage id="identify.unlawful.reasons" />
                  </p>
                  <ul>
                    {unlawful.slice(0, 6).map((e, i) => (
                      <li key={i}>
                        <FormattedMessage
                          id="identify.unlawful.reason"
                          values={{
                            reason: reasonText(intl, e),
                            facts: describeFacts(intl, e.example.facts),
                            aspect: intl.formatMessage({
                              id: `aspect.${bearingLabel(e.example.theta)}`,
                            }),
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          {candidates.length === 1 && (
            <p className="elim">
              <FormattedMessage id="identify.exact" />
            </p>
          )}
          {candidates.length > 1 && (
            <p className="elim">
              <FormattedMessage id="identify.candidates.explainMany" />
              {arrangement === 'free' && seen.length > 1 && (
                <>
                  {' '}
                  <FormattedMessage id="identify.candidates.tryOrder" />
                </>
              )}
            </p>
          )}
          {candidates.map((c, i) => (
            <div className="candidate" key={i}>
              <FormattedMessage
                id="identify.candidate.aspect"
                values={{
                  facts: describeFacts(intl, c.facts),
                  aspect: aspectsOf(c.thetas),
                }}
              />{' '}
              <a
                href={serialize(
                  stateWith({ mode: 'sandbox', facts: c.facts, sandbox: { theta: c.thetas[0] } }),
                )}
                onClick={(ev) => {
                  ev.preventDefault();
                  patch({
                    mode: 'sandbox',
                    facts: c.facts,
                    sandbox: {
                      view: 'model',
                      theta: c.thetas[0],
                      displayIndex: 0,
                      additionsOn: [],
                    },
                  });
                }}
              >
                <FormattedMessage id="identify.openSandbox" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
