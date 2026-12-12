// Quiz: both directions, seed in the URL, local progress, weighted drills,
// exams. Every question is generated from the data — scenarios from fixture
// fact records, distractors from near-miss records.

import { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Scene } from '../components/Scene';
import { describeFacts } from '../components/factLabel';
import { QUIZ_DIFFICULTIES, citeOf, forwardHull } from '../engine/quiz';
import type { QuizDifficulty, QuizQuestion } from '../engine/quiz';
import { evaluateSignalsIn } from '../engine/evaluate';
import { UNLAWFUL_KINDS } from '../engine/unlawful';
import type { UnlawfulDisplay } from '../engine/unlawful';
import { reasonText } from '../components/unlawfulText';
import {
  drillDifficulty,
  drillSeedAt,
  exportProgress,
  loadProgress,
  mergeProgress,
  nextDrillSeed,
  parseProgress,
  questionFor,
  record,
  rulesInPool,
  saveProgress,
} from '../engine/quizProgress';
import type { Progress } from '../engine/quizProgress';
import { RuleParagraphs } from '../components/RuleParagraphs';
import { QUIZ_MODES } from '../state/urlState';
import { usePatch, useJurisdiction, useSituation, useSlice } from '../state/store';
import { BoatFilter } from '../components/MyBoat';
import { boatScenarios, boatSituationOf } from '../engine/myBoat';
import { bearingLabel } from 'nav-wright';
import type { QuizView } from '../state/urlState';
import type { Display, FactRecord } from '../engine/types';

export const EXAM_COUNT = 10;
export const EXAM_SECONDS = 600;

/** Cites of the display a reverse option stands for (the generator's first display). */
function reverseOptionCite(jurisdiction: string, facts: FactRecord): string {
  const d = evaluateSignalsIn(jurisdiction, facts).displays[0];
  return d ? citeOf(jurisdiction, d) : '';
}

function CitePanel({ cite, jurisdiction }: { cite: string; jurisdiction: string }) {
  return (
    <div className="quiz-why-col">
      {cite
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => (
          <RuleParagraphs key={c} cite={c} jurisdiction={jurisdiction} />
        ))}
    </div>
  );
}

/** The unlawful scene beside the lawful display it was made from, and what changed. */
function UnlawfulReveal({
  unlawful,
  facts,
  display,
  theta,
  whyAsked,
}: {
  unlawful: UnlawfulDisplay;
  facts: FactRecord;
  display: Display;
  theta: number;
  /** the learner reached the "why" step, so other right kinds are news */
  whyAsked: boolean;
}) {
  const intl = useIntl();
  const others = unlawful.mends.filter((k) => k !== unlawful.reason.kind);
  return (
    <div>
      <p>
        {reasonText(intl, unlawful.reason)}
        {whyAsked && others.length > 0 && (
          <>
            {' '}
            <FormattedMessage
              id="quiz.unlawful.alsoRight"
              values={{
                kinds: others
                  .map((k) => intl.formatMessage({ id: `unlawful.kind.${k}` }))
                  .join(' · '),
              }}
            />
          </>
        )}
      </p>
      <div className="quiz-why">
        <div>
          <h3>
            <FormattedMessage id="quiz.unlawful.shown" />
          </h3>
          <Scene
            presentation="mini"
            facts={facts}
            lights={unlawful.shown.lights}
            settings={{ view: 'model', theta }}
          />
        </div>
        <div>
          <h3>
            <FormattedMessage
              id="quiz.unlawful.lawful"
              values={{ facts: describeFacts(intl, facts) }}
            />
          </h3>
          <Scene
            presentation="mini"
            facts={facts}
            lights={display.lights}
            settings={{ view: 'model', theta }}
          />
        </div>
      </div>
    </div>
  );
}

function ProgressPanel({
  progress,
  onImport,
}: {
  progress: Progress;
  onImport: (p: Progress | null, count: number) => void;
}) {
  const intl = useIntl();
  const fileRef = useRef<HTMLInputElement>(null);
  const rows = Object.entries(progress)
    .filter(([, t]) => t.wrong > 0)
    .sort((a, b) => b[1].wrong - a[1].wrong)
    .slice(0, 5);
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([exportProgress(progress)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'searoom-quiz-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseProgress(JSON.parse(await file.text()));
      onImport(parsed, parsed ? Object.keys(parsed).length : 0);
    } catch {
      onImport(null, 0);
    }
  };
  return (
    <div className="quiz-progress">
      <h3>
        <FormattedMessage id="quiz.progress.title" />
      </h3>
      {rows.length === 0 ? (
        <p className="elim">
          <FormattedMessage id="quiz.progress.empty" />
        </p>
      ) : (
        <ul>
          {rows.map(([name, t]) => {
            // her scenarios are keyed by a storage name; show her situation instead
            const mine = boatSituationOf(name);
            const shown = mine
              ? intl.formatMessage(
                  { id: 'quiz.progress.myBoat' },
                  { situation: intl.formatMessage({ id: `myBoat.situation.${mine}` }) },
                )
              : name;
            return (
              <li key={name}>
                <FormattedMessage
                  id="quiz.progress.row"
                  values={{ name: shown, right: t.right, wrong: t.wrong }}
                />
              </li>
            );
          })}
        </ul>
      )}
      <div className="chips">
        <button className="chip" onClick={download}>
          <FormattedMessage id="quiz.progress.export" />
        </button>
        <button className="chip" onClick={() => fileRef.current?.click()}>
          <FormattedMessage id="quiz.progress.import" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label={intl.formatMessage({ id: 'quiz.progress.import' })}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

export function Quiz() {
  const jurisdiction = useJurisdiction();
  const quiz = useSlice('quiz');
  const patchApp = usePatch();
  const patch = (p: Partial<QuizView>) => patchApp({ quiz: p });
  const intl = useIntl();
  const { mode, seed: quizSeed, n: quizN, rule: quizRule, difficulty: quizDifficulty } = quiz;
  const reverse = quiz.direction === 'reverse';
  const quizIndex = quizN - 1;
  const [picked, setPicked] = useState<number | null>(null);
  // a reverse question is judged first: lawful (true) or unlawful (false)
  const [judgement, setJudgement] = useState<boolean | null>(null);
  const [result, setResult] = useState<boolean | null>(null);
  const clearAnswer = () => {
    setPicked(null);
    setJudgement(null);
    setResult(null);
  };
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [note, setNote] = useState<string | null>(null);
  // exam run, local: it starts on the button, not on the link
  const [exam, setExam] = useState<{ deadline: number; log: boolean[] } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const seed = quizSeed + quizIndex;
  const examDone =
    mode === 'exam' &&
    exam !== null &&
    (exam.log.length >= EXAM_COUNT || now >= exam.deadline);

  useEffect(() => {
    if (!exam || examDone) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [exam, examDone]);

  // a new question by any route (back/forward, an edited link, the
  // jurisdiction switcher) starts unanswered
  useEffect(clearAnswer, [seed, reverse, jurisdiction, quizDifficulty, quiz.mine]);

  const rules = useMemo(() => rulesInPool(jurisdiction), [jurisdiction]);

  // a drilled rule the chosen level never asks about widens to one that does
  const askAt = (rule: string): QuizDifficulty =>
    mode === 'drill' ? drillDifficulty(jurisdiction, rule, quizDifficulty) : quizDifficulty;
  const level = askAt(quizRule);

  // my boat: her own situations, not the fixtures; a drill keeps to its rule
  const { facts } = useSituation();
  const mine = quiz.mine && mode !== 'drill';
  const pool = useMemo(() => (mine ? boatScenarios(facts) : undefined), [mine, facts]);

  // a boat whose situations make no question at all asks about every vessel
  // rather than leaving the quiz blank
  const question: QuizQuestion = useMemo(() => {
    try {
      return questionFor(seed, reverse, jurisdiction, level, pool);
    } catch (e) {
      if (!pool) throw e;
      return questionFor(seed, reverse, jurisdiction, level);
    }
  }, [seed, reverse, jurisdiction, level, pool]);

  const unlawful = question.kind === 'reverse' ? question.unlawful : undefined;
  const judgedRight = judgement !== null && judgement === !unlawful;
  // practice and drill stop at a wrong judgement; an exam keeps its verdict back
  const answered = picked !== null || (judgement !== null && !judgedRight && mode !== 'exam');

  const finish = (ok: boolean) => {
    setResult(ok);
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));
    const nextProgress = record(progress, question.fixtureName, ok);
    saveProgress(nextProgress);
    setProgress(nextProgress);
    if (mode === 'exam' && exam) setExam({ ...exam, log: [...exam.log, ok] });
  };

  const judge = (lawful: boolean) => {
    if (judgement !== null || examDone) return;
    setJudgement(lawful);
    if (lawful !== !unlawful && mode !== 'exam') finish(false);
  };

  const answer = (i: number) => {
    if (picked !== null || examDone) return;
    if (question.kind === 'reverse' && judgement === null) return;
    setPicked(i);
    if (question.kind === 'forward') return finish(i === question.answerIndex);
    // the judgement chose which buttons were shown; the why: any kind of
    // one-light change that mends the scene is right
    const right = judgement
      ? !unlawful && i === question.answerIndex
      : !!unlawful?.mends.includes(UNLAWFUL_KINDS[i]);
    finish(judgedRight && right);
  };

  const next = () => {
    clearAnswer();
    if (mode === 'drill')
      patch({
        seed: nextDrillSeed(seed, reverse, jurisdiction, progress, quizRule, level),
        n: 1,
      });
    else patch({ n: quizN + 1 });
  };

  const startExam = () => {
    clearAnswer();
    setNow(Date.now());
    setScore({ right: 0, total: 0 });
    setExam({ deadline: Date.now() + EXAM_SECONDS * 1000, log: [] });
    patch({ seed: Math.floor(Math.random() * 1_000_000) + 1, n: 1 });
  };

  const setMode = (m: QuizView['mode']) => {
    clearAnswer();
    setExam(null);
    setScore({ right: 0, total: 0 });
    patch({ mode: m, seed: seed, n: 1 });
  };

  const setDifficulty = (d: QuizDifficulty) => {
    clearAnswer();
    setExam(null);
    setScore({ right: 0, total: 0 });
    // a drill seed picked for the old level can ask about another rule at this one
    const nextSeed =
      mode === 'drill'
        ? drillSeedAt(
            seed,
            reverse,
            jurisdiction,
            progress,
            quizRule,
            drillDifficulty(jurisdiction, quizRule, d),
          )
        : seed;
    patch({ difficulty: d, seed: nextSeed, n: 1 });
  };
  const chosenName = intl.formatMessage({ id: `quiz.difficulty.${quizDifficulty}` });
  // a level that can't make the question (a drilled rule it never asks about)
  // asks at a harder one: say so, or the slider reads Easy over an Extreme question
  const difficultyName =
    question.difficulty !== quizDifficulty
      ? intl.formatMessage(
          { id: 'quiz.difficulty.askedAt' },
          {
            level: chosenName,
            asked: intl.formatMessage({ id: `quiz.difficulty.${question.difficulty}` }),
          },
        )
      : chosenName;

  const optionClass = (i: number, right: boolean = i === question.answerIndex) => {
    if (picked === null) return 'quiz-option';
    // an exam keeps the verdict back until the end
    if (mode === 'exam') return i === picked ? 'quiz-option selected' : 'quiz-option';
    if (right) return 'quiz-option right';
    if (i === picked) return 'quiz-option wrong';
    return 'quiz-option';
  };
  const judgeClass = (lawful: boolean) => {
    if (judgement === null) return 'quiz-option';
    if (mode === 'exam') return judgement === lawful ? 'quiz-option selected' : 'quiz-option';
    if (lawful === !unlawful) return 'quiz-option right';
    if (lawful === judgement) return 'quiz-option wrong';
    return 'quiz-option';
  };

  const wrong = result === false;
  // the meaning was asked and missed: compare the two rules
  const meaningMissed =
    wrong && picked !== null && (question.kind === 'forward' || (!unlawful && judgedRight));
  const rightCite = question.cite;
  const chosenCite =
    !meaningMissed || picked === null
      ? ''
      : question.kind === 'forward'
        ? citeOf(jurisdiction, question.options[picked].display)
        : reverseOptionCite(jurisdiction, question.options[picked].facts);

  const secondsLeft = exam ? Math.max(0, Math.ceil((exam.deadline - now) / 1000)) : EXAM_SECONDS;
  const clock = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const examRight = exam ? exam.log.filter(Boolean).length : 0;

  const share = () => {
    const href = window.location.href;
    // no clipboard (insecure origin) or a refused write: show the link instead
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(href))
      .then(
        () => setNote(intl.formatMessage({ id: 'quiz.share.copied' })),
        () => setNote(href),
      );
  };

  const showQuestion = mode !== 'exam' || (exam !== null && !examDone);

  return (
    <div>
      <div className="panel">
        <h2>
          <FormattedMessage id="quiz.title" />
        </h2>
        <div
          className="chips"
          role="radiogroup"
          aria-label={intl.formatMessage({ id: 'quiz.direction.label' })}
        >
          {([false, true] as const).map((r) => (
            <button
              key={String(r)}
              className={`chip${reverse === r ? ' active' : ''}`}
              role="radio"
              aria-checked={reverse === r}
              onClick={() => {
                clearAnswer();
                patch({ direction: r ? 'reverse' : 'forward' });
              }}
            >
              <FormattedMessage id={r ? 'quiz.reverse.name' : 'quiz.forward.name'} />
            </button>
          ))}
          {mode !== 'exam' && (
            <span style={{ marginLeft: 'auto', color: 'var(--dim)' }}>
              <FormattedMessage
                id="quiz.score"
                values={{ score: score.right, total: score.total }}
              />
            </span>
          )}
        </div>
        <div
          className="chips"
          role="radiogroup"
          aria-label={intl.formatMessage({ id: 'quiz.mode.label' })}
        >
          {QUIZ_MODES.map((m) => (
            <button
              key={m}
              className={`chip${mode === m ? ' active' : ''}`}
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
            >
              <FormattedMessage id={`quiz.mode.${m}`} />
            </button>
          ))}
          {mode === 'drill' && (
            <select
              value={quizRule}
              aria-label={intl.formatMessage({ id: 'quiz.rule.label' })}
              onChange={(e) => {
                clearAnswer();
                patch({
                  rule: e.target.value,
                  n: 1,
                  seed: nextDrillSeed(
                    seed,
                    reverse,
                    jurisdiction,
                    progress,
                    e.target.value,
                    askAt(e.target.value),
                  ),
                });
              }}
            >
              <option value="">{intl.formatMessage({ id: 'quiz.rule.all' })}</option>
              {rules.map((r) => (
                <option key={r} value={r}>
                  {intl.formatMessage({ id: 'quiz.rule.option' }, { rule: r })}
                </option>
              ))}
            </select>
          )}
          {mode !== 'drill' && (
            <BoatFilter
              mine={quiz.mine}
              onMine={(m) => {
                clearAnswer();
                patch({ mine: m, n: 1 });
              }}
            />
          )}
        </div>
        <div className="theta-control">
          <label htmlFor="quiz-difficulty">
            <FormattedMessage id="quiz.difficulty.label" />
          </label>
          <input
            id="quiz-difficulty"
            type="range"
            min={0}
            max={QUIZ_DIFFICULTIES.length - 1}
            step={1}
            value={QUIZ_DIFFICULTIES.indexOf(quizDifficulty)}
            onChange={(e) => setDifficulty(QUIZ_DIFFICULTIES[Number(e.target.value)])}
            aria-valuetext={difficultyName}
          />
          <span className="theta-readout theta-readout-short">{difficultyName}</span>
        </div>

        {mode === 'exam' && !exam && (
          <div>
            <p>
              <FormattedMessage
                id="quiz.exam.intro"
                values={{ count: EXAM_COUNT, minutes: EXAM_SECONDS / 60 }}
              />
            </p>
            <button className="mode-tab" onClick={startExam}>
              <FormattedMessage id="quiz.exam.start" />
            </button>
          </div>
        )}
        {mode === 'exam' && examDone && exam && (
          <div role="status">
            <p>
              <FormattedMessage
                id={exam.log.length >= EXAM_COUNT ? 'quiz.exam.done' : 'quiz.exam.timeUp'}
                values={{ score: examRight, total: EXAM_COUNT, answered: exam.log.length }}
              />
            </p>
            <button className="mode-tab" onClick={startExam}>
              <FormattedMessage id="quiz.exam.again" />
            </button>
          </div>
        )}
        {mode === 'exam' && exam && !examDone && (
          <p className="elim">
            <FormattedMessage
              id="quiz.exam.progress"
              values={{ n: quizIndex + 1, count: EXAM_COUNT, time: clock }}
            />
          </p>
        )}

        {showQuestion && question.kind === 'forward' && (
          <>
            <p>
              <FormattedMessage
                id="quiz.forward.prompt"
                values={{ scenario: describeFacts(intl, question.facts) }}
              />
            </p>
            <div className="quiz-options">
              {question.options.map((o, i) => (
                <button
                  key={i}
                  className={optionClass(i)}
                  onClick={() => answer(i)}
                  aria-pressed={picked === i}
                >
                  {/* one hull for every option: only the lights tell them
                      apart. The scene's words name the button, as the
                      picture does: the option's own facts would read the
                      answer out, since the right one's are the prompt's */}
                  <Scene
                    presentation="mini"
                    facts={o.facts}
                    lights={o.display.lights}
                    settings={{ view: 'profile', theta: 90 }}
                    hull={forwardHull(question)}
                  />
                </button>
              ))}
            </div>
          </>
        )}
        {showQuestion && question.kind === 'reverse' && (
          <>
            <p>
              <FormattedMessage
                id="quiz.judge.prompt"
                values={{
                  aspect: intl.formatMessage({
                    id: `aspect.${bearingLabel(question.theta)}`,
                  }),
                }}
              />
            </p>
            <Scene
              presentation="mini"
              facts={question.facts}
              lights={(unlawful?.shown ?? question.display).lights}
              settings={{ view: 'model', theta: question.theta }}
            />
            <div
              className="quiz-options"
              role="group"
              aria-label={intl.formatMessage({ id: 'quiz.judge.label' })}
            >
              {([true, false] as const).map((lawful) => (
                <button
                  key={String(lawful)}
                  className={judgeClass(lawful)}
                  onClick={() => judge(lawful)}
                  aria-pressed={judgement === lawful}
                >
                  <FormattedMessage id={lawful ? 'quiz.judge.lawful' : 'quiz.judge.unlawful'} />
                </button>
              ))}
            </div>
            {judgement !== null && (judgedRight || mode === 'exam') && (
              <>
                <p>
                  <FormattedMessage id={judgement ? 'quiz.judge.meaning' : 'quiz.judge.why'} />
                </p>
                <div className="quiz-options">
                  {judgement
                    ? question.options.map((o, i) => (
                        <button
                          key={i}
                          className={optionClass(i, !unlawful && i === question.answerIndex)}
                          onClick={() => answer(i)}
                          aria-pressed={picked === i}
                        >
                          <FormattedMessage
                            id="quiz.reverse.optionAspect"
                            values={{
                              label: describeFacts(intl, o.facts),
                              aspect: intl.formatMessage({
                                id: `aspect.${bearingLabel(o.theta)}`,
                              }),
                            }}
                          />
                        </button>
                      ))
                    : UNLAWFUL_KINDS.map((k, i) => (
                        <button
                          key={k}
                          className={optionClass(i, !!unlawful?.mends.includes(k))}
                          onClick={() => answer(i)}
                          aria-pressed={picked === i}
                        >
                          <FormattedMessage id={`unlawful.kind.${k}`} />
                        </button>
                      ))}
                </div>
              </>
            )}
          </>
        )}

        {showQuestion && answered && mode !== 'exam' && (
          <p
            className={`quiz-feedback ${wrong ? 'no' : 'ok'}`}
            role="status"
          >
            <FormattedMessage
              id={wrong ? 'quiz.incorrect' : 'quiz.correct'}
              values={{ cite: rightCite }}
            />
          </p>
        )}
        {showQuestion && answered && mode !== 'exam' && unlawful && question.kind === 'reverse' && (
          <UnlawfulReveal
            unlawful={unlawful}
            facts={question.facts}
            display={question.display}
            theta={question.theta}
            whyAsked={judgement === false}
          />
        )}
        {showQuestion && answered && mode !== 'exam' && !unlawful && judgement === false && (
          <div>
            <p>
              <FormattedMessage
                id="quiz.lawful.verdict"
                values={{ facts: describeFacts(intl, question.facts) }}
              />
            </p>
            <CitePanel cite={rightCite} jurisdiction={jurisdiction} />
          </div>
        )}
        {showQuestion && answered && mode !== 'exam' && meaningMissed && (
          <div className="quiz-why">
            <div>
              <h3>
                <FormattedMessage id="quiz.why.right" values={{ cite: rightCite }} />
              </h3>
              <CitePanel cite={rightCite} jurisdiction={jurisdiction} />
            </div>
            <div>
              <h3>
                <FormattedMessage id="quiz.why.chosen" values={{ cite: chosenCite }} />
              </h3>
              <CitePanel cite={chosenCite} jurisdiction={jurisdiction} />
            </div>
          </div>
        )}
        {showQuestion && answered && mode !== 'exam' && (
          <p className="elim">
            <FormattedMessage
              id={unlawful ? 'quiz.unlawful.explain' : 'quiz.explain'}
              values={{
                ids:
                  question.kind === 'forward'
                    ? question.correct.entries.join(', ')
                    : question.display.entries.join(', '),
              }}
            />
          </p>
        )}
        {showQuestion && (
          <div className="chips">
            <button
              className="mode-tab"
              onClick={next}
              disabled={mode === 'exam' && !answered}
            >
              <FormattedMessage id="quiz.next" />
            </button>
            {mode !== 'exam' && (
              <button className="chip" onClick={share}>
                <FormattedMessage id="quiz.share" />
              </button>
            )}
            {note && <span className="elim">{note}</span>}
          </div>
        )}
      </div>
      <div className="panel">
        <ProgressPanel
          progress={progress}
          onImport={(p, count) => {
            if (!p) {
              setNote(intl.formatMessage({ id: 'quiz.progress.bad' }));
              return;
            }
            const merged = mergeProgress(progress, p);
            saveProgress(merged);
            setProgress(merged);
            setNote(intl.formatMessage({ id: 'quiz.progress.imported' }, { count }));
          }}
        />
      </div>
    </div>
  );
}
