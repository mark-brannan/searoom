# Working conventions — searoom

This is a visual webapp. A diff without something to look at isn't a
finished turn.

- **Whenever you change anything rendered** (components, scenes, styles,
  the 3D model), leave a dev or preview server running and tell the user
  the URL and the worktree path it's serving from — see
  [README.md](README.md#running-this-project) for the commands. Don't just
  report the change; give them something to look at.
- This is enforced by a Stop hook, `.claude/hooks/preview-gate.sh`: when
  the branch touches rendered files and nothing is serving this worktree,
  it starts `npm run dev` on a free port and blocks the turn once with the
  URL, so you have to relay it. Pid, port and log sit in `.claude/preview/`
  (gitignored, one per worktree). `sh .claude/hooks/preview-gate.test.sh`
  runs its tests.
- **Every PR touching rendered files carries a `## Try it` block**: one
  paste that serves that PR's head from its own worktree, no edits needed.
  `npm run try-it -- <pr>` prints it from `.github/show-dont-tell.yml`; the
  shared show-dont-tell check is red without it, and the Stop hook reminds
  you when the branch has a PR.

## Stage: pre-consumer

Private and unpublished. Zero users — not few, none. This is the freest repo in
the family and should be treated that way. Until Solace says otherwise that is a
fact, not an estimate, and not an agent's to re-evaluate. The family stanza in
colregs `AGENTS.md` is the long form; this is what it means here.

**Breaking changes need no ceremony.** Rip out a screen, change the data flow,
drop a feature, restructure the routes or the state, take a dependency bump that
forces a rewrite — no migration path, no feature flag, no fallback kept alive, no
paragraph weighing who might be hurt. Nobody is running this. `git revert` is the
migration path.

**Stub as the safe default.** A screen named in `docs/design.md` gets a route and
a placeholder the same day. An empty view that exists beats a finished view that
doesn't.

**Where the rigour goes instead.** That what the user is shown is *right* — the
advisory, the lights, the model. Everything around it is disposable.

**Goldens are not Solace's to look at** until the visual look settles, which is
far off ([decisions](docs/decisions.md), 2026-12-09). They will move often. A
moved golden is the author's and the reviewer's to settle: a light or an
advisory that changed is checked against the change that explains it, and either
matches or is a finding they work. A golden reaches Solace only inside a
judgment call it surfaces, never on its own account: not under a review
summary's Look at heading, not as a question, not as a card.

**The goldens opt-out is not a picture opt-out.** The goldens rule covers the golden
files and their diffs, nothing else. Every PR that touches rendered files
still shows Solace what changed, for approval: a picture or a preview URL in
its body and its `## Try it` block, as the show-dont-tell check asks
([decisions](docs/decisions.md), 2026-12-11). An unchanged golden, or one no
one reviews, excuses neither.

**The store release is not today.** App-store obligations, privacy text, pricing,
liability wording and the rest of the open rulings are real but far off, and none
of them licenses caution in the code now. An agent that finds itself designing for
a launch that has not been scheduled is designing for nobody. No disclaimers, no
"may change", no option closed on risk grounds — those are Solace's calls; write
the card.
