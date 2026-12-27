// Flashcards: a due deck, Leitner boxes in localStorage. A scenario from the
// quiz's pool gives a rendered scene, a cite and a prose situation, any one
// the front and the answer on the back; a Rule 21 light definition gives the
// light described by its colour and arc, named on the back.

import { useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import { LightArc } from '../components/LightArc';
import { Scene } from '../components/Scene';
import { describeFacts } from '../components/factLabel';
import { JURISDICTIONS } from '../data/jurisdictions';
import { buildDeck, filterDeck } from '../engine/flashcards';
import type { Card, LightDefinition, ScenarioCard } from '../engine/flashcards';
import type { FactRecord } from '../engine/types';
import {
  BOXES,
  boxCounts,
  dueQueue,
  grade,
  loadBoxes,
  saveBoxes,
  today,
} from '../state/leitner';
import type { Boxes } from '../state/leitner';
import { useJurisdiction, useSituation } from '../state/store';
import { BoatFilter } from '../components/MyBoat';
import { boatScenarios } from '../engine/myBoat';

const SESSION_CAP = 20;

/** The situation in words: what describeFacts says, and whether it is day. */
function situationText(intl: IntlShape, facts: FactRecord): string {
  const parts = [describeFacts(intl, facts)];
  if ((facts as Record<string, unknown>)['fact:time'] === 'time:day')
    parts.push(intl.formatMessage({ id: 'flashcards.situation.byDay' }));
  return parts.filter(Boolean).join(', ');
}

/** A light definition's front: its colour, character and arc, then where she carries it. */
function definitionLines(intl: IntlShape, d: LightDefinition): string[] {
  const colour = d.color
    ? intl.formatMessage({ id: `color.${d.color}` })
    : intl.formatMessage({ id: 'flashcards.light.colourFixed' });
  const character = d.flashes
    ? d.flashes.max == null
      ? intl.formatMessage({ id: 'flashcards.light.flashing' }, { min: d.flashes.min })
      : intl.formatMessage(
          { id: 'flashcards.light.flashingRange' },
          { min: d.flashes.min, max: d.flashes.max },
        )
    : intl.formatMessage({ id: `flashcards.light.${d.character === 'flashing' ? 'flashingAny' : 'steady'}` });
  const arc =
    d.arcDeg == null
      ? ''
      : intl.formatMessage({ id: 'flashcards.light.arc' }, { deg: d.arcDeg });
  return [[colour, character, arc].filter(Boolean).join(', '), d.placement ?? ''].filter(Boolean);
}

/** How far round the horizon a definition's arc runs, and where it starts. */
function arcOf(d: LightDefinition): { from: number; span: number } {
  if (d.arcDeg == null || d.arc == null) return { from: 0, span: 360 };
  return { from: d.arc.from, span: d.arcDeg };
}

export function Flashcards() {
  const global = useJurisdiction();
  const intl = useIntl();
  // the deck follows the global jurisdiction until the learner picks another
  // here; a pick is the mode's own and drops when the global one changes
  const [pick, setPick] = useState<{ from: string; id: string } | null>(null);
  const jurisdiction = pick && pick.from === global ? pick.id : global;
  const [boxes, setBoxes] = useState<Boxes>(() => loadBoxes());
  const [rule, setRule] = useState('');
  const [family, setFamily] = useState('');
  const [mine, setMine] = useState(false);
  const { facts } = useSituation();
  const [flipped, setFlipped] = useState(false);
  const [requeued, setRequeued] = useState<Card[]>([]);
  const [session, setSession] = useState(0);
  const day = today();

  const deck = useMemo(
    () => buildDeck(jurisdiction, mine ? boatScenarios(facts) : undefined),
    [jurisdiction, mine, facts],
  );
  const rules = useMemo(
    () =>
      [...new Set(deck.map((c) => c.rule))]
        .filter(Boolean)
        .sort((a, b) => Number(a) - Number(b)),
    [deck],
  );
  const families = useMemo(
    () => [...new Set(deck.map((c) => c.family))].filter(Boolean).sort(),
    [deck],
  );
  const filtered = useMemo(
    () => filterDeck(deck, { rule, family }),
    [deck, rule, family],
  );

  // the session's queue is fixed when it starts, so grading does not reshuffle it
  const queue = useMemo(
    () => dueQueue(filtered, boxes, day).slice(0, SESSION_CAP),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, session, day],
  );
  const dueTotal = useMemo(
    () => dueQueue(filtered, boxes, day).length,
    [filtered, boxes, day],
  );
  const [index, setIndex] = useState(0);
  const all = [...queue, ...requeued];
  const card = all[index];
  const counts = boxCounts(filtered, boxes);

  const answer = (right: boolean) => {
    if (!card) return;
    const next = grade(boxes, card.id, right, day);
    setBoxes(next);
    saveBoxes(next);
    // a miss is re-queued once: a re-queued card missed again waits for tomorrow
    if (!right && !requeued.includes(card)) setRequeued((r) => [...r, card]);
    setFlipped(false);
    setIndex((i) => i + 1);
  };

  const restart = () => {
    setRequeued([]);
    setIndex(0);
    setFlipped(false);
    setSession((s) => s + 1);
  };
  const reset = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    restart();
  };

  const pickJurisdiction = (e: { target: { value: string } }) => {
    setPick({ from: global, id: e.target.value });
    setRule('');
    setFamily('');
    restart();
  };

  const scenario: ScenarioCard | null = card?.kind === 'scenario' ? card : null;
  const scene = scenario && (
    <Scene
      presentation="mini"
      facts={scenario.facts}
      lights={scenario.display.lights}
      settings={{ view: 'profile', theta: 90 }}
    />
  );
  const cite = card && <p className="flashcard-cite">{card.cite}</p>;
  const situation = scenario && <p>{situationText(intl, scenario.facts)}</p>;

  // what the card asks, and what it shows
  const front = (c: Card) => {
    switch (c.direction) {
      case 'scene-to-cite':
        return (
          <>
            <p>
              <FormattedMessage id="flashcards.front.scene" />
            </p>
            {scene}
          </>
        );
      case 'cite-to-scene':
        return (
          <>
            <p>
              <FormattedMessage id="flashcards.front.cite" />
            </p>
            {cite}
          </>
        );
      case 'situation-to-scene':
        return (
          <>
            <p>
              <FormattedMessage id="flashcards.front.situation" />
            </p>
            <p className="flashcard-cite" data-testid="flashcard-situation">
              {situationText(intl, (c as ScenarioCard).facts)}
            </p>
          </>
        );
      case 'definition-to-term': {
        const d = (c as Extract<Card, { kind: 'definition' }>).definition;
        return (
          <>
            <p>
              <FormattedMessage id="flashcards.front.light" />
            </p>
            <LightArc color={d.color} {...arcOf(d)} />
            {definitionLines(intl, d).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </>
        );
      }
    }
  };
  const back = (c: Card) => {
    switch (c.direction) {
      case 'scene-to-cite':
        return (
          <>
            {cite}
            {situation}
          </>
        );
      case 'cite-to-scene':
        return (
          <>
            {scene}
            {situation}
          </>
        );
      case 'situation-to-scene':
        return (
          <>
            {scene}
            {cite}
          </>
        );
      case 'definition-to-term': {
        const d = (c as Extract<Card, { kind: 'definition' }>).definition;
        return (
          <>
            <p className="flashcard-cite">
              {intl.formatMessage({
                id: d.lightId.replace(':', '.'),
                defaultMessage: d.term,
              })}
            </p>
            <p>
              <FormattedMessage id="flashcards.light.rule" values={{ cite: c.cite }} />
            </p>
          </>
        );
      }
    }
  };

  return (
    <div>
      <div className="panel flashcards">
        <h2>
          <FormattedMessage id="flashcards.title" />
        </h2>
        <div className="chips">
          <label>
            <FormattedMessage id="jurisdiction.label" />{' '}
            <select value={jurisdiction} onChange={pickJurisdiction}>
              {JURISDICTIONS.map((j) => (
                <option key={j.id} value={j.id}>
                  {intl.formatMessage({ id: `jurisdiction.short.${j.id}`, defaultMessage: j.id })}
                </option>
              ))}
            </select>
          </label>
          <label>
            <FormattedMessage id="flashcards.filter.rule" />{' '}
            <select value={rule} onChange={reset(setRule)}>
              <option value="">{intl.formatMessage({ id: 'flashcards.filter.all' })}</option>
              {rules.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            <FormattedMessage id="flashcards.filter.family" />{' '}
            <select value={family} onChange={reset(setFamily)}>
              <option value="">{intl.formatMessage({ id: 'flashcards.filter.all' })}</option>
              {families.map((f) => (
                <option key={f} value={f}>
                  {intl.formatMessage({ id: `propulsion.${f}`, defaultMessage: f })}
                </option>
              ))}
            </select>
          </label>
          <BoatFilter
            mine={mine}
            onMine={(m) => {
              setMine(m);
              setRule('');
              setFamily('');
              restart();
            }}
          />
          <span style={{ marginLeft: 'auto', color: 'var(--dim)' }}>
            <FormattedMessage id="flashcards.due" values={{ count: dueTotal }} />
          </span>
        </div>
        <p className="elim" aria-label={intl.formatMessage({ id: 'flashcards.boxes' })}>
          {counts.map((n, i) => (
            <span key={i} className="flashcard-box">
              <FormattedMessage id="flashcards.box" values={{ box: i + 1, count: n }} />
            </span>
          ))}
        </p>

        {card ? (
          <div className="flashcard" data-testid="flashcard" data-direction={card.direction}>
            <p className="elim">
              <FormattedMessage
                id="flashcards.progress"
                values={{ n: index + 1, total: all.length }}
              />
            </p>
            {!flipped ? (
              <>
                {front(card)}
                <button className="mode-tab" onClick={() => setFlipped(true)}>
                  <FormattedMessage id="flashcards.flip" />
                </button>
              </>
            ) : (
              <>
                {back(card)}
                <div className="chips">
                  <button className="mode-tab" onClick={() => answer(false)}>
                    <FormattedMessage id="flashcards.wrong" />
                  </button>
                  <button className="mode-tab" onClick={() => answer(true)}>
                    <FormattedMessage id="flashcards.right" />
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flashcard-done" role="status">
            <p>
              <FormattedMessage
                id={filtered.length === 0 ? 'flashcards.empty' : 'flashcards.done'}
                values={{ boxes: BOXES }}
              />
            </p>
            {dueTotal > 0 && (
              <button className="mode-tab" onClick={restart}>
                <FormattedMessage id="flashcards.more" />
              </button>
            )}
          </div>
        )}
        <p className="elim">
          <FormattedMessage id="flashcards.note" />
        </p>
      </div>
    </div>
  );
}
