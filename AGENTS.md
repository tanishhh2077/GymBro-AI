# Sorma: project instructions

## Read the latest decisions first

Before any product, design or feature work, read
[Read this first](docs/DECISIONS.md#read-this-first-direction-since-2026-12-23)
in the decision record. The user changed the product in December 2026, including
its platforms, accounts, coach, Home, look and names. Where a product rule below
is older and disagrees, the later decision wins. Apart from the names, a first
clean-up (D-082), storage and sign-up (D-083), the lifting flow (D-084), the app opening and setup (D-085), the phone Home (D-086), Apple Health (D-092) and the first version of Mitra (D-093), those changes are not built, so the
rest of the code still shows the earlier design. Add each new decision
there, with its reason, what was turned down and the date.

## Mistakes that must not come back

The user has already corrected each of these at least once. Read the list before
starting, and go through it again before showing any work. When the user corrects
something new, add a line here in the same change, and a test where one can catch it.
"(test)" marks what `scripts/past-mistakes.test.mjs`, `src/body3d/sameBody.test.ts`,
`src/body3d/fibres.test.ts` or `src/body3d/reshape/reshaper.test.ts` checks;
the rest needs your eyes.

3D body, in the app, the website, mockups and videos:

- **Old fingers.** They were repaired and approved, then came back from an older copy
  of the body. Start from `public/models/body/`, never from a mockup's file, and
  look at both hands up close, standing and in every lift, on the man and the woman.
  Shipped figure files must be listed in [BODY_FIGURE.md](docs/BODY_FIGURE.md) (test).
- Reshaping the body must not bend the fingers (test) or leave rings at the clothing edges.
- No stiff, helmet-like hair; it sways a little when the head moves (test for the sway).
- Chest, shoulders, arms and joints look natural, on the man and the woman.
- Worked muscles are red with smooth visible fibers, never jagged, white or cream, and
  have real depth, never like a flat picture stuck on the body (tests for the color,
  the fibers and the shared look). They look like flesh: uneven separate strands and a
  soft shine, not even cords, hard gloss or metal tendons.
- Clothes look like fabric with a hem, never like a tint on the skin (test for the shared look).
- Metal looks like a finished material, not glossy plastic.
- A shadow fades out on the floor; it never ends in a hard edge.
- Where text fills half a phone screen, show the face close up, not a tiny whole body.

Words and screens:

- No slogans or lines that sound like AI wrote them. Say what the thing does (test
  for the lines already turned down).
- Little text at first; more opens on a tap. No tutorial in a window over the screen.
- No streaks, trophies or other game features (test). No dropped names (test).
- Starting a workout offers a choice and never drops people into the first exercise.
- Nothing fiddly or generic: see [Visual design](#visual-design).

Working:

- Repair every copy of a thing, or make one copy, not only the one that was pointed at.
- Don't ask again what [DECISIONS.md](docs/DECISIONS.md) or
  [PRODUCT_DIRECTION.md](docs/PRODUCT_DIRECTION.md) already answers, and don't undo
  an accepted decision without asking.
- Ask before every merge. Show a design as a picture, not only in words.

## Development pace

The user requested a working full app sooner on 2026-11-05. These rules take
precedence over older documentation, review and check-cadence requirements.

- Prioritize small, usable end-to-end features. For ordinary features, use a
  short chat outline with acceptance criteria. Create separate design/plan
  documents only for consequential data, architecture or analysis decisions.
- Run focused tests while implementing. Run full tests, lint and build once on
  the completed code feature before integration. Re-run affected checks after
  fixes. Documentation-only edits need a diff/link check. Reuse applicable CI
  evidence for identical source instead of repeating it locally.
- Self-review ordinary changes. Obtain one fresh independent review for changes
  to saved data formats or storage behavior, import/restore, accounts/network access, media handling or
  analysis algorithms. Review supported failure cases. Defer speculative
  hardening and nonblocking polish to a short backlog instead of expanding scope.
- Update the compact handoff and one brief status entry at feature completion
  or provider handover. Edit other documents only when their actual contracts
  change. Avoid separate review reports, repeated command transcripts and README
  churn. Add directory guidance only when that directory needs distinct rules.
- Keep protections against lost workouts, unintended video uploads and invented
  analysis claims. Escalate concrete blockers and user-owned decisions promptly.

## Parallel agents

The user may run several Claude Code or Codex chats at once, each on its own
task. They must not interfere with one another:

- **Isolate.** Run `git fetch` and `git worktree list` first. Work only in your
  own sibling worktree (`GymBro AI-task<N>`) on your own branch from current
  `origin/master`. Never edit, run servers in, or remove another agent's
  worktree; the original `GymBro AI` checkout stays on `master` for the user.
- **Stay in your lane.** Change only the files your task needs. If your task must
  edit a source file another open branch is changing, finish one task first
  instead of editing both at once.
- **No number collisions.** Task and decision numbers are assigned at
  integration: use your branch name in drafts (for example "D-next (task-x)") and
  take the next free `Tnn`/`D-0nn` from `master` only when you merge.
- **Shared documents last.** Edit HANDOFF, STATUS, DECISIONS, AGENTS and README
  only in your final integration commit, after merging the latest `master` into
  your branch. Keep every other agent's entries when resolving conflicts.
- **Integrate one at a time.** Merge the latest `origin/master` into your branch,
  rerun the checks, then fast-forward `master`. If `master` moved meanwhile, repeat.
- **Shared ports.** The browser suite always uses port 4179 and previews use 4183.
  Check the port is free before starting and run one browser suite at a time.

## Start here

- Start with this file and the compact [current handoff](docs/HANDOFF.md). Read applicable ancestor/local `AGENTS.md`, local README, and relevant sections of the sources below before code changes. Load detailed historical evidence only when needed; do not repeatedly ingest every document. Do not assume nested guidance was automatically loaded.
- [Original product brief](docs/PRODUCT_BRIEF.md) preserves the user's supplied requirements unchanged.
- [Accepted decisions](docs/DECISIONS.md) records later clarifications and identifies proposals separately.
- [Current status and next task](docs/STATUS.md) describes observed implementation and verification limits.
- [Architecture](docs/ARCHITECTURE.md) distinguishes existing behavior from intended boundaries.
- [Engineering feasibility and risks](docs/engineering/FEASIBILITY_AND_RISKS.md) owns AI risk/gate checks. Read it before major analysis, model, data or inference work; unresolved Critical dependencies block dependent investment, not authorized experiments that resolve them.
- [Workflow and reusable review prompts](docs/WORKFLOW.md) defines Elephant, Goldfish, and implementation review.
- [Current milestone specification](spec.md) is a reviewable design, not permission to implement it.
- [Implementation plan](docs/superpowers/plans/2026-11-02-video-landmarks.md) defines the approved execution boundaries and initial guardrails. [D-065](docs/DECISIONS.md#d-065-multi-exercise-observations-and-phone-only-product) now authorizes the fixed 31-exercise observation catalog; D-014 is historical.

## Work with the user

- Teach at a first- or second-year CS level. Define unfamiliar terms, use concrete scenarios, and show why an obvious alternative can fail.
- Before each meaningful step, briefly explain what it does, why it exists, and why this approach rather than the obvious alternative, then proceed. Do not ask "Is this clear?" routinely ([D-024](docs/DECISIONS.md#d-024-explain-and-proceed-without-routine-is-this-clear-checkpoints)). Stop for the user only for decisions that are theirs, actions on their phone/accounts/devices, spending, publishing or uploading human media, and firewall/VPN/router/repository settings changes.
- An understanding checkpoint is not a request to choose build options. Ask separate clarification questions only when a material requirement is missing.
- Get a working development environment running before feature code. Treat an existing `node_modules` folder or an old build result as insufficient evidence of a reproducible setup.
- Preserve unrelated and preexisting uncommitted work. Report failures, skipped checks, and mistaken assumptions plainly.
- Git practice ([D-018](docs/DECISIONS.md#d-018-regular-commits-and-reviewed-merges-to-master), [D-019](docs/DECISIONS.md#d-019-one-branch-per-feature-one-commit-per-step)):
  - The repository is public; branches, messages and history are part of the work.
  - Branches: `<type>/<short-kebab-name>` from an up-to-date `master`, with `feat`,
    `fix`, `refactor`, `test`, `docs`, `chore` or `ci` (`feat/task<N>-<name>` remains
    valid for numbered tasks). One concern per branch.
  - Commits follow [Conventional Commits](https://www.conventionalcommits.org):
    `type(scope): imperative summary`, at most 72 characters, lower-case after the
    colon, no trailing period, e.g. `feat(analysis): link a clip to a logged bench set`.
    The body, wrapped at 72, says why and what changed and how it was verified.
    Put the task in a footer (`Refs: Task 19`), not process notes in the subject.
  - Each commit is atomic and green: it builds, passes its checks and does one
    thing. No "WIP", "fix typo again" or mixed refactor-plus-feature commits; tidy
    unpushed local commits before pushing (amend or fixup), never after.
  - Stage only the change's paths; check the staged diff for secrets, private
    media, generated files and personal paths. Review fixes get their own commit.
  - Integrate by fast-forwarding `master` once checks and any required review pass;
    keep history linear when the branch is unpublished, and merge (never rebase)
    when it is already published. Delete a merged branch only with the user's agreement.
  - Never commit a failing state, force-push, or rewrite published history; if a
    push fails, report it rather than changing credentials.
- Never add `Co-Authored-By` lines or attribution trailers of any kind to commits.

## Product boundaries

- Product and brand: **Sorma**; its coach: **Mitra**. Both names live in `src/core/names.ts`. Tagline: **Your second set of eyes.** The package `gym-bro-ai`, app id, database names, storage keys and file formats keep the earlier name because they identify saved data ([D-082](docs/DECISIONS.md#d-082-build-order-first-clean-up-and-the-names-in-code)); never rename them without a migration.
- Current analysis scope (D-065): one locally selected video and the fixed 31-entry catalog mirrored from `ml/gymbro_ml/exercises.py`. Each exercise has unvalidated filming advice and a main projected 2D joint-angle chart; the picker starts without an exercise assumption. D-065 supersedes D-014 and D-061.
- The first milestone is real video -> timestamped estimated landmarks -> synchronized playback/overlay, with bounded input handling, failures, and practical verification. It does not include repetition analysis or saved workouts.
- Keep raw observations, derived measurements, and interpretations distinct. A finding must carry its supporting measurements, timestamps, uncertainty, and unavailable/abstention reason where applicable.
- Do not invent analysis, benchmark results, form scores, or confidence. Model visibility is not a calibrated probability of biomechanical correctness. Inferred world coordinates are not measured ground-truth 3D biomechanics.
- Avoid medical, injury-prevention, perfect-form, and unvalidated coach-grade claims. Do not use an LLM to invent movement findings.
- Keep analysis within the fixed catalog and its recommended views. Camera advice is not automatic view verification. Other exercises, multi-camera fusion, rep detection, scores and technique findings require separate authorization.
- Process video on-device. The product ships only as iOS and Android apps (D-065); PC/browser runs are developer checks only. Capacitor sync is packaging evidence, not native compilation, phone validation or a store release. New server video transfer and deployment require separate authorization.
- D-021 authorizes Task 5's bounded follow-on measurement/timeline work despite
  unfinished Task 4 acceptance. Read its separate design/plan; do not treat it as
  a validated bench assessment or declare milestone one complete.
- D-022 explicitly authorizes iOS/Android mobile prototypes, iPhone first, despite
  the earlier scaffold deferral. Follow the mobile design/plan; no paid service,
  signing-secret request, store release or claim of device validation is implied.
- D-025 selects Task9's PC-side observed-elbow summary while phone work waits.
  Use its separate design/plan. Sample availability and 2D extremes do not establish
  confidence, per-rep ROM or validated bench technique.
- D-026 selects Task10's observed processing-time badge. One run's measured time
  is not a benchmark, rating or phone-performance validation.
- D-030 now authorizes a bounded manual workout log, local IndexedDB persistence
  of workout records, and Home navigation alongside the existing bench workflow.
  Read PRODUCT_DIRECTION and its separate Task 14 design/plan. Earlier generic
  fitness/persistence deferrals are superseded only for that slice. Do not persist
  media/pose data or infer new analysis capabilities from logging exercise names.

## Independent judgment

- D-063 adds in-app rep labeling (development builds only, D-082) and local export of labels and pose traces
  for the accuracy study. Keep model output hidden while labeling, record
  model-assisted and blind answers honestly, save only on explicit taps through
  the local export path, and never persist, upload or score these files.

- D-081 added a back squat count that refuses when tracking is unclear and notes
  movement it left out. D-097 adds clear depth differences, a
  squat replay on the 3D body and the naming of a squat, deadlift or bench press,
  and shows all of it in the installed app, marked as a test. Check the count and
  takeaway again before anyone but the user gets the app. Other findings need
  their own decision.
  D-106 does the same for the deadlift and bench press (`src/core/liftFindings.ts`), with
  the same check before anyone else gets the app.

- D-082 removed the Endurance screen and the coach demo. `vega/` stays as a
  separate app until Mitra replaces it: do not connect to it, and never send it
  gym or video data.

- D-062 adds offline ML tooling in `ml/` (read `ml/AGENTS.md`). It is
  synthetic-tested only, never imported by the app, and passes no feasibility
  gate. Keep human data and its outputs out of every checkout except ignored
  `ml/private/`/`ml/runs/`; score on dev; version any behavior change.

- D-045 authorizes Q14–Q16's workout summary, Regular/Warm-up set kinds and
  exact-name exercise rest defaults. Schema3 preserves strict v1/v2 reads without
  writes or size growth. Carry kinds through backup/sync and apply both Supabase
  migrations in order. Progress records use Regular sets. Summary volume includes
  all logged sets. Rest defaults are device-local and account scoped, with
  session-only fallback. Timer clocks and auto-start remain session-only.

- D-104 gives every screen one black and ivory look and removes D-042's Light/Dark
  choice. Put explanations behind a tap (`ReadMore`), after the content they explain.

- D-039/D-066 link a video analysis to any actual logged set for the session only.
  Match exact catalog names/ids or existing bench aliases; custom names require
  an explicit matching catalog choice. Preserve the three-ID identity, exact
  logged-name snapshot, fixed choice, permanent detach after confirmed deletion
  or rename, and no-persistence rules.

- D-038 authorizes manual JSON backup/restore of validated workout records and
  routines. Follow Task18's additive/conflict rules, revision-bound previews,
  bounded file reads and browser/native export ownership.

- D-037 adds derived workout progress and personal records from completed actual
  sets. Follow Task17's exact name/unit groups, source-linked metric definitions,
  chronological workout order and deletion/reload behavior.

- D-034 explicitly authorizes saved routine CRUD, exercise order/optional set-rep
  targets and starting fresh empty-set workouts. Follow the Task16 design/plan:
  preserve strict legacy data, atomic revisions and target/actual separation.

- D-083 selects sign-up first, Supabase emailed codes and automatic sync of
  workouts, routines, goals, notes and training answers. Videos, pose data, the
  body log and personal details never leave the device. A merge asks nothing,
  drops no logged set and must converge on every device. Follow
  `supabase/README.md`. Preserve per-account local libraries, revision checks and
  atomic library/baseline commits. Email setup belongs to the user. Real email
  delivery and physical-device sync need their own verification.
- D-033 authorizes Task15's session-only rest timer. D-040 adds opt-in automatic
  rest after successful new-set saves and previous-workout/quick-entry controls.
  The timer's original design describes the earlier manual-only behavior;
  keep timer state independent of saved workout/media data and state reload and
  in-app-completion limits honestly. Continue routine work after "Clear bro now work".

- Accuracy matters more than agreement. Evaluate the user's idea and your own earlier idea by the same evidential standard.
- Explain concrete failure cases and meaningful tradeoffs. Offer a better approach when one is justified; do not praise, agree, disagree, or criticize without a reason.
- Separate observations, assumptions, proposals, and accepted decisions. Admit uncertainty and change your conclusion when stronger evidence warrants it.
- Do not silently turn a preferred technology, an old placeholder, or a reviewer suggestion into a requirement.

## Context and delegation

- `AGENTS.md` is the shared instruction source for Codex and Claude Code. Adjacent `CLAUDE.md` files import it with `@AGENTS.md`; edit shared rules here rather than maintaining a second copy. Check actual instruction loading in a fresh tool session.
- Use native tools available in the active assistant. Codex-specific skill paths, scratch scripts, or agent tools are not dependencies Claude must install. Preserve the approved contract when using an equivalent command or workflow.
- Any task, implementation or review, may run in Claude Code or Codex. The user picks whichever has more remaining usage at the time; no provider owns a role ([D-016](docs/DECISIONS.md#d-016-provider-neutral-documentation-first-continuity)). A review is independent because it runs in a fresh session that never saw the implementer's conversation, not because of which provider runs it.
- The Markdown files are the only handoff between sessions. A new agent must be able to learn the project's structure, current state, and next task from them alone.
- Keep documentation lean ([D-036](docs/DECISIONS.md#d-036-lean-documentation-updates)): update documents once at the end of a task (or when handing over to another tool), not after every request. Questions, explanations and small chat actions change no files. Keep `docs/HANDOFF.md` current and short; add one brief STATUS entry per task with its checks and limits. Prefer building features over recording process.
- Respect the user's subscription constraints. Do not introduce API-key services to bypass a usage limit, and do not spend a provider the user did not choose. Record which tool and model actually implemented or reviewed a change.
- Use one writer at a time in a shared working tree. A reviewer reads only; parallel implementation needs separate ownership and isolation.
- Elephant has the broad context and maintains the approved brief, decisions, status, and bounded task specification. Goldfish starts without the Elephant conversation and reviews the specification against the approved source material and repository.
- Give workers explicit goals, allowed paths, interfaces, acceptance criteria, and verification expectations. Delegate only work within the approved step; workers return material blockers to the coordinator.
- Keep durable facts in the documents, rather than relying on chat memory. Update the status/handoff after a milestone; avoid copying the entire brief into every directory.
- Keep `docs/HANDOFF.md` concise and current after each approved work chunk; keep detailed command evidence/history in `docs/STATUS.md`. A handoff must identify the next task and whether its teaching checkpoint was approved.
- Add concise local `AGENTS.md` guidance when an authored directory needs distinct responsibilities. Parent guidance covers ordinary directories. Exclude `.git`, dependencies, build output, generated caches, and `public/` (see the next section).

## Static files in `public/`

Vite copies every file in `public/` into the built site unchanged, where anyone can request it. For that reason `public/` holds no Markdown or instruction files; these rules replace its former local guidance ([D-017](docs/DECISIONS.md#d-017-repository-structure-fixes)).

- Keep only files the running app serves: `public/models/pose_landmarker_full.task` (the local pose model), the 3D body files in `public/models/body/` ([sources and licences](docs/BODY_FIGURE.md)), `public/wasm/` (the MediaPipe JavaScript loaders and WebAssembly runtime), static SVG files, and the installable-app files `public/manifest.webmanifest` and `public/icons/` ([D-059](docs/DECISIONS.md#d-059-body-log-exercise-notes-installable-app-and-small-conveniences)); the service worker `sw.js` is generated at build time and is never committed or copied into native bundles. Images imported by source code belong in `src/assets/`.
- Never place workout footage, personal data, credentials, or secrets here.
- Treat the model and runtime as vendor files and never hand-edit them. `@mediapipe/tasks-vision` is pinned to an exact version in `package.json`, and `public/wasm/` must be a byte-identical copy of that package's `wasm/` folder. Upgrade the package, the runtime copy, and the model compatibility check together in one reviewed change, recording source, version, license, and checksum.
- Keep runtime loading local. A remote model or runtime URL changes network and privacy behavior and needs an accepted decision.
- A filename or a successful file request does not show that model initialization, inference, or phone support works. Validate a replacement with real footage, including missing poses.

## Visual design

The user rejects interfaces that look generically AI-generated and wants a
premium, deliberate look. [DESIGN.md](docs/DESIGN.md) records this app's
identity (black with ivory light), tokens, type and layout rules; follow it, and change
it only when the identity itself changes.

- Start from the subject and the person using it (a lifter between sets), not a
  template. One element per screen may be loud; keep the rest quiet.
- Avoid by default: purple/blue gradients, glassmorphism, glows, drop shadows on
  every surface, cards nested in cards or wrapping every item, identical radius
  on everything, pill badges, emoji icons, decorative photos or floating shapes,
  all-caps eyebrow labels, and a highlighted word inside a heading.
- Use the existing tokens and components (`src/components/ui-*`, shadcn-style on
  Radix) before adding new ones. Draw icons from Radix icons or the matching
  inline set in `src/components/icons.tsx`. New fonts, images or component
  libraries need recorded provenance and licence.
- Design every state: hover/pressed, focus, disabled, loading, empty, error and
  success. Keep 44 px touch targets, 4.5:1 text contrast, Larger text support,
  reduced motion and native iOS/Android conventions.
- Motion answers an action; nothing animates on its own.
- Before calling UI work done, render the changed screens at 390 × 844 with
  synthetic data, look at them, and fix what looks generic or
  unfinished. A passing test is not a visual review.

## Coding practice

- Keep each change to one plan step. Do not mix in refactors, reformatting, or unrelated fixes; record those as separate follow-ups.
- Before changing behavior, write or update a test and watch it fail for the right reason. Fake only what the test environment cannot provide (MediaPipe, real media decoding, object URLs) and use the real modules otherwise.
- Match the surrounding code's naming, comment density, and idiom. Comments explain why, not what. Remove placeholders, dead code, and debugging output before committing.
- Validate inputs at module boundaries and fail with typed, actionable errors; never substitute zeros or defaults for missing or invalid data.
- Release everything a job acquires (timers, listeners, object URLs, detectors, video sources) on every exit path, and test that release.
- Run focused checks for working commits. Run `npm test`, `npm run lint`, and `npm run build` on a completed code feature before integration, following Development pace above.

## Verification and code review

- Run checks appropriate to the change. State exact results and checks not run; never claim that source inspection, mocks, or successful compilation proves real-video accuracy.
- Review completed changes against their acceptance criteria. Obtain a fresh critical review for the higher-risk changes listed in Development pace. Review rules and a reusable prompt are in [WORKFLOW.md](docs/WORKFLOW.md).
- Each review finding needs a severity, location, realistic trigger, consequence, and supporting evidence. Keep speculative concerns separate. No issue quotas or performative hostility.
- Evaluate findings independently. Fix supported defects, document evidence-backed disagreements, and verify affected behavior after fixes. Do not report a milestone complete with unresolved acceptance-blocking defects.
- Before handoff, record changed paths, actual verification, limitations, review disposition, remaining prerequisites, and the next concrete action in [STATUS.md](docs/STATUS.md).

## Existing commands

- Development: `npm run dev`.
- Use Node 22.23.2 (`.nvmrc`) for every check and for mobile tooling. Preserve
  the user's global Node selection; on this Windows host select the installed
  version per process and print `node -v`.
- Build/type check: `npm run build` (source, mobile, Node-tool and browser-test
  configuration checks, then Vite).
- Native copy/update: `npm run mobile:sync` builds and syncs both platforms;
  it is not native compilation. Branding: `npm run mobile:assets`.
- `ios/` and `android/` have scoped guidance covering their generated native
  subdirectories; do not add Markdown to asset catalogs or copied public assets.
- Landing page: `npm run site:dev` and `npm run site:build`; it is a separate site that
  is not public. Read `site/AGENTS.md` first.
- Lint: `npm run lint` runs ESLint (a checker that flags suspicious code) over
  the repository; it must pass before integration.
- Unit tests: `npm test` runs Vitest with the app's Vite settings on `src/`,
  `scripts/` and the helper tests in `tests/browser/` and `tests/coach/`. Most
  files run in jsdom (a simulated browser page); some opt into plain Node. Fake
  bridge, media and pose data there do not prove native behavior or movement
  accuracy.
- Browser tests: `npm run test:browser` runs the maintained Playwright smoke
  suite in real Chromium; install its pinned browser with
  `npx playwright install chromium` and read `tests/AGENTS.md` first. It uses
  only the fixed first-party videos in `tests/fixtures/` and synthetic workout
  logs: no human footage, captures, uploads or real workout data. Task 4's
  separate branch still owns its incomplete human-fixture/bench-acceptance
  tooling; do not merge it for tests.
- Android tests: `npm run test:android` drives the debug app on its own
  emulator; read the [suite guide](tests/android/README.md) first.
- Current counts and hosted/device evidence live in
  [STATUS.md](docs/STATUS.md). Latest when this was written (2026-12-31):
  `npm test` 3742 passed, `npm run test:browser` 103
  passed.
- Offline ML tooling: from `ml/`, `.venv/Scripts/python -m pytest` and
  `.venv/Scripts/python -m gymbro_ml pipeline --synthetic --out runs/demo`
  (setup in `ml/README.md`; Python 3.12, PyTorch optional and CPU-only).
