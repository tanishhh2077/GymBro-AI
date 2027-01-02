# Product and development decisions

Updated: 2027-01-01 (America/Chicago).

The [original brief](PRODUCT_BRIEF.md) is preserved as received. The decisions below capture explicit conversation clarifications; they are not inferred from the existing prototype. The user confirmed the revised direction with "clear" on 2026-11-02.

## Read this first: direction since 2026-12-23

The user reworked the product in design sessions from 2026-12-23 to 2026-12-26.
The new entries are at the end of this file, D-072 to D-079, with open questions
in D-080 and the first code changes in D-081 to D-105. Where an older entry or another document disagrees, the
later date wins. **Most of this is decided, not built:** apart from the names
and clean-up (D-082), storage and sign-up (D-083), the lifting flow (D-084), the
app opening and setup (D-085), the phone Home (D-086), Apple Health (D-092), sleep debt and energy (D-094), the
first version of Mitra (D-093), the laptop Home (D-096), the squat, deadlift and bench press replays (D-097, D-106), Build your body (D-098) and the
basic sore spots, life, desk and past self (D-099), the code still has the earlier screens and behavior.

- An overall health app for everyone, on phone and web, free to use. One AI
  coach covers lifting, video form check, cardio and sleep.
- The app is named **Sorma** (D-087) and the coach **Mitra** (D-082). The app id, stored
  data and file formats keep the earlier name; `vega/` keeps its own until Mitra
  replaces it.
- Form check will give takeaways, but only once they are shown to be accurate.
- Ask the user before every merge.

| Older decision | Replaced by |
| --- | --- |
| D-010 (2026-11-02): the name is GymBro AI | D-072 (2026-12-26): it is Narova; D-087 (2026-12-31): it is Sorma |
| D-065 (2026-11-16): ships only as phone apps | D-072 (2026-12-23): phone and website |
| D-065: the user picks the exercise; no rep counts or technique tips | D-077 (2026-12-25): the app names it, counts and gives a takeaway, once accurate |
| D-031 and Q8 (2026-11-04), D-044 (2026-11-06): guest use, optional account | D-074 (2026-12-25) and D-083: sign-up first, automatic sync |
| D-032 (2026-11-04) and the body log's sync: body entries sync with workouts | D-083 (2026-12-27): body data stays on the device |
| D-071 (2026-12-11): separate Vega account and data, no gym records sent | D-074 (2026-12-23): one account, one set of data |
| D-071: optional, endurance only, no chat or weekly plans | D-073 (2026-12-25 and 26): the main coach, for everything |
| Q4 (2026-11-04): equal Start and Analyze buttons on Home | D-075 (2026-12-25) and D-086: new phone Home; D-096: the laptop Home |
| D-058 and Q39 (2026-11-07): three-screen intro | D-075 and D-078: first-time setup and a landing page |
| D-058 and Q38: test rep counting on the user's own videos | D-077 (2026-12-26): internet videos are fine |
| DESIGN.md (2026-12-12): chalk and iron | D-078 (2026-12-26): black with ivory light |
| D-042 and Q11: System, Light and Dark | D-104 (2027-01-02): one black and ivory look |
| D-018 and D-019 (2026-11-03): merge once checks pass | D-079 (2026-12-23): ask the user first |

## Accepted direction

### D-001: Narrow the initial supported workflow

- One uploaded side-view barbell back-squat video, one lifter, standardized recording guidance.
- First milestone: real pose estimation and a synchronized landmark overlay, input validation, basic failure handling, run instructions, and practical automated verification.
- Rep detection, phases, movement measurements, evidence-backed findings, saved sessions, and comparison follow incrementally.
- Existing deadlift/bench/multiple-view choices and unvalidated claims are legacy prototype behavior. Their existence does not broaden the approved MVP.

### D-002: Evidence and uncertainty are product requirements

- Findings must be traceable to observations, measurements, and video time. Decline unsupported conclusions.
- No invented metrics, arbitrary numeric form scores, LLM-invented technique feedback, medical claims, or claims of verified 3D biomechanics.
- Pose coverage and model visibility have narrower meanings than accuracy or movement quality.
- This supersedes legacy required score fields and comments that imply view-invariant measured biomechanics. Those types remain unchanged until an approved implementation task revises them. (D-028 removed them on 2026-11-04.)

### D-003: On-device processing for the first milestone

- Reuse the existing browser pipeline as the initial implementation baseline.
- Measure actual behavior on a real phone before adding a video-processing backend.
- A backend remains an option if demonstrated device limitations or another concrete product requirement justify uploads and operational costs.
- The brief's Python/FastAPI/NumPy preference remains relevant for later analysis experiments, evaluation, or services; it does not require a server in milestone one.
- Centralized deployment can control versions; it does not establish measurement validity or eliminate decoder/runtime differences.
- Saved analysis data and raw-video upload are separate decisions. No video upload or retention policy has been approved.

### D-004: Installed mobile app is the intended release direction

- Keep the browser implementation useful for early validation; do not build a second polished public frontend as part of the first milestone.
- Capacitor is the first candidate for a small mobile prototype because it can reuse the React application. Its video, overlay, device-integration, and performance behavior must be tested before treating the approach as production-ready.
- A React Native rewrite is deferred, not ruled out. An installed-app target does not determine processing location.
- No Android/iOS project has been scaffolded. Initial test platform, available devices, distribution tooling, and release requirements remain to be established before mobile implementation.

### D-005: Elephant-Goldfish specification review

- Elephant has broad context and writes a bounded `spec.md`.
- A fresh Goldfish receives the original approved brief, accepted amendments, specification, and relevant read-only repository access. It receives no Elephant conversation or argument defending the design.
- Goldfish assesses fidelity, ambiguity, consistency, and implementability. A specification alone cannot prove fidelity to an unseen request.
- Use this for consequential specifications and architectural changes; routine wording edits do not require another full cycle.
- A favorable review is not scientific validation, implementation approval, or evidence that code works.

### D-006: Independent judgment and implementation review

- Agreement and criticism both need reasons. Treat reviewer feedback and the author's assumptions skeptically and fairly.
- After code implementation, use a fresh critical reviewer with concrete evidence-based findings. No hostility, invented issues, or required finding count.
- Resolve acceptance-blocking findings before completion; record fixes, reasoned disagreements, and verification limits.

### D-007: Teaching and documentation-stage authorization

- Before each meaningful step: explain what, why, and the obvious alternative; ask "Is this clear?" and wait. An explicit task-specific request can authorize a larger step.
- The initial documentation-stage approval covered project documentation, scoped instructions, a proposed first-milestone specification, and its independent review.
- That approval did not authorize implementing milestone one, adding dependencies, moving inference to a server, scaffolding mobile apps, or creating persistence.
- No commit attribution trailers of any kind.

### D-008: Reproducible environment verification

- On 2026-11-02 the user confirmed the next step: verify the declared development environment before feature work.
- Use a temporary clean copy to install the existing locked dependencies and check install/build/lint/dev behavior without replacing the working repository's `node_modules` or altering source.
- Record actual failures and verification limits. A failing check is not permission to expand scope silently; explain the proposed tooling repair at the next understanding checkpoint.
- This step does not authorize new dependencies, feature implementation, a test-framework setup, backend work, or mobile scaffolding.

### D-009: Restore declared lint tooling

- On 2026-11-02 the user confirmed adding the six missing lint tools as development dependencies, updating the lockfile, and checking a clean install, lint, and build.
- Use the maintained ESLint 10 line with compatible JavaScript, TypeScript, React Hooks, React Refresh, and browser-globals packages. The verified Node 20.20.2 baseline meets their engine requirements. This does not establish support for older Node versions.
- Retain existing lint configuration/rules and application code. Report any source findings separately before changing code; do not disable a rule merely to obtain a passing result.
- The repair adds only development tooling. Existing dependency specifications and existing locked package records remain unchanged.
- Tooling support/reference: [ESLint version support](https://eslint.org/version-support/), [Node requirements](https://eslint.org/docs/latest/use/getting-started#prerequisites), and [typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/).

### D-010: Current product identity

> **Replaced** (2026-12-26): the app is named Sorma. See D-072, D-082 and D-087.

- On 2026-11-02 the user changed the app name to **Gym Bro AI** and confirmed applying the rename to app branding, package metadata, and current project instructions.
- The user subsequently corrected the display spacing to **GymBro AI**. Current display name and brand: **GymBro AI**. Technical package name remains `gym-bro-ai`.
- This supersedes the **Spotter AI / spotter.** identity in the original brief. The existing tagline, **Your second set of eyes.**, remains unchanged.
- Preserve the original user-supplied brief and completed review records as historical sources. Read them with this amendment; do not rewrite them to imply the new identity existed earlier.
- The identity change does not alter the supported exercise/view, processing architecture, review process, or pending source lint cleanup.

### D-011: Remove unused detector-result initializer

- On 2026-11-02 the user confirmed the one-line source cleanup and lint/build verification.
- Remove only the unused initial `null` assignment in `src/core/PoseEngine.ts`; retain the declared type, detection call, and existing catch/throw path.
- Keep the lint rule enabled. This cleanup does not authorize broader pose-processing changes or implement the first feature milestone.
- The next stage is the bounded first-milestone implementation plan, with the proposed engineering defaults kept explicit before feature work.

### D-012: Draft the first-milestone implementation plan

- On 2026-11-02 the user confirmed writing a bounded implementation plan before feature code.
- The [plan](superpowers/plans/2026-11-02-video-landmarks.md) proposes four dependent deliverables: bounded extraction, one-clip admission/ownership, honest overlay/playback, and permitted real-video acceptance.
- Test tools, per-job detector ownership, numeric pilot limits, and execution steps remain proposals for review. No test packages, feature files, or fixtures were installed or created by the planning step.
- The existing teaching checkpoints remain in effect. Drafting or reviewing the plan does not silently authorize feature implementation or waive later checkpoints.

### D-013: Execute the reviewed first-milestone plan

- On 2026-11-02 the user said "ok i like this plan, go ahead" after reviewing the plan and pilot limits.
- Execute the bounded video-to-landmarks milestone, including test setup, configurable engineering limits, per-job detector ownership, and fresh task reviews. The subsequent exercise amendment in D-014 takes precedence.
- Initial pilot values are not calibrated scientific thresholds or performance guarantees. Explain and record revisions supported by evidence.
- Approval does not provide a fixture or authorize publishing private footage. Teaching and review requirements remain in effect.

### D-014: First supported exercise is bench press

- The user changed the first exercise to **barbell bench press** before analysis implementation began. This supersedes the back-squat-first scope in D-001 and the original brief; keep those historical sources unchanged.
- The first milestone remains local video decoding, actual human-pose observations, and synchronized playback/overlay. No bench repetition counting, technique verdicts, bar detection/tracking, or bar-path measurements are added.
- Retain a standardized side view as the initial camera assumption. Guide framing toward the lifter's upper body with shoulders, elbows, wrists and the moving bar in frame; do not assume visibility of hidden lower-body landmarks or claim automatic view verification. Bar framing helps human review but does not imply the model tracks the bar.
- Bench/occlusion performance must be established on real footage. Low visibility or missing poses remain explicit; do not invent confidence or anatomical measurements.
- The user has no fixture available. An openly licensed clip may be used with recorded provenance/attribution and appropriate adaptation rights; inspect framing and decoding before treating a candidate as an acceptance fixture.
- The earlier Goldfish review covered the squat specification. Record a fresh bench-revision review separately rather than rewriting that completed review.

### D-015: Portable Claude Code and Codex workflow

- The user wants to use both subscriptions and, after reporting Codex usage limits,
  explicitly requested a repository handoff to continue in Claude Code.
- Maintain shared root/scoped `AGENTS.md` instructions, short adjacent `CLAUDE.md`
  imports, and a purpose-specific README in each maintained project directory.
  Dependencies, Git internals, build output, and generated scratch are excluded.
- Keep a compact current handoff separate from detailed verification history.
  Preserve teaching checkpoints, independent judgment, fresh critical review,
  working-tree changes, and the user's manual commit/push workflow across tools.
- Record the actual assistant used. Cross-tool review is useful when available;
  fresh same-provider review is acceptable when honestly identified. Do not add
  API-key services or spend another provider's allowance implicitly.
- This documentation handoff does not begin the pending engine implementation.
- D-016 supersedes this decision's provider-specific review and role guidance.

### D-016: Provider-neutral, documentation-first continuity

- On 2026-11-02 the user stated that implementation and review will run in
  whichever assistant, Claude Code or Codex, has more unused allowance at the
  time. The relevant question is never which provider suits a task; it is whether
  the Markdown documents let any new agent understand the project unaided.
- Neither provider owns a role. A review is independent because it starts in a
  fresh session with no access to the implementer's conversation. Record the
  actual tool and model that implemented or reviewed each change.
- The Markdown files are the only handoff. After each work chunk, update every
  document whose facts changed (handoff, status, architecture, plan progress,
  affected READMEs and rules) before reporting the chunk done. A new session must
  not need chat history to learn the structure, current state, or next task.
- Teaching checkpoints, the manual Git workflow, and the ban on API-key services
  that bypass usage limits are unchanged.

### D-017: Repository structure fixes

- On 2026-11-02 the user approved three structure fixes after an audit of the
  repository layout:
  1. Vite copies everything in `public/` into the built site, so the guidance
     files there were being published. Their rules moved into a "Static files in
     `public/`" section of root `AGENTS.md`, and `public/` now holds no Markdown.
     This is an exception to the per-directory guidance rule in D-015.
  2. Ignore generated `*.tsbuildinfo` files. The root `tsconfig.json` is the
     configuration `tsc -b` actually builds, and it writes its cache beside itself.
  3. Pin `@mediapipe/tasks-vision` to the exact installed version (0.10.35), so a
     fresh install cannot resolve a JavaScript library that differs from the
     vendored `public/wasm/` runtime.
- Deferred, not approved here: wiring the unused `tsconfig.app.json` and
  `tsconfig.node.json` into the build (a separate configuration task), removing
  unreferenced template assets (with Task 2's scope cleanup), and splitting
  `src/core/` into subfolders (when measurement work begins).

### D-018: Regular commits and reviewed merges to master

> **Replaced in part** (2026-12-23): ask the user before every merge. See D-079.

- On 2026-11-03 the user asked agents to keep committing and pushing, to practise
  good development, and chose the feature-branch model and grouped first commits.
  This supersedes the earlier rule that only the user commits and pushes.
- After each work chunk whose relevant tests, lint, and build pass and whose
  documents are updated: stage only that chunk's paths, check the staged diff for
  secrets, private media, and personal paths, commit on
  `feat/gymbro-video-landmarks`, and push it. Do not commit a failing state.
- When a plan task is complete and its fresh review is resolved, fast-forward
  `master` to the feature branch and push `master`. `master` therefore holds only
  finished, reviewed tasks whose documents match the code.
- Never force-push or rewrite published history. Never add `Co-Authored-By` or any
  attribution trailer. If a push fails (authentication, network), report it; do
  not change credentials or remote settings.
- The repository's first branch is named `master`; no `main` branch exists. The
  GitHub CLI is not installed, so merges are local fast-forwards rather than pull
  requests unless that changes.
- D-019 refines the branch and commit granularity.

### D-019: One branch per feature, one commit per step

> **Replaced in part** (2026-12-23): ask the user before every merge. See D-079.

- On 2026-11-03 the user asked that each new feature be built on a new branch,
  every new step be its own commit, and good coding practices be followed.
- A feature is one plan task. Each starts on its own branch named
  `feat/task<N>-<short-name>` (for example `feat/task3-overlay-playback`),
  created from an up-to-date `master` after the previous task was merged. Tasks 1
  and 2 predate this rule and share `feat/gymbro-video-landmarks`; their pushed
  history is not rewritten.
- Each plan step is its own commit, made once its checks pass and its documents are
  updated, and is pushed right away. Exception: a step that only writes failing
  tests is committed together with the step that makes them pass, so that every
  commit builds and passes (any commit can be checked out or bisected safely).
  Fixes for review findings get their own commit.
- Commit subjects are imperative and name the plan task and step, for example
  "Add selection check (plan Task 2 Steps 1-2)"; the body says what changed and
  what was verified.
- When the feature's fresh review is resolved: fast-forward `master` to the branch,
  push `master`, then create the next feature's branch from it. A merged branch is
  deleted only with the user's agreement.
- On 2026-11-03 `master` was pushed to GitHub for the first time, still at the
  scaffold commit. GitHub's default branch is still the feature branch; the user
  changes it under Settings > General > Default branch once `master` holds the
  reviewed work, because no GitHub CLI or token is available to agents. The user
  made that switch on 2026-11-05; the default branch is now `master`.

### D-020: Continue independent work when a prerequisite is blocked

- On 2026-11-03 the user requested continuing other tasks when a dead end occurs.
- Task 4's implementation and detailed verification live on
  `feat/task4-browser-acceptance` at `34538e4`: ten browser checks and 254 total
  unit/component/fixture cases pass there; full bench acceptance is still open.
- That branch is not merged into this Task 5 branch or `master`. Those tools and
  test counts must not be claimed as present in another checkout automatically.

### D-021: Begin bounded post-pipeline work before bench acceptance

- On 2026-11-03 the user explicitly requested "do some more tasks that would
  come after the bench press video thing, dont stop at this blocker."
- This authorizes proceeding with a bounded later-feature batch, explaining
  choices as work progresses, without treating the missing recording as a stop
  for all product development. It does not establish milestone-one acceptance.
- Builder choice: estimated left/right image-space elbow angles and a video-linked
  evidence timeline, from the brief's measurement/transparency requirements.
  See the [design](superpowers/specs/2026-11-03-elbow-timeline-design.md) and
  [Task 5 plan](superpowers/plans/2026-11-03-elbow-timeline.md). The user did not
  prescribe the algorithm or threshold. Keep these choices explicit and testable.
- This narrowly supersedes earlier sequencing guidance to validate real bench
  extraction before any measurement implementation. Preserve the real-media
  accuracy/identity/synchronization gate before claiming validated bench results.
  No automatic reps, technique verdicts, storage/backend, or mobile scaffold is
  included in this batch. Use the ordinary teaching checkpoint for later scope.

### D-022: Build both mobile prototypes, prioritizing iPhone

- The user requested "ok then build the mobile app" and clarified both platforms,
  first preference iPhone, with no MacBook available. This authorizes native
  prototype implementation, superseding earlier mobile deferrals for this batch.
- Builder choice: reuse the current React app via Capacitor 8.6.0; target
  `com.gymbroai.app`. Node 22.23.2 is already installed and will be selected only
  within task processes, keeping the user's global Node selection unchanged.
- Use local assets/processing and no backend. Native iOS builds require macOS;
  prepare/use standard GitHub public-repo build runners without signing or store
  publication. A simulator app is not an installable/signed iPhone app.
- Apple signing/enrollment and real iPhone/Android media verification remain
  separate requirements; no paid account/service or automatic release is allowed.
- [Design](superpowers/specs/2026-11-03-mobile-prototype-design.md) and
  [plan](superpowers/plans/2026-11-03-mobile-prototype.md) bound this batch.
- The user subsequently confirmed the packaging explanation was clear. Preserve
  their latest explicit understanding checkpoint between meaningful steps;
  environment/plan verification does not automatically approve Step 2 execution.
- The user approved Step 2 with "ok cool" and answered "clear" to the explicit
  Step 3 explanation, then "clear" to Step 4's cloud-build explanation. On
  2026-11-04 the user answered "clear" to Step 5's whole-feature review and
  reviewed merge explanation, authorizing that bounded step under D-019.
- Step 4's run3 verifies native compilation and visible iPhone-simulator startup.
  Xcode's ARM64 linker generates an ad-hoc signature despite disabled Xcode
  signing; no Apple team/identity/provisioning is used. This does not authorize
  signed physical-iPhone installation, store delivery or unverified device claims.

### D-023: Plan phone/video acceptance with the available iPhone

- On 2026-11-04 the user answered "clear" to planning installation prerequisites
  and video import/processing/cancellation checks before store-release work.
  This authorizes the planning document, not execution of its future commands.
- The user reports an **iPhone 12 Pro Max**, no Android phone access and no Apple
  Developer Program membership. iOS version was not supplied. Earlier no-MacBook
  constraint remains; temporary Mac access is unconfirmed.
- Builder proposal: first verify the shared pipeline in Safari from a Windows
  private-LAN preview, using already-owned synthetic non-human fixtures. This
  costs no enrollment and can expose real phone decoding/inference issues, but
  cannot pass native lifecycle, packaging or fresh offline-launch acceptance.
  The intended product remains an installed app.
- The [phone test plan](superpowers/plans/2026-11-04-phone-video-acceptance.md)
  keeps Safari, installed-native and real-bench gates separate. Its first
  execution step retains the next teaching checkpoint. No fixture export,
  server listener, phone install, paid enrollment/service, signing credentials
  or release action is approved by this planning checkpoint.
- Known first-party synthetic fixtures can later be exported by exact checksum
  from Task4's commit without merging its incomplete branch. These assets do
  not replace the still-missing permitted bench footage; do not ask the user to
  record again. Physical Android acceptance remains blocked on device access.

### D-024: Explain and proceed without routine "Is this clear?" checkpoints

- On 2026-11-04, after confirming Task 8's Safari-preparation explanation, the
  user said: "everything is clear, you dont need to ask me everytime if it is
  clear. just build". This supersedes the routine stop-and-wait checkpoint in
  D-007 and root `AGENTS.md`.
- Agents still explain each meaningful step briefly (what, why, why not the
  obvious alternative) at first/second-year CS level, then proceed without asking
  "Is this clear?".
- Still stop for the user when: a material decision or missing requirement is
  theirs to make; an action needs the user's phone, accounts, or devices; or a
  step would spend money, publish, upload human media, or change firewall, VPN,
  router, or repository settings. Those limits are unchanged.
- Task 8 (the phone plan's free Safari slice) is the first task run this way.

### D-025: Continue PC development with an observed-elbow summary

- On 2026-11-04 the user requested "Let’s do the pc side dev" while the phone
  session was deferred until they returned home. D-024's "just build" instruction
  continues to waive routine approval stops, not actual device/settings decisions.
- Builder-selected next feature: summarize measurable elbow samples and lowest/
  highest observed 2D angles with links to their evidence timestamps. This reuses
  Task5's angle measurements and its explicit ordering exception under D-021.
  The user delegated PC work; they did not prescribe this algorithm or UI.
- No reps, phases, per-rep ROM, confidence/technique scores, smoothing, new model,
  backend, storage or dependencies. Bench accuracy and native/phone acceptance
  remain open; summary extremes may reflect tracking errors.
- Task9 uses its own branch from reviewed master26a831f. Preserve Task8 at
  `feat/task8-safari-phone-test` (`7198ec1`) and Task4 at `34538e4`; do not merge
  either unfinished task to obtain tooling. Carry only accepted D-024 guidance
  and accurate continuity records into this branch.
- See the [design](superpowers/specs/2026-11-04-elbow-summary-design.md) and
  [plan](superpowers/plans/2026-11-04-elbow-summary.md). Existing single-writer
  checkout/feature branches are retained; a fresh reviewer is read-only.

### D-026: Show the observed processing time for a completed clip

- On 2026-11-04 the user, away from the PC, asked the builder to "Find other
  tasks to do for the next few hours" while the phone session waits. D-024 still
  applies. The user delegated the choice; they did not prescribe this feature.
- Builder-selected Task 10: measure the time from clip admission to a completed
  result (pose found or no pose, including model start-up) with a monotonic
  clock, keep it on the
  clip, and show it as one neutral badge. Reason: phone Safari has no developer
  console without a Mac, the phone plan asks for elapsed time "if observed", and
  mobile performance is listed as unverified. An on-screen observation replaces
  a hand-held stopwatch.
- The value is a single-run observation on one device, not a benchmark, speed
  rating or performance claim. Background suspension, thermal limits and other
  apps can change it; whether the clock counts during iOS suspension is
  unverified. Failed and cancelled jobs record no time; an invalid or throwing
  clock reading leaves the value absent rather than showing zero.
- No engine, limit, model, dependency, storage or native change. Task 10 uses its
  own branch from reviewed master `3209025`. Task 8 (`feat/task8-safari-phone-test`)
  and Task 4 (`34538e4`) stay open and unmerged. Task 8 merges the reviewed
  result if it is ready; Task 10 never delays the phone session, which otherwise
  runs on the current Task 8 build without the badge.
- See the [design](superpowers/specs/2026-11-04-processing-time-design.md) and
  [plan](superpowers/plans/2026-11-04-processing-time.md).

### D-027: Type-check the build configuration files

- On 2026-11-04 the user, still away, asked the builder to "keep working, don't
  ask me too much, just do the stuff that you can to achieve completion of the
  project". The builder selected Task 11: the configuration task D-017 deferred.
- Measured before the change: `npm run build` checks `src/` (root `tsconfig.json`)
  and `capacitor.config.ts` (`tsconfig.mobile.json`), but nothing checks
  `vite.config.ts` or `vitest.config.ts`. Both already pass when checked by hand,
  so this adds protection against future errors and fixes no current defect.
- `tsconfig.node.json` will include both files, and the build will run it.
- `tsconfig.app.json` is an unreferenced Vite-template file. Its settings fail
  on the real source (it cannot resolve the `@/` import alias and omits strict
  mode), so wiring it in would either break the build or check `src/` more
  weakly than `tsconfig.json` already does. Task 11 deletes it; Git history keeps it.
- No application source, dependency, Vite/Vitest behavior or native change.
  Task 8 and Task 4 stay open and unmerged. The other D-017 deferrals (template
  assets, `src/core/` subfolders) stay deferred.
- See the [plan](superpowers/plans/2026-11-04-config-typecheck.md).

### D-028: Remove unrendered legacy code and template assets

- On 2026-11-04, under the same request as D-027 ("just do the stuff that you
  can to achieve completion of the project"), the builder selected Task 12: the
  scope cleanup D-001, D-002 and D-017 left for an approved task.
- Delete files nothing imports or links: `src/components/ExercisePicker.tsx`,
  `src/App.css`, the Vite template images in `src/assets/` (`hero.png`,
  `react.svg`, `vite.svg`) and the template SVGs in `public/` (`favicon.svg`, a
  Vite logo, and `icons.svg`, social-media icons). Vite copied the two public
  SVGs into every build and both native copies although no page used them.
- Remove the unused analysis types (`Rep`, `FormFlag`, `ClipAnalysis`,
  `SessionReport`, `ExerciseAnalyzer` and their helpers), which carry the
  arbitrary `score`/`overallScore` fields and view-invariant comments D-002
  supersedes. Narrow `Exercise` to `"bench"`, `CameraAngle` to `"side"` and
  `ClipSource` to `"upload"`, the only values the app produces, and keep only the
  bench/side names and accent in `src/core/exercises.ts`; the squat/deadlift and
  front/45° entries and every tagline/focus/description claim measurements the
  app does not make. Future analysis contracts get their own design.
- The rendered interface, store behavior, model/runtime, dependencies and native
  configuration do not change; existing tests that render the names and accent
  must keep passing. Git history keeps every deleted file. The app still has no
  favicon (the browser's `favicon.ico` request returns 404); adding a GymBro icon
  is a separate visible change.
- See the [plan](superpowers/plans/2026-11-04-legacy-cleanup.md).

### D-029: Reproducible non-human browser checks

- On 2026-11-04 the user asked Codex to audit Claude's changes and continue PC
  work while hotspot access and a video wait. They approved the explanation of
  automated browser checks, then said "Clear just start working". Proceed with
  routine implementation; retain D-024's device/account/settings boundaries.
- The builder selects Task 13: maintained Playwright/Chromium checks of actual
  decoding, no-person inference, input failures, playback and cleanup. Port
  selected synthetic assets/tests from `34538e4`, not the incomplete Task 4
  branch or human-fixture tooling. Pin development runner 1.64.1, verify fixed
  pattern hashes and add standard hosted checks without captures/uploads.
- No product/runtime feature change or bench/native acceptance claim. The user
  now expects to supply a video later, superseding the earlier availability
  constraint; permission, encoding, framing and useful lifter landmarks still
  need verification when it arrives. Do not request it again now.
- See the [design](superpowers/specs/2026-11-04-browser-smoke-design.md) and
  [plan](superpowers/plans/2026-11-04-browser-smoke.md). Exact harness choices
  are builder decisions within that scope, not user-prescribed architecture.

### D-030: Begin personal workout tracking from the accepted Q&A

- On 2026-11-04 the user answered Q1-Q7 as recorded in
  [PRODUCT_DIRECTION](PRODUCT_DIRECTION.md): tracking and AI equally central,
  mixed experience levels, set-linked/standalone analysis, combined Home actions
  and dashboard, full personal tracking with community deferred, bench-only AI
  at first release, and post-video analysis now with live analysis a future goal.
- They then explicitly said "start building for now and ask me questions in an
  hour". This authorizes bounded workout-tracking development while the remaining
  questions wait; routine implementation proceeds without new checkpoints.
- Builder selects Task 14: manual rep/weight workout logging, local resume/history
  and the combined Home alongside the existing standalone bench workflow. This
  narrowly supersedes earlier generic-fitness/persistence deferrals for workout
  records only. No AI/media persistence, backend/account/cloud service, social,
  new AI lift, live analysis or validated form claim is authorized by this slice.
- IndexedDB/versioned records, explicit per-workout lb/kg, initial lb, engineering
  bounds and provisional existing visual tokens/navigation are builder choices.
  Future unit preference, capture/retention, routines, timers, charts/PR definitions,
  account/sync and final design remain Q&A topics. The complete wish list is not
  a claim of present implementation.
- Follow the [design](superpowers/specs/2026-11-04-workout-logging-design.md) and
  [plan](superpowers/plans/2026-11-04-workout-logging.md). Task 8 and bench M1 stay
  open; actual phone/network/settings/media actions remain coordinated.

### D-031: Guest use with optional accounts for backup and syncing

> **Replaced** (2026-12-25): sign-up comes first. See D-074.

- In the resumed Q&A the user answered Q8 "A", selecting guest logging with
  optional account sync, then confirmed "Clear" after the explanation. Sign-up
  must not block a first workout; users may choose an account for backup and
  syncing later.
- This accepts a product direction, not a claim of working accounts or sync.
  The current app still stores workout records locally with no account or
  server transfer. What sync includes, guest-data migration, conflicts,
  authentication and the service design still need explicit definitions.
- No cloud provider, paid service, account/settings action, or human-media upload
  is authorized by this answer. Existing media/privacy boundaries remain.
  Continue the product Q&A at Q9 before selecting a bounded implementation.

### D-032: Sync workout records without uploading videos

- User answered Q9 "A" (workout records only, no video uploads), then confirmed
  "Clear bro now work" after the explanation. Future optional account backup/sync
  from D-031 must exclude video files. Local video handling/retention and any
  future sync of derived analysis require separate definitions, not an inference
  from "workout records". Accounts/sync are still unimplemented.

### D-033: Continue tracking development with a manual rest timer

- After Q9 the user said "Clear bro now work". Together with Q5's accepted timer
  wishlist and prior build authorization, this directs continued development;
  resume questions at Q10 later, without routine understanding stops.
- Builder selects Task15: a manual rest timer tied to the active workout, with
  start/pause/resume/reset and preset durations. It survives screen navigation,
  resets on reload/restart and when its workout finishes/discards, and displays
  completion in-app. This limitation is explicit, not a native alarm guarantee.
- Default90 seconds and presets30/60/90/120/180/300 are builder choices, not rest
  recommendations. No persistence schema, external service, automatic set trigger,
  sound, notification permission, phone/settings action or AI behavior changes.
- See the [design](superpowers/specs/2026-11-04-rest-timer-design.md) and
  [plan](superpowers/plans/2026-11-04-rest-timer.md). Phone/bench acceptance remains
  open; Task8 and Task4 stay separate and unmerged.

### D-034: Saved workout routines with fresh actual-set logging

- The builder proposed: create/edit/delete routines, save exercise order and
  optional set/rep targets, and start a fresh workout from a routine with only
  sets actually logged counted as complete. The user replied "Yes create all of
  that". This explicitly authorizes those routine features. Charts/personal
  bests were proposed as following this slice; they are not implemented here.
- Builder selects Task16: local routines in the validated workout library,
  immutable target snapshots on starting a new workout, explicit per-routine
  lb/kg and independently optional integer targets. No automatic set completion,
  copied historical loads, account/cloud/native/media or AI-scope changes.
- Schema2 normalization accepts strict legacy records without writing on load;
  preserving existing data, size limits and atomic revision protection is required.
  Optional root routines and target bounds are builder choices in the separate
  [design](superpowers/specs/2026-11-05-saved-routines-design.md) and
  [plan](superpowers/plans/2026-11-05-saved-routines.md).
- User approval of the concrete feature and prior "Clear bro now work" direct
  implementation without routine understanding stops. Real device/media/account
  settings remain coordinated; Task8/Task4 and physical-bench acceptance stay open.

### D-035: Bench analysis should work from any camera view (direction, not built)

- On 2026-11-05 the user said the bench analysis must not be limited to a side
  view: a top view, side view, diagonal top view or other angle may be given, and
  the model should judge the lift in that view's own frame of reference and point
  out what is being done wrong. The user agreed that a video stays at most one
  minute long (the existing 60-second limit).
- This changes the direction set by D-001/D-014 (one standardized side view). It
  is accepted as the product goal, but nothing is implemented: the current app,
  its guidance and the phone test plan still describe the side view until a
  separately approved design changes them.
- Constraints that still apply (D-002): a form finding must name the view it came
  from, its supporting measurements, timestamps and uncertainty, and the app must
  abstain when the view is unclear or a measurement cannot be seen from it. The
  pose model gives 2D image positions; what each view can and cannot show (a top
  view hides elbow and bar heights, for example) must be defined and validated
  with permitted footage per view before any finding is shown. No unvalidated
  coach-grade, medical or perfect-form claim.
- The user's own videos stay outside the repository folder (not merely
  git-ignored), because the development server can serve any file under the
  project folder, and during a phone test that server listens on the network.

### D-036: Lean documentation updates

- On 2026-11-05 the user said too much effort went into Markdown changes after
  every prompt and asked to speed up feature work. Documents are updated once per
  task (or at a tool handover), not after each request; answers and small chat
  actions change no files. HANDOFF stays current and short; STATUS gets one brief
  entry per task. Decisions, privacy rules, tests and reviews are unchanged. This
  supersedes the wording that every work chunk updates every affected document.
- On 2026-11-05 the user explicitly requested faster delivery of the functioning
  app and less premature security/process work. The root Development pace rules
  now extend this decision. Ordinary work uses a chat outline and self-review,
  with focused checks during implementation and full tests/lint/build at feature
  completion. Fresh independent review is reserved for data format/storage changes, import,
  account/network, media and analysis changes. Separate design/review files and
  speculative hardening require a concrete need. This supersedes the earlier
  sentence preserving all review/check cadence requirements. Core data safety,
  local-video privacy and evidence requirements continue to apply.

### D-037 Workout progress follows saved routines

- After the handoff and discussion of the pending manual browser rerun, the user
  said "ok keep building the next things". This directs further development
  from the accepted Q5 charts/personal-bests roadmap while the rerun is pending.
- Builder selects Task17, a Progress screen derived from saved completed workouts
  with source-linked records and a per-workout heaviest-load chart.
- Builder choices are exact stored exercise-name/unit groups, heaviest-set and
  most-reps summaries, rep records at each logged load, deterministic ties,
  evenly spaced workouts in finish order and 20-row table pagination.
- Recorded values provide the metrics. Existing local storage supplies the
  validated history. D-035 retains its own design/per-view validation requirements.
- The old file-chooser incident follows the user's repeat-failure condition.
  Any supported repeat receives a reproducing test before a fix.
- Follow the [design](superpowers/specs/2026-11-05-workout-progress-design.md) and
  [plan](superpowers/plans/2026-11-05-workout-progress.md). Phone actions require
  the user's presence and private recordings are kept outside the repository.

### D-038 Local workout backup and restore

- The user chose the recommended workout/routine export/import feature with
  "start with recommended". Task18 implements manual JSON backup and restore.
- Builder choices are a version 1 envelope, 4 MiB file cap, ID-based additive
  merges, conflict rejection and revision-bound preview confirmation. Existing
  validation, count/size limits and atomic destination revisions govern writes.
- Native export uses pinned Filesystem/Share plugins and the system share sheet.
  Successful export cache files stay available for asynchronous recipient reads,
  managed by the OS. Manual workout records alone cross the backup boundary.
- Physical picker/share behavior and phone performance require the user-present
  session. Follow the [design](superpowers/specs/2026-11-05-workout-backup-design.md)
  and [plan](superpowers/plans/2026-11-05-workout-backup.md).

### D-039 Set-linked bench-press video analysis

- On 2026-11-05 the user asked for Task19: open analysis from a logged
  bench-press set, process the video with the existing local pipeline and return
  to that set, alongside standalone analysis, defining bench-set identification,
  reload, deleted sets and wrong-link protection first.
- Builder choices: an exact list of flat barbell bench names, a link of three
  IDs fixed at admission, and session-only links with no workout-schema change;
  nothing about analysis is saved, backed up or uploaded.
- In-session set-linked analysis replaces the "set-linked analysis remains
  future" statements in ARCHITECTURE, PRODUCT_DIRECTION and HANDOFF (updated at
  task end). Saving analysis results with a set remains future work needing its
  own decision. See the [design](superpowers/specs/2026-11-05-set-linked-analysis-design.md)
  and [plan](superpowers/plans/2026-11-05-set-linked-analysis.md).

### D-040 Faster everyday workout logging

- On 2026-11-05 the user selected Q10–Q13 A, then said "start" for previous-set
  values, faster set entry and optional automatic rest timers. Task21 implements
  this workout-convenience slice using existing records and save methods.
- Builder choices use the latest completed workout at or before today's workout
  start, exact exercise names/units, stable ID ties and the first logged matching
  exercise block. Copying previous values fills editable fields. Repeat last set
  logs a fresh set with the latest actual values and retains any typed draft.
- Auto-rest starts off per workout, uses the selected timer duration and restarts
  only after a new manual/repeated set saves. Edits, removals and reloads do not
  trigger it. Timer/option state ends on reload or a new workout. This supersedes
  D-033's manual-only boundary. Q11 theme controls and Q12 catalog remain planned.

### D-041 Searchable exercise library

- Q12 A selects built-in exercise search plus custom entries. The user then
  directed continued implementation. Task22 adds a shared picker to workout and
  routine editors, with 57 bundled rep-based exercise names and search by name,
  equipment, muscle group and common aliases.
- Builder choices derive reusable custom names from existing active/history/
  routine records, preserving exact spelling and case. A name stays available
  while a saved record contains it. Selecting a suggestion fills the name field;
  the existing Add/Save action confirms it. Results expand eight at a time.

### D-042 System appearance and manual override

> **Replaced** by [D-104](#d-104-one-look-on-every-screen-and-less-text-before-the-content).
> Workout data is untouched, and an old saved choice is ignored.

- Q11 A and the user's continued-development instruction authorize Task23's
  System/Light/Dark choice on Home. System follows live device changes. Shared
  color tokens cover tracking, pickers, charts and video controls.
- Builder choices persist one raw enum string under `gymbro-ai:appearance` in
  device localStorage. Unknown values resolve to System without writing on read.
  A failed read/write uses an honest session-only notice and an operable theme.
  Preference ownership is independent of workout records, backup and media.
- Amendment (2026-11-26, Codex `b1a3ee8`, independently reviewed): Android
  WebView 133 writes localStorage to disk about one second late, so a force-stop
  right after a change lost it. On Android the authoritative copy is now the
  app-private SharedPreferences file `gymbro-appearance` (key `preference`),
  committed before the changed choice is shown; localStorage stays a
  best-effort mirror and seeds the first read. A non-null native value wins.
  iOS and browser keep localStorage only. Still device-local and outside
  workout records, backup, sync and media.

### D-043 Integrate on-demand analysis loading

- Under the user's continuing-development instruction, Task24 integrates the
  committed Task20 runtime work from 8b336f4 with Tasks21–23. The original Task20
  branch/worktree retains its implementation history.
- App loads the analysis screen when Analyze opens, with loading status and
  reload recovery. PoseEngine loads MediaPipe inside bounded initialization,
  checks abandonment before acquiring the runtime and reports typed init errors.
- The entry chunk changes from 519.13 to 245.39 kB. Production request checks
  confirm staged local loading and cancellation recovery. Phone startup timing
  still belongs to the user-present test.

### D-044 Optional Supabase accounts and manual workout sync

> **Replaced in part** (2026-12-25): accounts are no longer optional. See D-074.

- On 2026-11-06 the user authorized building accounts/sync and selected Supabase
  with email codes. This implements Q8/Q9's optional workout-record service.
- Builder choices are explicit Preview/Confirm sync, separate guest/account
  IndexedDB libraries and explicit additive guest copying. A three-way merge
  propagates independent edits/deletes and asks for a choice on concurrent record
  changes. Different active workouts require finishing one before sync.
- The server restricts reads by authenticated user ID and writes through a
  validated revision-checked RPC. The client pins requests to that identity's
  token and commits merged local records and shared baseline atomically.
- Cloud project/email configuration belongs to the user. Task25 supplies client,
  SQL migration, setup instructions and local tests. Hosted service and physical
  iPhone verification remain pending. Automatic sync and account deletion are
  follow-on work. See the [Task25 plan](superpowers/plans/2026-11-06-account-sync.md).

### D-045 Workout summary, set kinds and exercise rest defaults

- The user selected all recommended Q14–Q16 choices on 2026-11-06 and authorized
  implementation. Task26 adds a saved-workout finish summary, Regular/Warm-up
  labels and a remembered rest duration per exercise.
- Builder choices derive elapsed wall time, counts and total entered-load volume
  from the saved workout. Volume sums reps × entered load across all logged sets,
  including warm-ups. Progress records use Regular sets. Older unlabelled sets
  count as Regular. Previous values match set type and repeats retain that type.
- Schema3 adds optional set kinds and preserves strict v1/v2 reads by changing
  only the version digit. Backup/sync retain labels. The additive server migration
  accepts schema2/schema3. Existing projects apply migration002 before using the
  updated client. Old app versions require updating to read schema3 records.
- Rest defaults use existing duration presets, exact exercise names and a 90-second
  fallback. They are saved on-device, separately for guest and each account, with
  an explicit session-only fallback on settings errors. The timer and auto-start
  remain session-only. Backups/sync carry manual records separately from defaults.

### D-046 Workout history search and completion dates

- Q17 A authorizes Task27. Search matches workout or exercise names without case
  sensitivity. Optional From/To dates are inclusive local completion dates.
  Clear resets filters and pagination. Direct workout links use full history.

### D-047 Calendar-month progress ranges

- Q18 A authorizes Task28. All time remains the default, with rolling one-,
  three- and six-calendar-month ranges across cards, charts, tables and counts.
  Month ends clamp to valid dates. The displayed endpoint is captured on opening
  Progress or changing the period. Exact exercise/unit choices persist in empty
  periods. The existing Regular-set metric definitions and source links apply.

### D-048 Optional inventory-aware plate calculator

- Q19 A authorizes Task29. The workout editor offers a collapsible calculator
  using the workout unit, editable bar/target weights and available plate pairs.
  Integer thousandths and bounded minimum-plate search find an exact balanced
  loading or explain invalid/unattainable input. The starter inventory is editable,
  initially one pair per listed denomination. Inputs are component-local drafts.

### D-049 Independent routine duplication

- Task30 follows the proposed routine-duplication task under the user's request
  to continue development. Duplicate copies the current routine's unit, ordered
  exercises and optional targets through the existing guarded atomic save.
  Routine and exercise IDs are fresh. The source and existing workouts retain
  their saved values. Existing library bounds and recovery rules apply.
- Builder choice is a ` (copy)` suffix, with the source name shortened to fit
  the existing 80-character limit. Success appears after save confirmation.

### D-050 Exercise history during a workout

- Task31 follows the proposed exercise-history task under the same request.
  Each active exercise offers expandable, read-only completed actual sets for
  its exact saved name and unit, including every duplicate-name exercise entry.
  Regular and Warm-up sets keep their labels. Missing legacy kind means Regular.
- Builder choices are five workouts per page, newest completion first with
  ascending workout-ID ties, and the existing previous-values cutoff at the
  active workout's start. The screen explains that cutoff. Source changes reset
  paging. Opening history preserves typed set values and performs no writes.

### D-051 Finished workout corrections

- Q20 A authorizes Task32. Explicit Save/Cancel edits the finished workout name
  and existing set reps/load/kind. Preserve IDs, order, units and timestamps.
  Revision-bound drafts reject stale saves and retain failed inputs.

### D-052 Routine search and sorting

- Q21 A authorizes Task33. Case-insensitive routine/exercise-name search and
  name/creation-order sorting are screen-local. Existing array order represents
  creation order and remains the default. Sorting does not rewrite saved routines.

### D-053 Optional rest completion alerts

- Q22 A authorizes Task34. Sound/vibration are off by default, session-only,
  opt-in and capability-dependent. Only a running timer completion alerts.
  Builder defaults are a 200 ms tone and 200 ms vibration. Audio unlock follows
  a user gesture. Failures are visible. No background delivery is promised.

### D-054 Seven-day training summary

- Q23 A authorizes Task35. Home derives completed workout/set counts, elapsed
  duration and entered-load volume, separately for lb/kg and including warm-ups.
  Builder choice is an inclusive seven-elapsed-day finish-time window captured
  on Home entry, with displayed endpoints and future completions excluded.

### D-055 Optional history calendar

- Q24 A authorizes Task36. Calendar day selection feeds inclusive local-day
  History date filters and retains text search. Builder defaults are hidden
  calendar, newest completion month on opening and counts from full history.

### D-056 Completed-set CSV export

- Q25 A authorizes Task37. Export completed actual sets with source identities,
  names, timestamps, unit, reps, load and set kind. Missing legacy kind is Regular.
  Preserve numeric precision, quote CSV fields and protect formula-leading names.
  Reuse browser/native export ownership. CSV is separate from JSON restoration.

### D-057 Approved Claude Code follow-up batch

- The user accepted all recommended Q26–Q33 options and selected Claude Code
  to implement them. The exact choices are in PRODUCT_DIRECTION. They are
  implemented as Tasks38–45 (schema4 notes and target weights). Assign individual task numbers
  at integration. This approval includes the required bounded persistence
  extensions for workout notes and routine target weights. Preserve legacy
  records, backup/sync compatibility, atomic saves and planned/actual separation.
- Explain and proceed under D-024. Use isolated parallel ownership where useful,
  sequence shared storage changes and obtain fresh review of persistence changes.
  No additional phone/account/service setup is implied.

### D-058 Training detail, goals and onboarding

> **Replaced in part** (2026-12-23 to 26): the intro (Q39) and whose videos test rep
> counting (Q38). See D-075, D-077 and D-078.

- On 2026-11-07 the user accepted all recommended Q34–Q41 options with "start
  with recommended". Claude Code implemented Q34–Q37, Q39 and Q40 as Tasks46–51.
- Schema5 adds set RPE (1–10 in 0.5 steps), superset groups of two or more
  adjacent exercises, bodyweight exercises whose weight is added load (−1000 to
  10000, negative for assistance) and library goals unique per exercise name,
  unit and bodyweight setting. Versions 1–4 stay readable without writes.
  Backup restores skip a duplicate goal for an exercise instead of failing;
  sync turns two devices' goals for one exercise into a choice. A fourth
  Supabase migration accepts schema5.
- Goal progress, records and volume use only actual logged Regular sets;
  bodyweight sets are left out of load volume. Converted units are display
  only. The intro preference is device-local and separate from workout data.
- Q38 (video rep counting) waits for validation on the user's own private
  videos, with the user present; Q41 (health export) waits for the phone session.

### D-059 Body log, exercise notes, installable app and small conveniences

- On 2026-11-07 the user accepted Q49–Q56: Q49 A (installable web app), Q50 C
  (body weight plus measurements), Q51 A, Q52 A, Q53 A, Q54 A, Q55 A and Q56 A.
- Schema6 adds a library `bodyLog` (weight and eight fixed measurements, units
  stored only with their values) and `exerciseNotes` keyed by exact exercise name.
  Versions 1–5 stay readable without writes. A backup note that differs from a
  saved note is skipped and counted; sync turns body and note differences into
  choosable conflicts. A fifth Supabase migration accepts schema6. Body data never
  feeds records, progress, volume or CSV.
- The web app is installable: `public/manifest.webmanifest`, `public/icons/`, and a
  generated `sw.js` that works offline after the first visit. It never handles
  other origins, uploads or video, never registers in the native app (removed from
  native copies by `mobile:sync`) and never calls `skipWaiting`. iOS may keep an
  installed app's storage separate from Safari, so users should back up first.
- Warm-up suggestions, elapsed workout time, reduced motion, a text-size choice
  and a weekly workout target are UI or device-local only. Q55 routine sharing and
  the body log and notes screens are still to be built.

### D-060 Independent utility batch Q42–Q48

- The user approved all seven recommended options while reserving Claude's
  then-unfinished Q34–Q41 work. This utility batch implements Q42–Q48;
  its draft Tasks46–52 numbers collided with D-058 and are retired.
- Named equipment profiles save unit, bar weight and inventory locally. Builder
  bounds are 20 profiles, with explicit load/delete and target drafts preserved.
- Running rest supports minus/plus 15 seconds. Custom whole minutes/seconds
  accept 1 second through 60 minutes and remain session-only.
- Exact-name favorites are saved on this device. Built-in equipment filtering
  retains custom-name search. These preferences stay outside workout backup/sync.
- Searchable Help opens from Home and describes implemented logging, routines,
  backup and current bench-video requirements without new analysis claims.
- Weekly reminders are opt-in and device-local, first due seven days after
  enabling. Builder choices are one-day snooze and seven-day dismissal. Due
  reminders appear on Home and Backup. Navigation and export requests leave the
  reminder due; Mark as done explicitly confirms the user kept a file and
  schedules the next week.
- Malformed/unsupported settings are preserved. Profile/reminder storage failure
  retains explicit screen-only fallback until unmount. Favorites use a shared
  session fallback. Device-local utilities remain separate from the schema6
  workout library.

### D-061 Six-exercise video analysis direction

- On 2026-11-08 the user chose six exercises for the vision feature: bench press,
  machine chest press, seated cable row, biceps curl, triceps pushdown and shoulder
  press. Other exercises wait until these work. This widens D-014's bench-only scope
  for planning.
- Proposed, not accepted: the [design](superpowers/specs/2026-11-08-multi-exercise-analysis-design.md)
  and [plan](superpowers/plans/2026-11-08-multi-exercise-analysis.md). These cover
  per-repetition 2D observations, with the exercise picked by the user, no form
  score, and session-only results. The drafts remain unapproved and now require
  feasibility-led revision; answering their original three questions alone is
  insufficient for implementation approval.
- Evidence correction, 2026-11-08: the original search assertion "No downloaded
  model fits" did not establish that no relevant learned models exist. MediaPipe
  remains the implemented pose extractor; alternative/temporal models require
  task-specific evaluation. Follow the [feasibility reference](engineering/FEASIBILITY_AND_RISKS.md)
  for data access/rights, independent labels, early phone checks and model value.
- The project restriction on non-commercial datasets remains private authorized
  evaluation only, never committed or shipped; verify the actual source terms
  before even that use. No pose transmission, paid inference or trained-model
  implementation is approved by this correction.

### D-062 Offline synthetic-tested ML foundation tooling

- On 2026-11-08 the user authorized a bounded, local, data-independent ML
  foundation: dataset/annotation validation and participant-separated splits,
  an offline evaluator with deterministic baselines, versioned features with
  app parity checks, and a compact PyTorch TCN scaffold. It lives in
  [`ml/`](../ml/README.md), is never imported by the app and is tested only on
  synthetic data. These are controlled experiments toward E2/E5/E6/E7; they
  pass no feasibility gate.
- Accepted rules: versioned JSON contracts that reject unknown versions and
  keys; human data and its outputs stay outside every checkout or under
  ignored `ml/private/`/`ml/runs/`; file provenance must match the manifest and
  `consented-private` needs a `consentRef`; methods are scored on dev, the test
  partition only on explicit request; matches through unobserved input are
  reported, and tuning counts them as misses. Behavior changes get a new config
  version. Every threshold is an unvalidated placeholder.
- Not approved by this decision: collecting or transmitting human footage or
  pose traces, real-data training, accepting agreement/improvement criteria,
  adding the model to the app, GPU/remote inference or spending.

### D-063 In-app rep labeling and local study-file export

- On 2026-11-09 the user authorized a "Label reps" panel in the video player
  for the accuracy study (E1/E2): marks for rep start, bottom, bottom not
  visible, rep end and stretches that cannot be labeled, placed at the video's
  own clock by buttons or S/B/N/E/H keys and checked live by the same rules as
  the offline CSV reader.
- Blind labeling: the panel hides the pose overlay, coverage badges and elbow
  chart. Showing them, or closing the panel, saves labels as model-assisted;
  the annotator also states whether they saw the overlay before and whether
  they saw anyone else's labels. The app cannot verify those statements.
- Saving happens only on an explicit tap through the existing local
  download/share path: `gymbro.annotation` JSON, a marks CSV whose comment
  lines repeat the annotator's answers, and a `gymbro.pose-trace` JSON without
  world landmarks. A consent reference is required. Nothing is uploaded or
  persisted; unsaved marks use the app's leave guard and end with the clip.
- Not approved: showing rep counts or scores, persisting labels or pose data,
  uploading them, or using them for training. Known limit: a native share
  leaves its cache copy until the OS clears it, as for backups.

### D-064 Offline PC video-to-pose extraction tooling

- On 2026-11-16 the user authorized the bounded `extract-pose` developer command
  in `ml/`, using MediaPipe Python 0.10.35 on CPU and the app's shipped local
  `public/models/pose_landmarker_full.task`. PyAV 16.1.0 supplies decoding;
  dependencies are optional and installed only in the worktree's own venv.
- Preserve `gymbro.pose-trace` v1 and strict feature-reader compatibility.
  Sample against media-time targets, but export actual decoded presentation
  timestamps relative to stream start, named in provenance; app exports still
  use requested browser time. Deduplicate repeated source frames, retain missing
  poses as null, and omit world landmarks. No interpolation or invented times.
- Enforce the app's file/duration/dimension bounds, release decoder/model on
  every exit, require private consent references and guard human output paths.
  Refuse output aliases of the source video. No upload or model download.
- Evidence is synthetic-only. The same model/version does not establish landmark
  parity across runtimes, delegates or decoders. No accuracy, phone performance,
  real-data training, app integration or gate acceptance is authorized; G1–G8
  remain NOT RUN. The product ships as iOS/Android apps; this is developer tooling.

### D-065 Multi-exercise observations and phone-only product

> **Replaced in part** (2026-12-23 and 25): phone-only, and no rep counts or
> takeaways. See D-072 and D-077.

- On 2026-11-16 the user replaced D-014's bench-only and D-061's six-exercise
  direction with about 30 common exercises: the fixed 31-entry catalog in
  `ml/gymbro_ml/exercises.py`. The product ships only as iOS and Android apps;
  PC/browser runs are development checks, not product deliverables.
- `feat/app-multi-exercise` mirrors the catalog in TypeScript. All entries stay
  `unvalidated`. The session-only picker starts empty; recommended view and note
  are filming advice, never automatic camera verification or accuracy evidence.
- Five image-pixel interior angles (elbow, shoulder, hip, knee, ankle) follow
  the existing elbow reason codes and Python joint triples. One body side uses
  higher pooled median visibility over the clip's seven side landmarks; ties or
  no evidence choose left. The chart/summary show the chosen exercise's main
  joint, raw timestamps, unavailable observations, gaps and observed extrema.
  Camera-dependent projected 2D angles are not anatomical range of motion.
- Both runtimes check the shared synthetic catalog and body-angle goldens;
  angle answers agree within 1e-9 degrees. Legacy elbow measurements/parity remain unchanged. This is an
  unvalidated observation interface, not a feasibility gate pass or an ML model
  integration. No rep detector, phases, scores, technique tips or judgments.
- D-063 labeling stays in memory, hides model output until explicitly revealed,
  retains marks when exercise changes, uses an exercise-neutral draft rubric
  and adds the chosen id to CSV comments. JSON contracts are unchanged. Saving
  still requires an explicit local download/share tap; nothing is uploaded.
- D-039 links remain restricted to the existing bench-set names and three IDs,
  with permanent detachment and no persistence. Linked clips fix the picker to
  Bench press. A pending set never relabels an already open clip. Widening set
  linking is a follow-up requiring its own bounded work.

### D-066 Session-only links for catalog exercises

- On 2026-11-16 the user authorized widening set linking while keeping Claude's
  ML work isolated. This supersedes only D-039/D-065's bench-only link boundary;
  the fixed 31-entry catalog and all unvalidated observation limits remain.
- Any actual set in active workouts or history can request analysis. Exact
  normalized catalog display names/ids and existing bench aliases preselect the
  exercise. Never guess from search keywords. A custom name requires an explicit
  matching catalog choice before admission, or Analyze without linking.
- A request carries workout/exercise/set IDs and an exact logged-name snapshot.
  Recheck available, confirmed workout data at admission. Copy those values and
  the chosen catalog ID into session state; fix the choice while linked. A pending
  request never changes an already open clip's exercise or link.
- Confirmed deletion or exercise rename permanently detaches the clip. Restoring
  the record/name never reconnects it; unavailable/unconfirmed data never detaches
  it. Set values and position remain live, including saved-history navigation.
- No workout/backup/sync schema, persistence, media upload, model, dependency,
  analysis algorithm or ML-tooling changes are authorized by this extension.

### D-067 Label-time editing, exercise search and chart seeking

- On 2026-11-16 the user authorized all three proposed app usability features
  while Claude continues separate ML work. No ML changes are part of this slice.
- Edit a human mark's media time in seconds with Save/Cancel. Preserve its ID,
  event and existing metadata; accept only finite times within the clip. Reuse
  the chronological checks after saving; invalid event order blocks export.
  Unfinished edits block label export and changed drafts use the leave guard.
  Keep drafts/marks across panel closure and retain D-063 model-hiding rules.
- Search the fixed 31-entry catalog by name/id/group using the native selector.
  Filtering never selects or clears an exercise; retain the selected option
  outside results, report no matches and offer Clear. Preserve D-066 exact-name
  linking, custom-name choice and linked/pending locks.
- Tap/click the joint-angle chart to seek by its rendered width, clamped to clip
  time. Offer a keyboard slider through the existing player seek handler. Gaps,
  unavailable values and all unvalidated observation limits remain unchanged.
- No export format, storage, network, dependency, model, measurement algorithm,
  media ownership or native-plugin changes. Browser emulation is developer
  evidence; human accuracy and physical-phone behavior remain unverified.

## Specification-author defaults and later acceptance

The numeric input bounds, timeouts, and sampling/display tolerances in [spec.md](../spec.md) were specification-author proposals, accepted as initial configurable guardrails with D-013. They remain engineering choices, not performance measurements or validated confidence thresholds.

## Open prerequisites

- A real side-view bench-press fixture with permission/license and privacy handling is needed before real-video acceptance can be demonstrated.
- The available first phone is recorded in D-023; its OS and actual Safari/native
  acceptance remain to be established. A broader supported-device matrix is unverified.
- Exact measurement definitions, quality thresholds, evaluation references, and dataset methodology belong to later bounded specifications.
- D-044 authorizes the bounded Supabase accounts/sync implementation. Cloud
  project configuration, email delivery and real device testing remain open.
  Backend video processing, video retention, database deployment, custom
  training and multi-camera work remain unapproved future work.

### D-068 Private evaluation on unlicensed public footage and generic rep detection

- On 2026-11-16 the user chose to evaluate offline on public research datasets
  without asking authors for permission, because the project is non-profit.
  Footage with no stated licence gets provenance kind `public-unlicensed`. It
  is stored only outside every checkout, is never committed, redistributed or
  uploaded, and a model trained on it is an experiment artefact, not shippable.
- The offline detector is exercise-agnostic: `body-angles-2d` v1 features, the
  catalog's main joint and turnaround direction, a relative-threshold state
  machine (`relative-state-machine` v1) and a cycle-phase TCN for datasets that
  label only where each repetition starts and ends. All thresholds and the
  network configuration are unvalidated, versioned configuration.
- First measurement (RepCount videos from the PoseRAC bundle; 533 train and 89
  dev recordings of six exercises; test partition unread) is recorded in
  STATUS. It is a measurement on one dataset with uncontrolled camera views and
  unknown identities, not accuracy evidence, not a feasibility gate result and
  not approval to integrate any detector or model into the app.

### D-069 Workout log size limit from backup and cloud bytes

- On 2026-11-27 the user asked to fix the large-backup restore failure. The
  Task 14 bound "serialized document <=1,000,000 characters" was reached at
  about 430 realistic workouts, long before the 1000-workout bound, after
  which every save failed with a generic message.
- The library now fits when its JSON is <=1,000,000 characters (so every
  record valid before stays valid) or when both its backup-file bytes and its
  exact Postgres `jsonb::text` bytes are <=4,128,768 (4 MiB minus 64 KiB),
  measured by `src/core/librarySize.ts` and checked against PostgreSQL 17 by
  `npm run test:sync-db`. The 1000 completed workouts bound and all other
  bounds are unchanged; history is still never pruned.
- Full-log, oversized-file and failed-merge refusals use specific messages
  that say nothing was changed; Home shows a note at 90% of either limit.
- Legacy exception: a record within the old cap whose exponent-form numbers
  expand past the cloud limit stays readable and savable but cannot sync, as
  before; sync now says so locally.

### D-070 Native safety copy of the workout library

- On 2026-11-28 the user accepted option A of the
  [storage proposal](superpowers/specs/2026-11-28-workout-storage-design.md)
  ("if the safety copy is recommended, then yes"). Per-workout records
  (option B) wait for iPhone timing.
- On a phone, each library (guest or account) keeps a safety copy in the
  app's private `Directory.Library` folder: the backup format wrapped with
  its library revision, in two alternating files named by a hash of the
  library name. Saves are coalesced (one write about 3 s after the last
  change) and pending changes are written when the app is hidden. Browser
  runs keep no copy. Nothing is uploaded.
- When the copy has records and the opened library is empty or older, or a
  copy file exists but cannot be read, writes are held and Home offers to
  restore (the normal additive restore) or replace (confirmed). A hold file
  keeps the offer across launches until the person chooses. "Not now"
  leaves a visible paused line.
- Limits: deleting the app deletes the copy; device backups include it;
  write cost and the iOS/Android behavior are unverified on a phone. A
  library that fails to load gets the rescue file, not a copy offer.

### D-071 Endurance coaching through Vega

> **Replaced in part** (2026-12-23 to 26): scope, accounts and data. D-073 lists
> what still holds; see also D-074.

- On 2026-12-11 the user accepted the recommended choices of the draft that
  followed the independent Vega review (A: phone apps, B: separate Vega
  accounts, C: limited coach text, D: no self-rated confidence). Until now
  Endurance was a development-only prototype (`/vega-api` dev proxy, local
  Vega, mock coach) with no decision behind it.
- Scope: Endurance becomes an optional part of the iOS and Android apps,
  limited to watch-file import, the weekly training log and the coach insight
  for one activity. Vega's coach chat, weekly plans, admin review queue and
  its own web app are not part of GymBro. Guest gym logging and on-device
  video analysis never depend on Vega; the app contacts Vega only after a
  person opens Endurance and signs in.
- Accounts: an Endurance athlete signs in with a Vega account, separate from
  the optional Supabase account of D-044, and the screen says so. Every
  request is bound to the athlete shown on screen; sign-out, an expired
  session or another athlete's sign-in clears that athlete's data from the
  screen and refuses any pending upload. The builder chooses how the phone app
  proves the athlete (cookie or token) and records it in the native design.
  One combined sign-in needs its own decision before any public release.
- Data leaving the phone: a FIT, GPX or TCX watch file goes to Vega only after
  the person confirms that file. It can hold a GPS route, heart rate and
  times, and Vega keeps it until the athlete deletes it. Vega also stores an
  email, a password hash and optional profile details (sex, birth year,
  maximum heart rate). GymBro never sends Vega videos, pose data, gym workout
  records or Supabase data. Observed in current code: Vega's coach model gets
  only computed metrics, not the raw route. Before Endurance ships, the app
  offers Vega's account deletion and data export (the App Store requires
  in-app deletion for accounts an app lets people create).
- Coach text: a narrow exception to D-002's ban on model-invented feedback,
  for endurance training only (never lifting technique or video). It covers
  only text that passes Vega's check that every cited number and comparison
  matches the computed facts. Each insight is labelled as AI-written ("Demo
  coach" for the mock) and shows the data it used; no medical,
  injury-prevention or diagnosis claims. Only `MODEL_PROVIDER=mock` is
  authorized; a real model (such as Gemini on Vertex AI, billed to the user's
  Google Cloud account) needs its own decision.
- Confidence: the app does not show the model's self-rated confidence, which
  is not a measured accuracy (D-002). The computed "not enough earlier
  activities" note stays.
- Hosting: no hosted Vega service is authorized. Native work uses a local,
  synthetic-data test service the user controls. The class VM, the GitLab
  class repository and any cloud deployment are out of scope; Vega changes
  stay inside `vega/` in this repository.

## Direction from the December 2026 design sessions

Recorded 2026-12-26 by Claude Code (Opus 5.6) from the user's own answers. A
suggestion the user has not answered is under D-080, not here. These entries
set direction. They do not claim that anything is built, and D-002's evidence
rules, the on-device video rule and existing tests still apply to the work.

### D-072 An overall health app on phone and web

- On 2026-12-23 the user called it "a mega app now" and said it is for everyone,
  not one kind of lifter. On 2026-12-26 they called it an overall health app.
- On 2026-12-23 they made it both a phone app and a website with different jobs:
  the phone for the gym and daily tracking, the website for analysis on a big
  screen. This replaces D-065's phone-only product.
- On 2026-12-26 they chose **Narova** ("a new you") as the app's working name,
  because "GymBro AI" sounds a little funny for an overall health app. They
  wanted a name about health that is easy to say. The code used it from D-082.
  D-087 replaced it with Sorma on 2026-12-31.
- The app is free for everyone to use, with no paid features (2026-12-26).
- Avoid spreading too thin (2026-12-25): no food tracker and no copy of Strava.
  Food, cardio and workouts from other apps come through Apple Health. A direct
  food-app connection and a direct Strava link were considered and not chosen.
- No gamification and little reading (2026-12-25): "a powerhouse of health",
  with details one tap away.

### D-073 One coach for the whole of fitness

- On 2026-12-26 the user renamed the coach from Vega to **Mitra**, "friend" in
  Sanskrit. Nothing in the code is renamed.
- On 2026-12-25 the user said the coach (Vega in the code) is not only for
  endurance: it also advises on gym progress and general fitness.
- The same day they replaced the planned Endurance button on Home with the
  coach, after asking whether Strava already solves endurance. A separate
  Endurance section was turned down. Cardio progress sits behind the heart on
  the body (D-076).
- On 2026-12-26 they chose that people choose how the coach talks to them,
  rather than one voice for all. They pick in setup and can change it later.
- First version (2026-12-26): the coach remembers you, adjusts your plan, does
  things for you and is honest about its limits. Linking patterns across data
  and speaking up first come later.
- D-071 still holds for: no real AI model and no hosted service without a new
  decision, no medical claims, cited numbers checked against the data, no
  self-rated confidence, and account deletion and export before release.

### D-074 One account, one set of data, sign-up first

- On 2026-12-23 the user said the gym and coach accounts, and their data, should
  each be made one. This replaces D-071's separation.
- On 2026-12-25 they chose sign-up at the start, wanting private data protected.
  Offering an account only when useful was turned down. This replaces guest
  first use (D-031, D-044).
- D-032's rule that videos are never uploaded stands. That pose data also stays
  on the device is an assumption the user has not confirmed. What syncs was
  settled on 2026-12-27 (D-083).

### D-075 Phone opening, setup and Home

- Opening (2026-12-25 and 26): a sculpted body wakes up and fills the screen
  with only a varied greeting, then Home appears. Reopening mid-workout goes to
  the current set. Going straight to today and a pulse line were turned down.
- Setup (2026-12-25 and 26): sign up, goal, days a week, how to split them,
  about you, optional injuries, Home. Offer common training splits, a custom
  one, or none, because people train in different ways.
- Home (2026-12-25): the body, one line from the coach, a main Lift button and a
  small Check form option. Days trained this week opens past workouts. Three
  equal tiles, stacked cards and showing the day's workout as Home's title were
  turned down.
- A You page (2026-12-26) holds goal, plan, units, Apple Health, Face ID lock,
  sign out and account deletion.

### D-076 Lifting flow and progress on the body

- Flow (2026-12-25): Home, Lift, choose a workout (the coach's pick, repeat
  last, start new or a saved one), arrange the exercise list, Start workout, log
  sets, summary. The list was added because the app should not force the first
  exercise on someone who wants another.
- Logging shows one set at a time, with values filled in, one Done button and
  automatic rest. Warm-up sets, effort and supersets stay available.
- The body is the progress screen (2026-12-25 and 26): tap a muscle for
  strength, the heart for cardio, or the brain for rest, which opens on last
  night's sleep.

### D-077 Check form gives a takeaway

- On 2026-12-25 the user chose a replay plus a takeaway, such as "Rep 6 was
  higher", over a replay alone: "that was the whole point of the video recording
  thing". The takeaway jumps to its rep and shows the measurement.
- The app should name the exercise itself, and people can correct it. Check form
  opens from Home or from a set being logged.
- D-002 still applies: no form scores, and say so when the video cannot support
  an answer. Builder rule, stated to the user: show only the replay until
  takeaways pass a test on new clips.
- On 2026-12-26 the user said internet videos can be used for testing, so they
  need not film their own. The latest finished test had 43 squat clips: 14
  counted, all correctly, and 29 declined. No takeaway has been validated.

### D-078 Black with ivory light, and a landing page

- On 2026-12-26 the user picked black with ivory light and a metallic body, for
  the landing page, with the phone app to follow. Light grey with red, white on
  blue, and five earlier looks (including one called Chalk and iron) were turned
  down. Highlighted muscles are drawn as red muscle.
- On 2026-12-23 they asked for a landing page in place of the welcome pop-up. On
  2026-12-26 they liked one body guiding the visitor down the page, starting at
  the head, with short text, things to try and "read more" on a tap. The page is
  not final, and PR 2's earlier design was not approved.
- Quality bar (2026-12-26): work should feel made by an experienced team of
  designers, developers, writers, nutritionists and trainers. Builder rule:
  never claim that such experts made or reviewed it.

### D-079 Working agreements

- On 2026-12-23 the user asked that every merge be put to them first; after a
  yes, the agent reviews and merges. This covers fast-forwarding `master` too.
- On 2026-12-25 they said some existing code may be bloated and should at some
  point be woven into one app. On 2026-12-26 they agreed to sort it into keep,
  rework and remove. The first removals are in D-082; anything further still
  needs their yes.

### D-080 Open questions, not decisions

- Which AI runs the coach. The aim is no cost per message. The current proposal
  is Apple's on-device model first, with the AI behind the coach swappable.
- What may be sent to the coach's AI. What syncs is settled in D-083.
- The laptop Home and signed-in website, which are not designed.
- What people who only do cardio get, now that Endurance has no button.
- How accurate form check must be before people see it.
- Whether Apple or Google sign-in joins the emailed code (D-083), and what
  Android uses in place of Apple Health.
- What happens to draft PRs 2 and 3, whose designs were not approved.

### D-081 Squat count in development builds

- The first step of D-077's counting. The user approved merging PR 5 on
  2026-12-27.
- Under a back squat replay, development builds may show a rep count and buttons
  that jump to each rep. When the tracking is unclear the app refuses and says
  why. Released builds contain none of it.
- If a rep may be missing, a note beside the total should say so. Known gaps: a very
  shallow rep while the hips or shoulders are hidden, or one whose hips and
  shoulders reach the bottom more than half a second apart.
- Not included: naming shallower or deeper reps, other exercises, scores and
  technique findings. The user wants such takeaways (2026-12-25), but they missed
  8 of 20 uneven reps and no naturally uneven set has been tested.
- Before release: real iPhone videos, more weighted sets, and a rarer note. It
  appeared on 82 of 126 right counts, too often for people to keep reading it.

### D-082 Build order, first clean-up and the names in code

- On 2026-12-27 the user approved this build order: the 3D body on iPhone,
  clean-up, storage and sign-up, the lifting flow, opening and setup, Apple
  Health and progress on the body, Mitra, the website, Build your body, then
  Check form.
- The same day they approved the clean-up's first part. The development-only
  Endurance and coach demo screens are gone, with the Vega client, its dev proxy
  and the coach request plumbing: they served a separate account and server that
  D-074 replaces. This ends D-071's screen; `vega/` itself stays until Mitra
  works.
- Kept for Mitra: the evidence adapters, `modelInput`, `modelResponse` and
  `tests/coach/`. Nothing in the app calls them yet.
- "Label reps" (D-063) is now in development builds only. It is a study tool,
  and people training have no use for it.
- `src/core/names.ts` holds the names Narova and Mitra. The app id
  `com.gymbroai.app`, database names, storage keys and file formats keep the
  earlier name, because renaming them would strand saved workouts and old
  backups. The app id can only change freely before the first store release.
- Turned down for now: removing guest use, the welcome pop-up or `vega/` before
  their replacements work.

### D-083 Storage, sign-up and what syncs

- On 2026-12-27 the user agreed that workouts and progress sync to the account
  while videos and body measurements stay on the device. The reason given was
  that the website's analysis screen needs the workouts. The same day they said
  to use Supabase for it.
- The points below are Claude's design choices within that answer. The user has
  not been asked about them one by one.
- Synced: workouts, routines, goals, exercise notes and the training answers
  (goal, days, plan, coach voice). Never sent: videos, pose data, the body log
  and personal details. The app removes them before a write, and the database
  refuses a library that carries a body log.
- The app opens on sign-up with a 6-digit emailed code (D-074). A remembered
  account opens at once, also offline. Builds without a configured service keep
  working on the device alone, so development does not need an account.
- Sync runs by itself, and the preview and conflict screens are gone. Edits to
  different records merge. When two devices changed the same thing, no logged
  set is dropped. The app does not ask people to choose, because that interrupts
  training with a question they cannot judge.
- Workouts logged before signing in are offered once, never added silently,
  because a phone can be shared.
- Deleting the account removes the sign-in, the synced library and that
  account's records on the device. Workouts from before signing in stay, and
  the confirmation says so.
- Schema 7 adds timed sets, shoulder and calf measurements, personal details and
  training answers. Older libraries and backups still open.
- Not chosen: passwords, which are one more thing to lose and protect, and Apple
  sign-in for now, which needs a paid developer account.

### D-084 The lifting flow, as built

- On 2026-12-28 the user said yes to starting this step of D-082's build order.
  It builds D-076 in D-078's look: Lift, choose, arrange the list, log one set at
  a time, rest, summary. The app reopens on the set that is next (D-075).
- The points below are Claude's choices within the approved mockup. The user has
  not been asked about them one by one.
- Until Mitra, plain rules in `src/core/liftPlan.ts` stand in, and nothing is
  signed as Mitra's. The first suggestion is the workout done longest ago among
  the last six weeks' workouts. The summary suggests one weight step more only
  when every planned set of the main lift was done at one weight.
- Until first-time setup, the figure comes from the saved About you answer or
  else is the man, nobody is asked about injuries, and someone with no history
  is offered a full body day of three sets of eight or more.
- Until Apple Health, nothing on these screens uses it.
- "Film this set" is "Check form" on the rest screen, because a video is linked
  to a set that has been saved.
- The earlier one-page workout screen stays as "Full form". Removing it needs the
  user's yes.
- Not chosen: saving a workout while it is still being arranged, because looking
  at a plan should not start one; and guessing a starting weight from body size,
  because that would be an invented number. It starts at an empty bar or a light
  weight, and says so.

### D-085 The app opening and setup, as built

- On 2026-12-31 the user said yes to starting this step of D-082's build order.
  It builds D-075's opening and setup in D-078's look. The body wakes up; the
  first time, setup asks for goal, days, split, anything to work around and
  About you; then a greeting over the whole body leads Home. Every question can
  be skipped.
- The points below are Claude's choices within the approved mockup. The user has
  not been asked about them one by one.
- Later openings play the body and a greeting for under four seconds, and a tap
  skips it. A page reload does not replay it, and a workout in progress opens at
  once. A body that cannot be drawn is not waited for.
- With an account, the opening waits up to six seconds for the first sync, so a
  second device does not ask again for the goal and plan. It does ask what to
  work around and About you, because those never leave a device (D-083).
- "Build my own" offers tapping the body and choosing or typing. An exercise the
  app does not know asks which muscle it is for.
- Lift now offers the plan's day done longest ago. Workouts the app builds swap
  the lifts that commonly load a named area, and say so. This is a plain list in
  `src/core/trainingPlan.ts`, not medical advice. Exercises a person chose for
  their own plan by name are never swapped.
- Answers are changed later under Settings, You and your plan.
- The three-step intro no longer opens by itself, since setup replaces it. It is
  still in Settings; removing it needs the user's yes.
- Not included: introducing Mitra and choosing its voice, until Mitra exists;
  filling in from Apple Health; the new Home.
- Not chosen: waiting longer than five seconds for the body, because a slow phone
  would hold people up; and asking everything again on each device.

### D-086 The phone Home, as built

- On 2026-12-31 the user said yes to starting the new Home. It builds D-075's
  phone Home in D-078's look: the body, the days trained this week, one line
  about what is next, a wide Lift and a small round Check form.
- The points below are Claude's choices within the approved mockup. The user has
  not been asked about them one by one.
- Tapping a muscle, or its name beside the body, lights it and shows the lift
  trained most often for it over the last 120 days, the sets this week and when
  it was last trained. The other muscles and All progress are one tap further.
- Tapping the line gives its reasons as plain facts from the log and opens that
  workout's list. Nothing starts until Start workout.
- With a workout in progress, Home shows its sets done and Resume workout.
- The body has no pointers for the heart or the mind until Apple Health brings
  real data (D-075), and no line is signed as Mitra's.
- Home shows no tab bar, as in the mockup. The days trained open History, Check
  form opens Analyze, and Routines is now a row in Settings. The other screens
  keep the tab bar, where the first tab is now called Home instead of Workout.
- The gear stays at the top right until the You page exists.
- The old Home's routine list, Repeat last workout and last workout are gone from
  it. Lift offers the first two and History has the third.
- One figure is shared by the opening, Home and the lifting screens, so it moves
  from one to the next without loading again. If it cannot be drawn, Home shows a
  button for each muscle.
- Not chosen: a chart that starts at zero, because small gains would look flat;
  and one number for a bodyweight exercise done both with and without added
  weight, because no single number shows its progress.
- Not included: the laptop Home, the You page, Apple Health.

### D-087 The app is named Sorma

- On 2026-12-31 the user chose **Sorma** as the app's name, in place of Narova.
  They had asked to compare it with Surova and said "sorma is good".
- Also considered that day and not chosen: Surova and Surma, and a set of
  Sanskrit and strength-themed names.
- The coach stays **Mitra** and the tagline stays "Your second set of eyes."
- The app and current documents show Sorma, and exported file names start with
  `sorma-`. The app id, stored data and file formats keep the earlier name, as in
  D-082, so earlier backups and routine files still open. Earlier dated entries
  keep the name in use when they were written.

### D-088 Sign-up, Settings and the account page in the new look

- On 2026-12-31 the user asked to "clean the ui ux so that it matches wiht our
  app" about sign-up. The points below are Claude's reading of that.
- Sign-up, the question about earlier workouts, the account page, the Settings
  sheet and the sign-out and delete questions use the black and ivory pieces in
  `src/lift/lift.css`, in both appearances.
- Sign-up shows the same 3D figure as setup, so it leads into it. The still
  picture it used is gone. Without a figure the page still works.
- Settings is opened from the black Home, so leaving it blue would have kept the
  break on the way to Account. Its places come first and its two preferences
  last. Their explanations are now read only by screen readers.
- In the delete question, Keep it is the button that stands out. A filled Delete
  was turned down because it draws the thumb to the one step with no way back.
- History, Progress, Analyze and the other pages kept the earlier look at this
  step; D-089 changed the first three.

### D-089 History, Progress and Analyze in the new look

- On 2026-12-31 the user said yes to giving History, Progress and Analyze the
  black and ivory look, as the last main screens still in the old blue.
- They use the colors of `src/lift/lift.css` in both appearances, as Home does,
  and keep the tab bar. What they record and count did not change.
- The workout summary and the correction form are included, because they open
  from a saved workout and would otherwise turn blue halfway.
- Longer notes on how Progress counts moved behind a tap, following the user's
  2026-12-25 wish for reading "on a click of a button". Filming advice and the
  limits of the video estimates stay in view, because people need them first.
- On a saved workout, Repeat workout comes first and is the one filled button.
- The pose lines are ivory with a dark edge, so they show on pale clothes too.

### D-090 Exercises not to suggest

- On 2026-12-31 the user asked for a way to keep exercises they never do out of
  the suggestions, such as overhead triceps work with dumbbells or skull
  crushers. They said yes to a "Don't suggest this" option on any exercise, with
  a swap for the same muscle, adding it by hand still allowed, and undo in
  Settings.
- The points below are Claude's choices within that answer. The user was told
  the main ones before they were built.
- It applies to workouts the app builds, days of the plan and the workout offered
  as next. "Repeat" and saved routines stay as they are, because the person picked
  those. A plan day follows a later mark even where they chose the exercise by
  name; choosing a marked exercise for a new plan takes its mark off.
- Different spellings count as one exercise only when they clearly are, such as
  "Pull ups" and "Pull-up". "Bench Press (Dumbbell)" is not "Bench press".
- A triceps lift is replaced only by another triceps lift. When nothing is left
  for the muscle, the exercise is left out. During a workout the option changes
  later suggestions only, not the workout in progress.
- The names sync with the training answers as `training.avoid`, so phone and
  laptop agree. Two devices' marks merge one name at a time. This is schema 8 and
  needs its Supabase migration before a schema 8 app can sync.
- Not chosen: working out what someone avoids from what they have not logged,
  because that cannot tell "I avoid this" from "I have not tried it yet".

### D-091 Corrected mistakes must not come back

- On 2026-12-31 the landing page showed the 3D man's fingers as they were before
  their approved repair. The user asked that corrected mistakes never return,
  anywhere in the codebase.
- The cause was a second copy of the body, made before the repair.
- The list is in [AGENTS.md](../AGENTS.md#mistakes-that-must-not-come-back), because
  Claude Code and Codex both read that file first. Each new correction adds a line,
  and a test where one can catch it.
- A body file cannot ship until it is checked and listed in
  [BODY_FIGURE.md](BODY_FIGURE.md#changing-or-copying-a-figure).
- Not chosen: a separate page for the list, because a tool has to remember to open it.

### D-092 Apple Health, read on the phone

- On 2026-12-25 the user said other apps' data should arrive through Apple Health,
  on 2026-12-27 they approved it as the step after Home, and on 2026-12-31 they
  asked that no other important Apple Health metric be missed.
- The points below are Claude's choices. The user has not been asked about them
  one by one.
- Read: sleep and its stages, breathing rate, wrist temperature, mindful minutes,
  daylight; resting, walking and workout heart rate, variability, recovery, cardio
  fitness, blood oxygen; workouts, steps, distance, exercise minutes, active
  energy; energy eaten, protein, carbs, fat, water; weight and body fat.
- Left out: reproductive health, ECG, blood pressure, glucose, symptoms, medicines
  and clinical records. They are medical or intimate and no screen needs them.
- **Nothing read is ever saved, backed up, synced or sent.** The app reads again
  each time it opens and remembers only that Health is on. Apple's review rule
  5.1.3 bans Health data in iCloud, and files saved on an iPhone go into its
  iCloud backup. Giving any of it to Mitra's online model needs a new decision.
- Read only. Writing finished workouts to Health is a separate step.
- Nothing is judged. A number stands beside the person's own usual, the middle of
  their last 28 days, once there are seven. iOS never tells an app that reading
  was refused, so the page says so without guessing.
- One sleep source is used for each night, and a workout recorded by two apps
  counts once. Daily totals come from Health itself, which already removes repeats.
- Apple's list of capabilities gives HealthKit to free developer accounts. Whether
  a sideloading tool passes the permission on is untested, so the Mac build now
  makes two iPhone packages: a plain one, and one that carries the permission.
- Not chosen: saving a copy for quicker starts or longer history, because of the
  iCloud rule; and a daily readiness score, because nothing supports one.

### D-093 Mitra, the first version

- On 2026-12-27 the user approved a first version that remembers, adjusts the plan
  and says why, does things when told, and knows its limits. Connecting sleep, food
  and training, and speaking up first, come later. People choose how it talks.
- On its AI the user said "for now yes" to the free iPhone AI by default, with the
  option to connect one's own ChatGPT or paste a key, and expects problems to solve
  later. This is the decision D-073 asked for before any real model.
- The points below are Claude's choices. The user has not been asked about them
  one by one.
- **Rules first, AI second.** Plain rules in `core/mitraCoach.ts` answer what they
  understand, on every phone and offline. Only the rest goes to an AI, if there is
  one. Without one, Mitra says it isn't sure.
- **An AI never changes anything itself.** It words an answer or names one of a few
  actions, and the app carries that out with its own checks and words. An answer
  with a weight that was not in the facts, or that sounds medical, is not shown.
- **Danger comes before everything.** Self-harm, emergencies and medical questions
  get fixed words, and those messages are not sent to any AI.
- **What a connected account gets:** the question, goal, workouts in the plan and
  how the main exercises are going. Never the name, body details, sore areas, what
  Mitra remembers, Apple Health or videos. The settings say so. This settles the
  open question in D-080 for this version only.
- **Memory stays on the device**, outside the account, sync and backups, with each
  item listed and removable. The catch: it does not move to a new phone. Sore areas
  and exercises to avoid go in the records that already hold them.
- **A lighter or shorter day never becomes the plan.** The next workout is copied from
  the last one, so the usual sets and the exercises left out are kept on the device
  (`store/usualSets.ts`) and counted when the next one is planned.
- **A pasted key** lives in the iPhone's keychain for that device only, is never in
  the workout records, and is deleted with the account. Capacitor's debug log is off,
  because it would print the key and Health records.
- **ChatGPT sign-in is not in it.** OpenAI's sign-in for phone apps needs their
  approval, so for now it is a key from OpenAI or Anthropic, which costs its owner
  money for each answer.
- Not chosen: a chat history, because one question and answer at a time keeps the
  screen quiet and saves nothing private; Vega's code, because its team has not
  agreed to reuse; and the mockup's "What should I know about you?" step in setup,
  because Ask Mitra does that job and setup stays short.

### D-094 Sleep debt and the day's energy

- On 2027-01-01 the user asked for what the Rise sleep app does inside Sorma:
  "basically kind of like that rise app right? lets make that app inside as well".
  The future body of "What if I slept 8 hours for a month?" is a separate idea and
  is not built.
- The points below are Claude's choices. The user has not been asked about them
  one by one.
- **Sleep opens on Today:** the sleep debt, a line of the day's energy with its two
  peaks and the dip between them, the best time to lift and when to be asleep. The
  nights are one tap away. The light on the body follows the line, also while a
  finger moves along it.
- **Sleep debt** adds each night's shortfall against the sleep the person needs over
  14 nights, keeps 87% of it from day to day, and takes off what longer nights and
  naps pay back. So one short night never counts as more than was missed. The need
  starts at 8 hours, or 9 under 18, and the person can change it. A night without a
  record changes nothing, and neither does one under 3 hours, which is more often a
  watch taken off; the screen says when last night was left out. Fewer than seven
  nights show nothing.
- **Energy** uses the SAFTE fatigue model (Hursh and others, 2004) with its published
  constants, its clock set by the middle of the person's own sleep. It describes an
  average person, so it is called an estimate and has no number. With very mixed
  bedtimes it is left out. The three-process model was tried first and gives a flat
  midday, not the dip that studies find in some people.
- **Training:** the second peak is suggested, or the first after a short night,
  because a 2022 review (Craven and others) found that strength falls about 3% after
  six hours of sleep or less, mostly later in the day. After such a night, or with a
  whole night owed, a version with one set fewer of each exercise is offered beside
  the planned one. Nothing changes until the person picks it, and the weights stay.
  The next workout is copied from the last, so the usual number of sets is remembered
  on the device and comes back the time after. Another device, or Repeat in History,
  still copies the lighter one.
- This adds an estimate next to D-092's rule that nothing is judged. There is still
  no readiness score and no health advice. Nothing read from Health is saved; only
  the sleep need the person set and those set counts are remembered, on the device.
- Not chosen: working out the need from past nights, because how long someone sleeps
  is not how long they need; and changing the workout without asking.
- Not included: reminders at bedtime, the lighter offer under Lift.
- When Mitra has already made today lighter, a short night takes nothing more off.

### D-095 Meet the future you

- On 2027-01-01 the user said yes to a twin that lives ahead of the person: two
  futures side by side, trying a choice on it first, and predictions checked
  against what happened. They chose the line "meet the future you", and asked for
  goals that start easy and end with something amazing.
- The points below are Claude's choices. The user has not been asked about them.
- Home opens it. One body parts into two: the person if nothing changes, and with
  their plan, one more training day, or three weeks off. Under each is a range for
  a lift at the end of the month, of the season and of the year.
- The ranges come from the person's own log by the rules in
  [FORECAST.md](FORECAST.md). They are always called estimates. Nothing is stored,
  so this needs no change to saved data.
- "How close it would have been" reruns the estimate with only what was logged
  four weeks before recent workouts, and shows the misses too.
- Goals start with this week's training days and end at the top of the range.
- The brighter muscles mark the larger gain. The bodies had one shape at first; see
  D-100.
- Body weight goes twelve weeks ahead at most. It needs a birth year and a height,
  and is not shown to anyone 18 or younger or where those weeks reach underweight.
- Not included: sleep in the numbers, the single change that matters most
  tomorrow, Mitra speaking as future you, and goals by sport.
- Not chosen: one exact number, because it would look surer than it is; and
  storing each prediction, because the log can give the same check at once.

### D-096 The laptop Home

- The user asked for the body on the left and progress on the right, agreed to a
  slider through time (2026-12-27: "ok") and called the mockup a "good start".
- **When it shows.** A window of at least 1024 by 560 gets it in place of the phone's
  Home, in the same app and the same library. Nothing is published by this.
- The points below are Claude's choices, where the app has less than the mockup.
- **Muscles in place of Heart, Mind and Shape.** Apple Health and body measurements
  stay on the phone (D-083, D-092), so the laptop has no such numbers. It shows a row
  for each muscle with its main lift instead of made-up or empty rows.
- **The body keeps its shape** and "Compare with January" is left out until Build your
  body exists.
- **A week's line is plain facts** from the log, not signed as Mitra's.
- **The slider covers** the time since the first workout, from 12 weeks to a year.
- Ask Mitra (D-093) and the future you (D-095) open from it, as on the phone.
- Lift, Check form, History and Progress are at the top. D-103 gives the last three a
  laptop layout.

### D-097 A squat replayed on the 3D body

- The first version of D-077's form check and the last step of D-082's build
  order. The user chose a replay with a takeaway such as "Rep 6 was higher" over
  a replay alone, and expects the app to know the exercise (2026-12-25).
- The points below are Claude's choices.
- **Naming the lift.** When nobody has chosen an exercise, the app names a squat,
  a deadlift or a bench press from where the torso, hips and hands go, and stays
  silent otherwise. These are families: a front squat reads as a squat. A choice
  by the person always wins, and a video linked to a logged set is never renamed.
- **The replay.** A counted squat set plays on the 3D figure in step with the
  video. The figure copies only hip depth and timing, on a fixed scale (the hips'
  drop as a share of their own standing height), and the screen says so.
  Deadlifts and bench presses had no replay until D-106.
- **The takeaway.** A rep is named only when its depth clearly differs, by the
  limits tested on 2026-12-27: 12 of 12 takeaways were right, and 8 of 20 uneven
  reps were missed. A set that could not be compared is never called even.
- **Shown in the phone app, marked as a test** (the user's choice, 2027-01-01).
  Only the user has the app, and their gym videos are the real iPhone test that
  is still missing. This replaces D-081's limit to development builds. Before
  anyone else gets the app, the count and takeaway must be checked again. Not
  chosen: hiding them until more videos are tested.
- Nothing is saved. `squatTrace` holds only times and depths, so that a later
  feature can keep a squat without keeping a video or body positions.
- Not chosen: copying the whole body onto the figure. One camera does not
  measure depth toward it, so the back and knees would be invented.

### D-098 Build your body

- On 2026-12-27 the user put this in the build order, agreed to keep it for people
  18 and over, asked for a clear beta label and a way back to the standard sizes,
  and corrected two faults in the prototype: fingers that distorted and rings at the
  clothing edges. The points below are Claude's choices, not asked one by one.
- The figure takes height, weight and up to eight tape measurements. It moves until
  a tape round it reads each number. Missing ones are estimated from the US Army's
  ANSUR II survey and shown in gray.
- Hands follow the wrist in one piece, so fingers cannot bend. Smoothing spreads
  over the skin like heat, which leaves no rings where points are denser.
- Nothing new is stored. Height goes to personal details and the rest to the body
  log, only the numbers typed, and both stay on the device.
- No score and no ideal. Body fat is an opt-in range. The figure stops at about
  17 kg/m² and then suggests talking to someone.
- It sits behind Settings. Home and the lifts keep the standard figure, because
  other people can see those screens and the lift poses were not made for it.
- Not chosen: saving the estimates, because a guess would read as a measurement
  later; a forearm field, which the body log does not have; and side-by-side
  bodies, which do not fit a phone.

### D-099: Sore spots, life, two minutes after sitting, and your past squat

- On 2027-01-01 the user picked four ideas and asked for a basic version of each.
  They want value that other apps don't have. The points below are Claude's choices.
- **Sore spots.** People tap a joint on the body, or tell Mitra, and say how bad it
  is. It sets the same sore areas as D-093, so workouts go around it, and the spot
  glows red on Home until it is better. Each mark keeps its day, and the history
  lists the lifts logged in the three days before it, saying they aren't
  necessarily the reason. It can be shared as plain text, with a tap. It names no
  injury and always points to a doctor or physio for pain that is sharp, new or
  getting worse.
- **Life happens.** Exams, travel, fasting, a period or a busy time make workouts
  shorter, lighter, free of equipment, or rest, until a chosen day. The weekly
  target is hidden until then and nothing counts as missed. The app suggests a
  setting for each and the person can change it. It makes no claim about what a
  period or fasting does to strength.
- **Two minutes after sitting.** Four moves of 30 seconds for hips and neck, in
  the order the body lights up. It starts from a tap or from telling Mitra,
  because the phone's Health data has no measure of sitting.
- **Beside your past self.** A filmed back squat can be kept, and plays on a second
  3D figure beside a later one. They meet at the bottom, each at its own speed.
  The app starts with the squat closest to three months before. An old video works
  too, because its day can be set. Differences are facts, never "better", and a
  difference in depth is named only from about 11% of a leg's length, the limit
  found in the 2026-12-26 tests.
- On a laptop, Ask Mitra opens the same screens, and the spot glows there too.
- **What is stored.** Sore spots and life are in Mitra's memory on the device. A
  kept squat is a day, times, hip depths and the logged weight, in local storage
  for each account, at most 60. It is saved only on a tap. No video, file name or
  body positions are stored, and none of this is synced, backed up or sent to an
  online AI account. Deleting the account deletes it. Adding earlier records to an
  account brings both along.
- Not chosen: copying the whole body onto the past figure, because one camera
  doesn't measure it; guessing at sitting from step counts; reminders to stretch;
  and a cause or recovery time for a sore spot.

### D-100 The two futures have their own shapes

- This follows a suggestion in "Meet the future you" (D-095). The user has not been
  asked about the points below.
- The two bodies differ by the muscle size that training is likely to add, from
  measured averages in [FORECAST.md](FORECAST.md). A line says the difference as a range.
- It is drawn to scale. Between two and four days a week, a year makes one or two
  centimetres, which is hard to see, and the screen says so.
- For people 18 and over, by birth year or by their own word in Build your body.
  Everyone else sees two equal bodies. Someone who uses their own shape there sees it
  here as well, since this screen is about them and is opened on purpose.
- A switch draws the difference up to five times larger. It is off each time the
  screen opens, and a line under the bodies says how much larger.
- Not chosen: drawing it larger without being asked, because it would promise a body
  training rarely gives; and a change in fat or body weight, because the log cannot
  tell it and nobody should be shown a thinner self to aim for.

### D-101 Muscle areas drawn for Sorma

- Chosen by the user on 2027-01-01: the lit muscle areas and the slight swell of each
  muscle are our own outlines, drawn on the man and the woman, in place of an adapted
  atlas. Joint weights stay from MakeHuman (CC0).
- The skin moved by about 0.6 mm on average and 5 mm at most. Hands, face and hair did
  not move in any pose.
- Turned down: keeping the atlas's areas, and taking areas from another atlas.
  [BODY_FIGURE.md](BODY_FIGURE.md) has the sources and how to change an area.

### D-102 The landing page is a real page, not public yet

- The user asked on 2026-12-31 to turn the landing page mockup of D-078 into a real
  page under the name Sorma, and approved merging it on 2027-01-02. It stays private
  until they say otherwise: nothing publishes it, and it asks search engines to stay
  away.
- The points below are Claude's choices, not asked one by one.
- **A small site of its own in `site/`.** It shares code with the app and is never in
  the app's build, so its 4.8 MB of figures don't make the app larger.
- **It can't drift from the app.** Exercises, splits and units come from the app's
  code, Mitra's answers are checked against the app's own rules, and the body and
  hands are compared with the app's figures in a test.
- **It promises little.** The price is "planned to be free", form check is still being
  tested, and only videos and body measurements are described as not uploaded.
- Not chosen: a page inside the app, which would put its weight on every phone; and
  starting from the mockup's figure files, which have the fingers from before the
  repair.

### D-103 Laptop pages for History, Progress and Check form

- The user's role for the website is analysis on a big screen (2026-12-23), and asked
  for the laptop version to be polished (2027-01-02). The points below are Claude's choices.
- **One top line on every page** in a laptop window, in place of the phone's tab bar.
- **History and Progress keep their list on the left** and show the chosen workout or
  exercise beside it: the newest workout and the most trained exercise before anything
  is chosen. Turned down: stretching the phone's single column, which makes long lines
  and still needs a step back between two exercises.
- **Check form** puts the video beside the 3D figure, and the filming advice beside the picker.
- Lift, the future you and the other full-screen figures keep the phone's column, since
  logging belongs to the phone.

### D-104 One look on every screen, and less text before the content

- The user asked on 2027-01-01 that everything in the app work properly and read well.
  The points below are Claude's choices from a walk through the whole phone app, and
  they count once the user approves the merge.
- **Every screen is black with ivory light** (D-078). The Light/Dark choice only changed
  the screens that still had the older look, so it is gone, as is the old intro window
  that D-075 had already replaced. This settles the open question in D-080.
- **The content comes first.** History, Progress, Backup, Help, Routines and the full
  workout form put explanations behind a tap. Progress lists each exercise once, with its
  records on a page of its own, and the weekly target follows the plan's days until the
  person picks another.
- **Check your form asks for the video first**, because the app names a squat, deadlift
  or bench press by itself (D-097).
- Turned down: a light version of the new look, because no design for one was ever
  approved; and hiding the converted weight (≈ kg or lb), because Q40 chose to show it.

### D-105 Goals by what you train for, and the future you speaks

- On 2027-01-01 the user asked for "goals that change with your body": very easy on
  January 1 and something amazing by December 31, different for a swimmer, a runner,
  a yoga instructor, a trainer or an engineer, and by fitness and body. They also
  liked Mitra speaking as the future you. Both were left out of D-095.
- The points below are Claude's choices. The user has not been asked about them.
- Ask Mitra opens the goals, and "Meet the future you" shows the same ones. Saying
  "I'm a swimmer" sets them too. [FORECAST.md](FORECAST.md) says how they are set.
- Goals hold still for about a month. Moving them with every workout would mean that
  nobody ever reaches one.
- Only the choice and a distance the person gave are saved, in Mitra's memory on the
  device, where they can be taken out. No connected AI account gets them.
- The future you says "probably" and a range, and recalls only what the log holds,
  such as the longest break. Fixed sentences write it, not an AI.
- Not chosen: "March was the month we almost quit", because the app cannot know it;
  goals ticked off by hand, because the log already tells; and a weight goal from body
  weight for anyone not known to be an adult.
- "Meet the future you" now opens on a main lift. Where two futures hardly differ, it
  says so, and what stopping would probably cost.

### D-106 Deadlift and bench press in Check your form

- On 2026-12-26 the user asked for the squat's animation "for bench press and
  deadlifts" too. On 2027-01-02 both were built for the app the way D-097 does the
  squat. The points below are Claude's choices. They count once the user approves
  the merge. This replaces D-097's "no replay yet".
- **What counts as a rep.** A deadlift counts when the lifter stands up and the
  weight goes back down. A bench press counts when the hands come down and go back up.
  Three signals must tell the same story, or the app refuses and says how to film.
- **What one camera can't settle.** Standing up with and without the bar looks the
  same. A last stand with no lowering is mentioned on the screen, not counted. A stand
  without the bar before the last rep is counted, and only "How this works" says so.
  Someone standing over the bench is easier to follow than the lifter, so that video
  is refused, and the text says to keep the spotter. Nothing is said about the grip,
  the shape of the back or the bar touching the chest.
- **Takeaways.** A rep is named when it took at least 1.6 times as long as the others
  and half a second more, or clearly stopped lower. Neither is called a mistake.
- **The figure copies only how high the hands are, and when**, and the screen says so.
- **Marked as a test.** Both lifts need the same new check as the squat before anyone
  but the user gets the app. Evidence and its limits are in [STATUS.md](STATUS.md).
- Turned down: leaving the bench press out, because a video without a spotter in view
  reads well; counting a last stand as a rep, because it would sometimes count someone
  walking away; and following a second person, which the pose model is not set up for.
- "Train beside your past self" (D-099) stays with squats.
