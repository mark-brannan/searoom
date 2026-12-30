// The encounter quiz (searoom#130), three ways round: a pair on the plan, and
// what the encounter is; her lights on a steady bearing, and what she is and
// whose part it is to keep clear; and what own ship does about it. The
// questions and every answer come from engine/encounterQuiz.ts; this file
// says them.

import { useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';
import { SceneView } from 'nav-wright';
import { aspectText } from '../components/aspectText';
import { describeFacts } from '../components/factLabel';
import { QuizDirections } from '../components/QuizDirections';
import { QuizModes, useExam } from '../components/QuizExam';
import { RadarPlot } from '../components/RadarPlot';
import { RuleParagraphs } from '../components/RuleParagraphs';
import { Scene, useSceneLabels } from '../components/Scene';
import { VECTOR_MINUTES, sceneVessel } from '../components/sceneVessel';
import { verdictText } from '../components/verdictText';
import { BASE_JURISDICTION } from '../data/jurisdictions';
import { citesOf, makeEncounterQuestion, optionId } from '../engine/encounterQuiz';
import type { EncounterKind, EncounterQuestion } from '../engine/encounterQuiz';
import { evaluateSignalsIn } from '../engine/evaluate';
import { pairScene, sightingOf } from '../engine/situation';
import type { Situation } from '../engine/situation';
import { usePatch, useJurisdiction, useSlice } from '../state/store';
import { serialize, stateWith } from '../state/urlState';
import type { StatePatch } from '../state/urlState';

const NM = 1852;
/** The questions' rule set, whatever jurisdiction is in view. */
const J = BASE_JURISDICTION;

/** An option as the button says it. */
function optionText(intl: IntlShape, q: EncounterQuestion, i: number): string {
  if (q.kind === 'verdict') return verdictText(intl, q.options[i]!.verdict);
  if (q.kind === 'action') {
    const { id, side } = q.options[i]!;
    return intl.formatMessage(
      { id: `quiz.act.${id}` },
      { side: side && intl.formatMessage({ id: `quiz.side.${side}` }) },
    );
  }
  const { facts, theta, verdict } = q.options[i]!;
  return intl.formatMessage(
    { id: 'quiz.sighting.option' },
    {
      vessel: describeFacts(intl, facts),
      aspect: aspectText(intl, [theta]),
      part: intl.formatMessage({ id: `quiz.part.${verdict.role}` }),
    },
  );
}

/** Which side each has the wind on, and who is to windward where that decides. */
function windText(intl: IntlShape, s: Situation): string | null {
  const own = s.self.kin?.['kin:wind_side'];
  const other = s.other?.kin?.['kin:wind_side'];
  if (!own || !other) return null;
  const side = (w: string) => w.slice('wind_side:'.length);
  const upwind = s.self.geo?.['geo:windward'] ? 'own' : 'hers';
  return intl.formatMessage(
    { id: 'quiz.encounter.wind' },
    {
      own: side(own),
      hers: side(other),
      windward: own === other || side(other) === 'unknown' ? upwind : 'unsaid',
    },
  );
}

/** The pair in words: what the plan shows, and what it cannot. */
function Meeting({ situation }: { situation: Situation }) {
  const intl = useIntl();
  const restricted = sightingOf(situation) === 'restricted';
  const wind = windText(intl, situation);
  const { self, other, pair } = situation;
  const own = describeFacts(intl, self.fact);
  return (
    <>
      <p>
        {restricted ? (
          <FormattedMessage
            id="quiz.encounter.fog"
            values={{ own, ownSog: self.kin!['kin:sog_kn'] }}
          />
        ) : (
          <FormattedMessage
            id="quiz.encounter.scene"
            values={{
              own,
              ownSog: self.kin!['kin:sog_kn'],
              other: describeFacts(intl, other!.fact),
              otherSog: other!.kin!['kin:sog_kn'],
              bearing: self.geo!['geo:rel_bearing_deg'],
              aspect: other!.geo!['geo:rel_bearing_deg'],
              range: (pair!.geo!['geo:range_m']! / NM).toFixed(1),
            }}
          />
        )}
      </p>
      {wind && <p>{wind}</p>}
    </>
  );
}

/** The pair drawn: the plan, or own ship's radar when she is not in sight. */
function MeetingScene({ situation }: { situation: Situation }) {
  const intl = useIntl();
  const labels = useSceneLabels();
  const scene = pairScene(situation)!;
  if (sightingOf(situation) === 'restricted') return <RadarPlot scene={scene} />;
  const own = sceneVessel(J, scene.ownFacts, scene.ownHeading, scene.ownSpeedMps);
  const target = sceneVessel(J, scene.targetFacts, scene.targetHeading, scene.targetSpeedMps);
  return (
    <div className="encounter-plan quiz-plan">
      <SceneView
        own={own!}
        target={target!}
        relativeBearing={scene.relativeBearing}
        rangeM={scene.rangeM}
        labels={{ ...labels, planAlt: intl.formatMessage({ id: 'encounters.plan.alt' }) }}
        vectorMinutes={VECTOR_MINUTES}
      />
      <p className="encounter-legend">
        <FormattedMessage id="encounters.plan.legend" values={{ minutes: VECTOR_MINUTES }} />
      </p>
    </div>
  );
}

function Rules({ titleId, cites }: { titleId: string; cites: string[] }) {
  return (
    <div>
      <h3>
        <FormattedMessage id={titleId} values={{ cite: cites.join(', ') }} />
      </h3>
      {cites.map((c) => (
        <RuleParagraphs key={c} cite={c} jurisdiction={J} />
      ))}
    </div>
  );
}

/** Why the option picked is not the answer. */
function WhyNot({ question: q, picked }: { question: EncounterQuestion; picked: number }) {
  const intl = useIntl();
  if (q.kind === 'verdict')
    return (
      <p>
        <FormattedMessage id={`quiz.change.${q.options[picked]!.change}`} />
      </p>
    );
  if (q.kind === 'action') {
    const { lawful, cites } = q.options[picked]!;
    return (
      <p>
        <FormattedMessage
          id={lawful ? 'quiz.action.allowed' : 'quiz.action.contrary'}
          values={{ cite: cites.join(', ') }}
        />
      </p>
    );
  }
  const { facts, theta } = q.options[picked]!;
  if (theta === q.theta && facts === q.situation.other!.fact)
    return (
      <p>
        <FormattedMessage id="quiz.sighting.partOnly" />
      </p>
    );
  return (
    <>
      <p>
        <FormattedMessage
          id="quiz.sighting.wouldShow"
          values={{
            vessel: describeFacts(intl, facts),
            aspect: aspectText(intl, [theta]),
          }}
        />
      </p>
      <div className="quiz-plan">
        <Scene
          presentation="mini"
          facts={facts}
          lights={evaluateSignalsIn(J, facts).displays[0]!.lights}
          settings={{ view: 'model', theta }}
        />
      </div>
    </>
  );
}

/** The paragraphs the option picked is about. */
function pickedCites(q: EncounterQuestion, picked: number): string[] {
  const o = q.options[picked]!;
  return 'cites' in o ? o.cites : [o.verdict.cite];
}

export function EncounterQuiz({ kind }: { kind: EncounterKind }) {
  const intl = useIntl();
  const jurisdiction = useJurisdiction();
  const patchApp = usePatch();
  const { seed: runSeed, n, mode } = useSlice('quiz');
  const inExam = mode === 'exam';
  const seed = runSeed + n - 1;
  const question = useMemo(() => makeEncounterQuestion(kind, seed), [kind, seed]);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  // a new question by any route (back/forward, an edited link) starts unanswered
  useEffect(() => setPicked(null), [question]);

  const clear = () => {
    setPicked(null);
    setScore({ right: 0, total: 0 });
  };
  const exam = useExam(clear);

  const { situation, answerIndex } = question;
  const answer = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    exam.record(i === answerIndex);
    setScore((s) => ({ right: s.right + (i === answerIndex ? 1 : 0), total: s.total + 1 }));
  };
  const optionClass = (i: number) => {
    if (picked === null) return 'quiz-option';
    // an exam keeps the verdict back until the end
    if (inExam) return i === picked ? 'quiz-option selected' : 'quiz-option';
    if (i === answerIndex) return 'quiz-option right';
    return i === picked ? 'quiz-option wrong' : 'quiz-option';
  };
  const wrong = picked !== null && picked !== answerIndex;
  const cites = citesOf(question);
  const others = wrong ? pickedCites(question, picked).filter((c) => !cites.includes(c)) : [];
  const open: StatePatch = { mode: 'encounters', encounters: { situation, direct: [] } };

  return (
    <div className="panel">
      <h2>
        <FormattedMessage id="quiz.title" />
      </h2>
      <QuizDirections onPick={() => setPicked(null)}>
        {!inExam && (
          <span className="quiz-score-line">
            <FormattedMessage
              id="quiz.score"
              values={{ score: score.right, total: score.total }}
            />
          </span>
        )}
      </QuizDirections>
      <QuizModes
        modes={['practice', 'exam']}
        mode={inExam ? 'exam' : 'practice'}
        onPick={(m) => {
          clear();
          exam.clear();
          patchApp({ quiz: { mode: m, seed, n: 1 } });
        }}
      />
      {exam.panel}
      {jurisdiction !== J && (
        <p className="elim">
          <FormattedMessage id="quiz.encounter.international" />
        </p>
      )}

      {exam.asking && (
        <>
          {question.kind === 'sighting' ? (
            <>
              <p>
                <FormattedMessage
                  id="quiz.sighting.prompt"
                  values={{
                    own: describeFacts(intl, situation.self.fact),
                    bearing: situation.self.geo!['geo:rel_bearing_deg'],
                  }}
                />
              </p>
              <div className="quiz-plan">
                <Scene
                  presentation="mini"
                  facts={situation.other!.fact}
                  lights={question.display.lights}
                  settings={{ view: 'model', theta: question.theta }}
                />
              </div>
            </>
          ) : (
            <>
              <Meeting situation={situation} />
              <MeetingScene situation={situation} />
            </>
          )}
          {question.kind !== 'sighting' && (
            <p className="quiz-prompt-line">
              <FormattedMessage
                id={
                  question.kind === 'action'
                    ? `quiz.action.prompt.${question.stage}`
                    : 'quiz.verdict.prompt'
                }
              />
            </p>
          )}
          <div className="quiz-options">
            {question.options.map((_, i) => (
              <button
                key={i}
                className={optionClass(i)}
                onClick={() => answer(i)}
                aria-pressed={picked === i}
                data-option={optionId(question, i)}
              >
                {optionText(intl, question, i)}
              </button>
            ))}
          </div>

          {picked !== null && !inExam && (
            <>
              <p className={`quiz-feedback ${wrong ? 'no' : 'ok'}`} role="status">
                <FormattedMessage
                  id={wrong ? 'quiz.incorrect' : 'quiz.correct'}
                  values={{ cite: cites.join(', ') }}
                />
              </p>
              {wrong && <WhyNot question={question} picked={picked} />}
              <div className="quiz-why">
                <Rules titleId="quiz.why.right" cites={cites} />
                {others.length > 0 && <Rules titleId="quiz.why.chosen" cites={others} />}
              </div>
              <p>
                <a
                  href={serialize(stateWith(open))}
                  onClick={(ev) => {
                    ev.preventDefault();
                    patchApp(open);
                  }}
                >
                  <FormattedMessage id="quiz.encounter.open" />
                </a>
              </p>
              <p className="elim">
                <FormattedMessage id="quiz.encounter.explain" />
              </p>
            </>
          )}
          <div className="chips">
            <button
              className="mode-tab"
              disabled={inExam && picked === null}
              onClick={() => {
                setPicked(null);
                patchApp({ quiz: { n: n + 1 } });
              }}
            >
              <FormattedMessage id="quiz.next" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
