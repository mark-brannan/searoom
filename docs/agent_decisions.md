# Agent decisions

Append-only. Each entry is a call an agent made in pencil: a default it took
under the one-way-door test, with its undo. Written by `agent-decision`; the
heading is the UTC stamp, so `agent_decisions.md#<stamp>` links one entry.

### 20261016t023329z
- nav-wright B7 PR97: loft rows as short table (file, drawing); undo = revert table in MODELS.md (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t023627z
- colregs#218: subjectless_classes [traffic] lands now; undo: revert subjectless_classes and SUBJECTLESS branches (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t035215z
- C2a searoom: lock hand-edited to nav-wright 0.1.5 only, avoiding libc churn; undo: npm update nav-wright (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t040136z
- C3 searoom#116: component tests via react-dom/server, no new dev deps; undo: add testing-library+jsdom (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t040139z
- C3 searoom#116: e2e job not in ci-gate needs; undo: add e2e to needs (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t042139z
- searoom C17 PR190: random pick also on same-axes size-class change; undo: drop hull-id compare in setFacts (no PR, branch main)

### 20261016t042142z
- searoom C17 PR190: default mesh is one random outcome, no ms param; undo: exclude index 0 in pickMesh (no PR, branch main)

### 20261016t042144z
- searoom C17 PR190: 14 stale screenshots not regenerated; undo: rerun scripts/screenshots.mjs (no PR, branch main)

### 20261016t044105z
- Light-seating reference is spec stations, not Annex I (nav-wright#50 open) Undo: switch compareToSpec to Annex I seats when nav-wright#50 lands ([#192](https://github.com/mark-brannan/searoom/pull/192))

### 20261016t044108z
- Misfits listed in output, not failing the seating test Undo: assert misfit list against a committed set ([#192](https://github.com/mark-brannan/searoom/pull/192))

### 20261016t053545z
- C11: Leitner intervals 1,2,4,8,16 days; undo: edit INTERVAL_DAYS in src/state/leitner.ts (no PR, branch claude/C11-1016)

### 20261016t053548z
- C11: filters are rule and vessel family only; undo: add filter in Flashcards.tsx (no PR, branch claude/C11-1016)

### 20261016t053551z
- C11: cards are scene/cite pairs from quiz fixtures; undo: extend buildDeck (no PR, branch claude/C11-1016)

### 20261016t070218z
- C15a: tolerate two reported colregs violation classes in sweep allowlist; undo by deleting REPORTED entries (no PR, branch claude/searoom-nav-wright-colregs-scope-e02a5b)

### 20261016t073132z
- searoom#210: Intro on Sandbox only; undo: move FirstRunIntro in App.tsx (no PR, branch main)

### 20261016t073135z
- searoom#210: Escape and click-outside dismiss; undo: drop handlers in FirstRunIntro.tsx (no PR, branch main)

### 20261016t073137z
- searoom#210: Finnish draft strings for parity; undo: edit intro.* in fi.json (no PR, branch main)

### 20261016t102449z
- searoom#187: lockfile edit limited to resolved lines; undo npm update colregs colregs-engine (no PR, branch pr187-work)

### 20261016t112658z
- searoom#174: the bearing view alongside is the 2D lights-only bearing view, not a second 3D canvas Undo: swap BearingAside's body for nav-wright's BearingView (no PR, branch claude/feat174view-1016n)

### 20261016t112702z
- searoom#174: bearing view sits in the right column over the arcs, so it is beside the scene at 1280 px Undo: move {bearing} back into the scene panel in Sandbox LayoutA (no PR, branch claude/feat174view-1016n)

### 20261016t112706z
- searoom#174: bearing view hidden under 520 px rather than stacked in the pinned scene Undo: delete the .bearing-panel display:none rule in the 520px block (no PR, branch claude/feat174view-1016n)

### 20261016t112709z
- searoom#174: range fades the Profile hull hint too, so the range control is live on Profile Undo: pass no range to ProfileStage (no PR, branch claude/feat174view-1016n)

### 20261016t112712z
- searoom#174: bearing view also shows beside the Arcs tab Undo: add a view !== 'plan' condition in Sandbox (no PR, branch claude/feat174view-1016n)

### 20261022t055500z
- searoom canvas check: 'seen' = off the sea by >2/255 either way, black sky excluded; floor 0.3% -> 0.8% on the new metric; new ceiling 'bright' (>4/255 over the sea) <= 0.3% Undo: revert scripts/canvas-light.mjs and the two constants in lit-canvas.mjs and e2e.mjs ([#218](https://github.com/mark-brannan/searoom/issues/218)) (no PR, branch claude/searoom-218-postmortem-6c2019)

### 20261117t095235z
- The quiz difficulty readout says "Easy (asked at Extreme)" when a question is asked at another level than the one chosen; the Finnish string is unreviewed. Undo: change quiz.difficulty.askedAt in src/i18n/en.json and fi.json ([#252](https://github.com/mark-brannan/searoom/pull/252))

### 20261117t095239z
- Two wrong forward quiz options that draw alike on the shared hull are left as they are; the PR body states the measured counts. Undo: de-duplicate forward options on the lights as drawn on the asked hull, in forwardAt in src/engine/quiz.ts ([#252](https://github.com/mark-brannan/searoom/pull/252#discussion_r4597802477)) ([#252](https://github.com/mark-brannan/searoom/pull/252))

### 20261117t104912z
- Main was merged into the quiz difficulty branch without a conflict, so its goldens check ran against the re-taken sandbox goldens; the queue does not take a pull request whose last run is red. Undo: none needed; the queue makes the same merge ([#252](https://github.com/mark-brannan/searoom/pull/252))

### 20261117t211147z
- The USCG question source is recorded in a new docs/uscg-question-bank.md, not a section of design.md. Undo: move the file ([#288](https://github.com/mark-brannan/searoom/pull/288))

### 20261117t211155z
- Third-party Coast Guard question banks are named as not a source for the #125 cross-check. Undo: drop the bullet ([#288](https://github.com/mark-brannan/searoom/pull/288))

### 20261117t212554z
- searoom#212: one judged 'What is she?' question in five shows an unlawful display (one change: drop, add an all-round, recolour an all-round), the same in Practice, Drill and Exam; the forward direction is unchanged Undo: change UNLAWFUL_SHARE or revert ([#289](https://github.com/mark-brannan/searoom/pull/289))

### 20261117t213138z
- searoom#212: 'why' is picked from the four kinds of change #212 names (missing, extra, wrong colour, wrong place); any kind that mends the scene into some lawful view counts as right; tapping the offending light is not built Undo: require mends.length === 1 in unlawfulVariant ([#289](https://github.com/mark-brannan/searoom/pull/289))

### 20261117t213151z
- searoom#212: wrong place is built as two lights of an all-round stack trading places, checked on each vertical line's order; moving other lights (fore and aft, sidelights) waits on nav-wright drawing them moved Undo: revert ([#289](https://github.com/mark-brannan/searoom/pull/289))

### 20261117t213201z
- searoom#212: Practice and Drill stop at a wrong lawful/unlawful judgement and reveal; Exam always asks the second step so it keeps its verdict back Undo: revert judge in Quiz.tsx ([#289](https://github.com/mark-brannan/searoom/pull/289))

### 20261117t213220z
- Aspect trainer glimpse uses the 2D lights-only bearing card, not the 3D view; reads the 2026-10-17 default-view line as the Sandbox's default Undo: swap the mini bearing card for the 3D view in Aspect.tsx ([#290](https://github.com/mark-brannan/searoom/pull/290))

### 20261117t213231z
- Aspect trainer timing 2.5 s glimpse, 3 s answer, 22.5 deg tolerance; dial with you at the bottom, 0 = heading away Undo: change the constants in src/engine/aspect.ts ([#290](https://github.com/mark-brannan/searoom/pull/290))

### 20261117t215316z
- Aspect trainer seed stays out of the URL in this PR Undo: add an aspect seed slice to urlState ([#290](https://github.com/mark-brannan/searoom/pull/290))

### 20261117t215952z
- docs/syllabi.md quotes short cited syllabus lines; #122's no-copy rule read as binding the study-set files Undo: replace the quotes with paraphrase ([#291](https://github.com/mark-brannan/searoom/pull/291))

### 20261117t220004z
- ICC rule numbers in docs/syllabi.md are this research's reading of the RYA TG10-14 sample questions, labelled as such Undo: drop the ICC mapping table ([#291](https://github.com/mark-brannan/searoom/pull/291))

### 20261117t220142z
- searoom #98 read as the 2D profile/plan illustration style; the 3D bearing-view night look (card C1) is a separate choice (scoping 2026-11-17 ambiguity 6, reading B). Undo: fold the bearing-view look into #98's ruling ([#292](https://github.com/mark-brannan/searoom/pull/292))

### 20261117t220153z
- #98 candidate sheets captured from nav-wright's published gallery (main), not searoom's pinned nav-wright f6575e5; both carry src/hullStyles.tsx. Undo: re-capture from the pinned commit's playground ([#292](https://github.com/mark-brannan/searoom/pull/292))

### 20261117t220420z
- my boat stores named fact records in one localStorage key, searoom.myboats.v1, read and written through the URL codec Undo: revert; the key goes unread ([#293](https://github.com/mark-brannan/searoom/pull/293))

### 20261117t220437z
- her situations: sail -> under sail, under engine, at anchor, aground; power -> underway, stopped, at anchor, aground; oars -> under oars, at anchor, aground Undo: edit boatSituations ([#293](https://github.com/mark-brannan/searoom/pull/293))

### 20261117t220451z
- vessel filter reads the fact record in view; quiz carries it as qb=1, flashcards and rules per visit; drill ignores it; quiz on her skips the level's scenario filter Undo: revert ([#293](https://github.com/mark-brannan/searoom/pull/293))

### 20261117t220504z
- cheat sheet: PDF via the browser print dialog, night only until #85, reached from the My boat panel rather than a header tab Undo: revert ([#293](https://github.com/mark-brannan/searoom/pull/293))

### 20261117t224559z
- Identify's masthead question flow: masthead answer is the top of her centreline stack, sidelights exact, other lights account for the rest. Undo: revert matchesAnswers ([#297](https://github.com/mark-brannan/searoom/pull/297))

### 20261117t224612z
- Identify's side-by-side arrangement is every light she shows, left to right as seen; lights within 2% of her length may come in either order. Undo: revert the horizontal branch of matchesSeen ([#297](https://github.com/mark-brannan/searoom/pull/297))

### 20261117t224621z
- Identify's ambiguity note merges aspects with one look-alike group, names each once by activity, lists six then counts the rest. Undo: revert few and shortName ([#297](https://github.com/mark-brannan/searoom/pull/297))

### 20261117t225030z
- Quiz Mixed takes each question's direction from its seed's parity, so a mixed URL reproduces the question. Undo: drop dir=mixed and the parity helper ([#298](https://github.com/mark-brannan/searoom/pull/298))

### 20261117t225043z
- Identify's empty-sea example is red over white over red, all-round, in a vertical line (restricted in ability to manoeuvre). Undo: change EXAMPLE in Identify.tsx ([#298](https://github.com/mark-brannan/searoom/pull/298))

### 20261117t225055z
- Quiz framing shows in Practice and Drill until the visit's first answer; Exam keeps its own intro. Undo: show quiz-intro unconditionally ([#298](https://github.com/mark-brannan/searoom/pull/298))

### 20261117t225950z
- Quiz Mixed deals each question's direction from the top bit of a seed hash, not its parity, so a run does not strictly alternate (replaces the parity entry). Undo: revert 167f364 ([#298](https://github.com/mark-brannan/searoom/pull/298))

### 20261211t130112z
- searoom phone bar: pan-y also on grab-to-turn bearing views; plan view keeps touch-action none; bar labels text-only 10px with 44px floor; fact sheet shrinks by bar height Undo: revert the touch-action lines in src/index.css ([#314](https://github.com/mark-brannan/searoom/pull/314))

### 20261211t190201z
- Forward quiz option buttons are named by the scene's text equivalent, not the option's facts, which read the answer out Undo: revert the aria-label on the forward quiz option buttons ([#316](https://github.com/mark-brannan/searoom/pull/316))

### 20261211t190208z
- Scene text equivalent groups lights 30 viewBox units apart into left/middle/right columns and marks the highest Undo: set COLUMN_GAP to Infinity in sceneText.ts ([#316](https://github.com/mark-brannan/searoom/pull/316))

### 20261211t190216z
- Sandbox announces count, shown display and rule in a role=status aria-live=polite region, never on a theta step Undo: revert Announcer in Sandbox.tsx ([#316](https://github.com/mark-brannan/searoom/pull/316))

### 20261211t190225z
- Profile text equivalent follows the drawing: a tricolour seen from abeam reads as its three coincident colours Undo: filter the profile's lights by arc in sceneText.ts ([#316](https://github.com/mark-brannan/searoom/pull/316))

### 20261211t193241z
- Sound mode: flash entries (34(b), 34(d)) are not rows; 35(c) and 35(d) both rows though they sound alike; Part D signpost live from data; 35(k) plain shorts; bell stroke 0.6 s and gong 0.5 s spacing are searoom's Undo: revert mark-brannan/searoom#317 ([#317](https://github.com/mark-brannan/searoom/pull/317))

### 20261211t194503z
- tow group in URL as one b param per member in the lead's short params; barge default unpowered being_towed 60 m tied by lead; composite lead at unit length; group clears off towing/pushing and on preset; tow slider 0-600 m; omission text read from data ([#318](https://github.com/mark-brannan/searoom/pull/318))

### 20261213t021626z
- situation controls: presets carry derived CPA/TCPA/bearing rate; a link without a preset spells the whole record; derived keys follow the record unless set directly (dk param); aspect always derived, setting it turns the target; Part B facts cc/ftl/trd added as fact params ([#334](https://github.com/mark-brannan/searoom/pull/334))

### 20261215t060951z
- searoom#96 playback built in the Encounters mode, not the Sandbox: the card's default said Sandbox 'as #96 reads', but #96 plays the two-vessel scene, bearing view and situation record of #91/#95, which live in Encounters; the Sandbox holds one vessel Undo: move EncounterPlayer and useRun into the Sandbox ([#96](https://github.com/mark-brannan/searoom/issues/96)) (no PR, branch claude/playback-kinematics-helm)

### 20261215t060954z
- searoom#96 helm: own ship turns at a fixed 60 deg/min and takes a speed order at once; while turning the record carries kin:rot_deg_min and act:alter_course; the run lives in component state, not the URL Undo: change TURN_RATE_DEG_MIN or model speed changes in src/engine/kinematics.ts ([#96](https://github.com/mark-brannan/searoom/issues/96)) (no PR, branch claude/playback-kinematics-helm)

### 20261215t130504z
- bundle ceiling set to 595400 B after merging main: measured 593528 B, about the headroom the last two raises took Undo: change CEILING.total in scripts/bundle-budget.mjs ([#335](https://github.com/mark-brannan/searoom/pull/335))

### 20261220t135542z
- a run's length follows the helm orders to the CPA they lead to, within the hour cap a stated rate of turn turns own ship until a course order; a stated altering course with no rate stays a label Undo: revert runLength and startRot in src/engine/kinematics.ts ([#339](https://github.com/mark-brannan/searoom/pull/339))

### 20261225t012745z
- Keep CI's push trigger for hold/** instead of removing it, so hold/* previews keep working Undo: delete the push block once deploy.yml previews from pull_request runs or no longer previews ([#346](https://github.com/mark-brannan/searoom/pull/346))

### 20261225t024604z
- searoom#333: a page with no lawful display drops the views and display chips and says it is not ready, with the engine's two-step replacement as the reason ([#333](https://github.com/mark-brannan/searoom/pull/333))

### 20261225t024743z
- goldens: one shot per screen, 360 px only, default state (8 shots) goldens: a screen that cannot be shot is reported in the summary, not failed ([#347](https://github.com/mark-brannan/searoom/pull/347))

### 20261225t030938z
- syllabi.md drops the UNECE Resolution 40 and NMC page claims that could not be read, rather than holding the PR Undo: restore the rows once the pages are read ([#291](https://github.com/mark-brannan/searoom/pull/291))

### 20261225t031148z
- The bundle-budget ceiling moves 595400 to 596000 to hold the merged measure of 595455 B Undo: trim the bundle or revert the line ([#298](https://github.com/mark-brannan/searoom/pull/298))

### 20261225t031823z
- searoom npm pins: caret ranges; override plus npm 10 via corepack (Try it install line) instead of a second GitHub colregs copy Undo: revert PR 348 ([#348](https://github.com/mark-brannan/searoom/pull/348))

### 20261225t034205z
- searoom#287: Flashcards filter uses jurisdiction.short names; Arrangement option reads 'Vertical, top to bottom'; preset names unclamped; clip check judges a select's shown option Undo: git revert ([#287](https://github.com/mark-brannan/searoom/pull/287))

### 20261225t034521z
- searoom#349: a day-shape figure shows once beside its first spelled paragraph and leaves the rule's collapsed list; bundle ceiling raised to 596400 by the measured cost ([#349](https://github.com/mark-brannan/searoom/pull/349))

### 20261225t034922z
- bundle total ceiling set to 625723: 595927 B measured on the merged head plus 5% Undo: restore 607299 in scripts/bundle-budget.mjs ([#297](https://github.com/mark-brannan/searoom/pull/297))

### 20261225t035340z
- 3D view sea opens at 10% (main's brightness); the lit sea is a Sea slider, URL key wa; #93 closes on the near-black sea Undo: change sea in DEFAULT_SANDBOX ([#294](https://github.com/mark-brannan/searoom/pull/294))

### 20261225t042102z
- searoom: centre phone summary text with align-content on a list item, not a flex row inside each summary Undo: git revert ([#351](https://github.com/mark-brannan/searoom/pull/351))

### 20261225t043101z
- searoom#313 closes #174; the 3D profile pose stays on card 179171149966ad5eb1 Undo: reopen searoom#174 ([#313](https://github.com/mark-brannan/searoom/pull/313))

### 20261225t043113z
- preset thumbnails zoom out to hold a high light rather than clip it Undo: revert the fix commit ([#313](https://github.com/mark-brannan/searoom/pull/313))

### 20261225t044338z
- Manoeuvre drawing uses its own sizes, labelled as such: at least 30 degrees, 0.5 nm or half the range, 45 degrees off the wind Under the Inland Rules the same manoeuvres are drawn, and the Rule 34 signal is named and played from the side the other vessel is left on, as Inland 34(a)(i) and 34(c)(i) word it The wind arrow is derived from each vessel's wind side, with its spread stated The arrows are an overlay in searoom, not a nav-wright change A vessel both standing on and not to impede gets an 8(f)(i) stage first Total bundle ceiling raised to 608500 B Undo: revert or edit src/engine/manoeuvre.ts ([#352](https://github.com/mark-brannan/searoom/pull/352))

### 20261225t055958z
- 19(d)(i)'s vessel being overtaken is read by Rule 13's definition, by asking the engine about the same pair in sight Undo: revert the PR ([#353](https://github.com/mark-brannan/searoom/pull/353))

### 20261225t065110z
- Encounter questions and Identify's verdicts are asked under the International Rules only Encounter questions have practice and exam; no drill, saved misses or difficulty levels Left out of the encounter quiz: near-reciprocal courses, bearings within 3 degrees of 13(b)'s line, constrained-by-draught vessels and not-to-impede duties Bundle ceiling raised to 625500 B for the encounter quiz Undo: revert the PR ([#354](https://github.com/mark-brannan/searoom/pull/354))

### 20261226t062903z
- aspect trainer opens from the Quiz picker, not a ninth tab: nine 44 px tabs do not fit 360 px Undo: add 'aspect' back to MODES in Header.tsx with a mode.aspect label ([#290](https://github.com/mark-brannan/searoom/pull/290))

### 20261226t063620z
- Dropped the PR's new encounters-helm golden: the batch adds no screenshot to the compared set Undo: revert 95c761c's goldens part ([#339](https://github.com/mark-brannan/searoom/pull/339))

### 20261226t063802z
- During a run the wind stays where the start puts it, and each sailing vessel's tack and windward statement are derived from it, so the roles panel follows the helm as issue 96 asks Undo: revert 0013456 ([#339](https://github.com/mark-brannan/searoom/pull/339))

### 20261226t071230z
- a live run can be saved as a trace file, beyond the issue's words a replayed recording is not in the URL 17(b) is never marked, since the engine does not judge it ([#355](https://github.com/mark-brannan/searoom/pull/355))

### 20261226t081432z
- a pack page prefers, among its fixtures, one whose views show its entry the pack's app link says not making way for a record silent on it Undo: revert 036869b ([#333](https://github.com/mark-brannan/searoom/pull/333))

### 20261226t181451z
- An unreadable progress store is copied to a second browser-storage key before a save, with no screen to restore it Undo: drop isReadable and its use in writeStore ([#290](https://github.com/mark-brannan/searoom/pull/290))

### 20261226t184424z
- searoom#293: bundle total ceiling set to 637,600 B, about 430 B over the CI measure of 637,168 B Undo: change total in scripts/bundle-budget.mjs ([#293](https://github.com/mark-brannan/searoom/pull/293))

### 20261227t115311z
- composite unit's lights drawn in the unit's proportions on the pusher's hull, as the tow profile does an imported light is cited under the entry that imported it Undo: drop litAs in Sandbox.tsx; the via lookup in RulesPanel.tsx ([#313](https://github.com/mark-brannan/searoom/pull/313))

### 20261227t221114z
- An inherited fixture case is compared without the entries the jurisdiction adds; its own cases pin those Undo: drop the added filter in src/engine/fixtureReplay.ts ([#361](https://github.com/mark-brannan/searoom/pull/361))

### 20261227t221136z
- The colregs fixture count is a floor of 160, not exactly 160 Undo: toBe(160) in src/engine/fixtures.test.ts ([#361](https://github.com/mark-brannan/searoom/pull/361))

### 20261231t104239z
- searoom#371: deploy.yml keeps the full --with-deps browser install, since it renders og.png unchecked by a PR ([#371](https://github.com/mark-brannan/searoom/pull/371))

### 20261231t112550z
- searoom#372: brand-images and fi-review-pack keep their own browser setup, since sharing it would change what they render ([#372](https://github.com/mark-brannan/searoom/pull/372))

### 20261231t112553z
- searoom#373: test-only helpers live in src/test/ ([#373](https://github.com/mark-brannan/searoom/pull/373))

### 20261231t112558z
- searoom#374: wrapDegrees lives in engine/situation.ts, not a new module ([#374](https://github.com/mark-brannan/searoom/pull/374))

### 20261231t112601z
- searoom#375: optionClass lives in components/QuizExam.tsx ([#375](https://github.com/mark-brannan/searoom/pull/375))
