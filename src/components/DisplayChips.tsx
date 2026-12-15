import type React from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { rovingKeyDown } from './roving';
import { entryById } from './entryById';
import { useDisplayText } from './displayText';
import type { DisplayEvaluation } from '../engine/types';

/** The lawful alternatives as chips, the optional additions, and the
 * elimination lines: any evaluation result, any mode. */
export function DisplayChips({
  evaln,
  displayIndex,
  onDisplayIndex,
  additionsOn,
  onAdditionsOn,
  day = false,
}: {
  evaln: DisplayEvaluation;
  displayIndex: number;
  onDisplayIndex: (i: number) => void;
  additionsOn: string[];
  onAdditionsOn: (ids: string[]) => void;
  /** by day a chip names the display's shapes, not its lights */
  day?: boolean;
}) {
  const intl = useIntl();
  const current = Math.min(displayIndex, evaln.displays.length - 1);

  const { lightText, shapeText, shownText, whyText, additionWhyText } =
    useDisplayText(evaln, day);

  // elimination lines for the alternatives in play
  const elimination: React.ReactNode[] = [];
  const activeIds = new Set(evaln.displays.flatMap((d) => d.entries));
  for (const id of activeIds) {
    const e = entryById.get(id);
    if (!e) continue;
    const inLieu = (e['rel:in_lieu_of'] ?? []).filter((r) => activeIds.has(r));
    if (inLieu.length > 0) {
      elimination.push(
        <p className="elim" key={`il-${id}`}>
          <FormattedMessage
            id="sandbox.elimination.inLieu"
            values={{
              winner: e.cite,
              losers: inLieu.map((r) => entryById.get(r)?.cite ?? r).join(', '),
              cite: e.cite,
            }}
          />
        </p>,
      );
    }
    for (const r of e['rel:excludes'] ?? []) {
      if (activeIds.has(r) && id < r) {
        elimination.push(
          <p className="elim" key={`ex-${id}-${r}`}>
            <span className="x">✕ </span>
            <FormattedMessage
              id="sandbox.elimination.excludes"
              values={{
                a: e.cite,
                b: entryById.get(r)?.cite ?? r,
                cite: e.cite,
              }}
            />
          </p>,
        );
      }
    }
  }

  return (
    <div className="panel">
      <h2>
        <FormattedMessage
          id="sandbox.displays.title"
          values={{ count: evaln.displays.length }}
        />
      </h2>
      {evaln.displays.length > 1 && (
        <p className="elim">
          <FormattedMessage id="sandbox.displays.explain" />
        </p>
      )}
      <div
        className="chips"
        role="radiogroup"
        onKeyDown={rovingKeyDown}
        aria-label={intl.formatMessage(
          { id: 'sandbox.displays.title' },
          { count: evaln.displays.length },
        )}
      >
        {evaln.displays.map((d, i) => (
          <button
            key={i}
            className={`chip stacked${i === current ? ' active' : ''}`}
            role="radio"
            aria-checked={i === current}
            tabIndex={i === current ? 0 : -1}
            onClick={() => onDisplayIndex(i)}
          >
            <span className="chip-what">
              {shownText(d)}
              {i === 0 && evaln.displays.length > 1 && (
                <span className="badge usual">
                  <FormattedMessage id="sandbox.display.usual" />
                </span>
              )}
            </span>
            <span className="chip-why">{whyText(d)}</span>
          </button>
        ))}
      </div>
      {evaln.displays.length > 1 && (
        <p className="elim usual-why">
          <FormattedMessage id="sandbox.display.usual.why" />
        </p>
      )}
      {(day
        ? evaln.displays[current]?.shapes.length === 0
        : evaln.displays[current]?.lights.length === 0) && (
        <p className="elim">
          <FormattedMessage
            id={day ? 'sandbox.noDisplays.day' : 'sandbox.noDisplays'}
          />
        </p>
      )}
      {elimination.length > 0 && (
        <>
          <h3>
            <FormattedMessage id="sandbox.elimination.title" />
          </h3>
          {elimination}
        </>
      )}
      {evaln.optionalAdditions.length > 0 && (
        <>
          <h3>
            <FormattedMessage id="sandbox.additions.title" />
          </h3>
          <p className="elim">
            <FormattedMessage id="sandbox.additions.explain" />
          </p>
          <div className="chips">
            {evaln.optionalAdditions.map((a) => {
              const on = additionsOn.includes(a.id);
              return (
                <button
                  key={a.id}
                  className={`chip stacked addition${on ? ' active' : ''}`}
                  aria-pressed={on}
                  onClick={() =>
                    onAdditionsOn(
                      on
                        ? additionsOn.filter((x) => x !== a.id)
                        : [...additionsOn, a.id],
                    )
                  }
                >
                  <span className="chip-what">
                    {day && a.shapes.length > 0
                      ? shapeText(a.shapes)
                      : lightText(a.lights)}
                  </span>
                  <span className="chip-why">
                    {additionWhyText(a.id, a.cite)}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {evaln.exempted.length > 0 && (
        <>
          <h3>
            <FormattedMessage id="sandbox.exempted.title" />
          </h3>
          {evaln.exempted.map((x) => (
            <p className="elim" key={x.id}>
              <s>
                <FormattedMessage
                  id="sandbox.exempted.item"
                  values={{
                    id: x.id,
                    cite: entryById.get(x.id)?.cite ?? '',
                    by: entryById.get(x.by)?.cite ?? x.by,
                  }}
                />
              </s>
            </p>
          ))}
        </>
      )}
      {evaln.overridden.length > 0 && (
        <>
          <h3>
            <FormattedMessage id="sandbox.overridden.title" />
          </h3>
          {evaln.overridden.map((x) => (
            <p className="elim" key={x.id}>
              <span className="x">✕ </span>
              <FormattedMessage
                id="sandbox.overridden.item"
                values={{
                  id: x.id,
                  cite: entryById.get(x.id)?.cite ?? '',
                  by: entryById.get(x.by)?.cite ?? x.by,
                }}
              />
            </p>
          ))}
        </>
      )}
    </div>
  );
}
