# GymBro AI

**GymBro AI — Your second set of eyes.**

Workout History supports name/exercise search and inclusive completion-date
filters. Progress offers All time and rolling calendar-month ranges. The active
workout includes an optional inventory-aware plate calculator with editable bar
weight and plate-pair counts. Calculator inputs stay in the current screen.

GymBro AI combines workout tracking with on-device pose visualization while
evidence-backed movement analysis is developed.
The Home screen gives equal entry to a manual workout log and one locally
selected exercise video. Analysis offers the fixed 31-exercise catalog, with all
observations unvalidated. The product ships only as iOS and Android apps;
PC/browser runs are development checks ([D-065](docs/DECISIONS.md#d-065-multi-exercise-observations-and-phone-only-product)).

The workout log supports per-workout lb/kg, manual exercises/sets/reps/weights,
editing, reload/resume, finished history and explicit deletion. Sets have
Regular/Warm-up labels. Finish opens an elapsed-time, count
and entered-load-volume summary, also available from History. Personal records
use Regular sets. Exercise-specific rest defaults are remembered on the device,
separately for guest and account libraries. Workout records live in
local IndexedDB. Clearing app/browser data removes them. Task25 adds optional
Supabase email-code accounts and explicit manual workout/routine sync after
[service setup](supabase/README.md). An active workout also has a manual rest timer with duration
choices, pause/resume/reset and in-app completion. It stays across screen changes
but resets on reload/restart; no background alert. Saved routines support create,
edit, delete, exercise order and optional set/rep targets. Each routine starts a
fresh workout with no completed sets; editing a routine keeps existing workouts
unchanged. Routines use the same local library, including safe reads of earlier
workout records. Home's View progress opens exercise/unit-specific personal records,
heaviest-load charts and source-linked workout tables. Records use completed
actual sets and update after deletion. Any actual logged set can open video
analysis and return to that set. Exact catalog names preselect the exercise;
custom names require an explicit matching catalog choice. Links stay in the
session only, and confirmed deletion or exercise rename permanently detaches them.
Live analysis remains future work. Accepted Q&A selects
guest access with optional workout-record sync only, excluding videos. Each
account has a separate local library, with explicit guest-copy and conflict
choices. Cloud configuration and real email/device checks are pending. See
[PRODUCT_DIRECTION](docs/PRODUCT_DIRECTION.md).

Home's **Backup and restore** exports saved workouts, routines and the active
workout as a JSON file. Choose a backup to preview additions, then confirm.
Restore skips identical IDs and rejects conflicting versions. Browser export
requests a download. Installed-app export opens the native share sheet and keeps
an OS-managed cache copy available to receiving apps. Physical-phone file flows
still need testing.

The shared app contains local video selection, MediaPipe pose estimation and a
skeleton overlay with playback controls. Choose an exercise for its recommended
camera view, filming note and main joint angle. The picker starts empty and
searches by name, id or muscle group without clearing your selection. The
player shows one body side's projected 2D angle, raw timestamps, explicit
unavailable reasons, gaps and sample navigation. Tap the chart or use its
keyboard-accessible position slider to seek the video. Its summary reports measurable
samples and lowest/highest observations, which may include tracking errors.
Angles depend on camera position and are not anatomical range of motion or
validated technique findings. Repetition detection, scores, depth/tempo findings
and saved AI sessions are not implemented. Logging an exercise name does not
establish analysis support or accuracy for it.

For the accuracy study, Label reps hides model output while you mark events.
Edit time corrects an existing mark in seconds, with Save/Cancel and within-clip
validation. Event-order problems block export; unfinished edits and unsaved marks
use the leave guard. JSON/CSV export formats are unchanged, and saving still
requires an explicit local download/share action.

Processing currently happens on-device using WebAssembly/WebGL. Choosing a local
video does not upload it to a server. The release targets are iOS and Android apps only. Task 6 now adds Capacitor iOS/Android project sources and
branding, with iPhone first. Android and iOS simulator compilation pass in cloud
CI; [run 5](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41901984826)
also verifies the visible iPhone-simulator interface. Physical-device video
handling is unverified. Optional account services need the setup above. See [iOS](ios/README.md),
[Android](android/README.md) and the [mobile plan](docs/superpowers/plans/2026-11-03-mobile-prototype.md).

## Native app packaging

The Capacitor iOS/Android sources embed the shared app. See the [iOS guide](ios/README.md)
and [Android guide](android/README.md). `npm run mobile:sync` builds and verifies
local native asset copies; it does not compile, sign or validate a physical app.
The existing browser/installable prototype is development infrastructure, not a
product distribution target. Native copies do not use the service worker.

## AI engineering direction

Implemented analysis is local pose extraction, projected 2D main-joint measurements
and synchronized playback. There is no trained temporal model, rep/phase detector,
calibrated technique assessment, ONNX runtime or analysis server today.

The proposed ML path is independently annotated bench footage, reproducible
deterministic/small learned baselines, then a compact temporal convolutional network
(TCN) for phases/events. A TCN learns patterns over time; it must show useful gains
on unseen participants. D-065 adds unvalidated observations for the fixed
31-exercise catalog; learned rep/phase analysis remains separate future work. GPU serving, pose uploads and saved AI results remain separate decisions.
Start with the [feasibility gates, stop conditions and experiments](docs/engineering/FEASIBILITY_AND_RISKS.md).
Data/label/visibility checks and early phone feasibility precede expansion; prior
chat targets are not validated standards or approved release thresholds.

## Project context and development

- [Current handoff](docs/HANDOFF.md): start here in Claude Code or Codex; includes the exact test baseline and next task.
- [AGENTS.md](AGENTS.md): working agreements and directory guidance.
- [Original product brief](docs/PRODUCT_BRIEF.md): preserved user requirements.
- [Accepted decisions](docs/DECISIONS.md): later clarifications and deferred work.
- [Current status](docs/STATUS.md): implementation facts, verification limits, and next task.
- [Architecture](docs/ARCHITECTURE.md): existing data flow and intended boundaries.
- [Engineering feasibility and risks](docs/engineering/FEASIBILITY_AND_RISKS.md): evidence gates, safeguards and fallbacks before major AI investments.
- [Workflow](docs/WORKFLOW.md): Elephant-Goldfish specification review and critical code review.
- [First-milestone specification](spec.md): proposed scope and acceptance criteria; not implementation approval.
- [Implementation plan](docs/superpowers/plans/2026-11-02-video-landmarks.md): four proposed deliverables, file/interface boundaries, tests, and the real-video acceptance prerequisite.

## Continue in a new session

Work continues in Claude Code or Codex, whichever has more remaining usage; the
Markdown documents are the only handoff, so no chat history or plugin is needed.
`AGENTS.md` holds the shared rules. Codex reads it directly; in Claude Code each
maintained directory's `CLAUDE.md` imports the adjacent rules with `@AGENTS.md`.
Folder READMEs explain responsibilities without duplicating the project context.

Paste this as the first message in either tool:

```text
Read AGENTS.md and docs/HANDOFF.md, then the relevant project instructions.
Explain the next step, why it exists and its alternative, then proceed with
authorized PC work under D-024. Coordinate phone/account/settings actions.
Preserve all existing modified and untracked work.
```

In Claude Code, `/context` lists the loaded instruction files. Instruction-loading
reference: [Claude Code memory documentation](https://code.claude.com/docs/en/memory#share-one-file-with-other-coding-tools).

## Stack

- **Vite + React + TypeScript**
- **@mediapipe/tasks-vision** `PoseLandmarker` — produces normalized landmarks
  for the overlay and inferred world landmarks. These are estimates, not
  measured ground-truth biomechanics. GPU initialization with CPU fallback.
- **Tailwind CSS + Framer Motion** for the animated, dark athletic-tech UI
- **Recharts** for metric visualizations
- **Zustand** for state

## Architecture

The repository layout, per-file responsibilities, and the pose engine's lifecycle
and time contracts are maintained in one place:
[ARCHITECTURE.md](docs/ARCHITECTURE.md#repository-layout). In short, `src/core/`
holds media and pose processing, `src/components/` the React interface,
`src/store/` session state, and `src/types/` shared data contracts.

The pose engine and geometry helpers are separate from React. `src/types/index.ts`
holds only the contracts the app uses; the legacy analyzer, multi-angle report
and score types were removed (D-028). Evidence-backed findings will need their
own designed contract.

## Getting started

Use **Node 22+** (`.nvmrc` pins 22.23.2), required by the pinned Capacitor CLI
and `package.json` engines. On Windows with nvm, select it for the current
session in PowerShell: `$env:PATH = "$env:NVM_HOME\v22.23.2;$env:PATH"` (or in
Command Prompt: `set "PATH=%NVM_HOME%\v22.23.2;%PATH%"`). On macOS/Linux with
nvm, run `nvm use`. Confirm with `node -v` (must print `v22.23.2`).

```bash
npm ci --no-audit --no-fund
npm run dev
```

Then open the printed local URL (default `http://localhost:5173`).

To preview the production build locally:

```bash
npm run preview
```

To verify the project locally:

```bash
npm test -- --maxWorkers=4
npm run lint
npm run build
```

The `--maxWorkers=4` flag limits Vitest worker concurrency to prevent jsdom
timeouts on multi-core systems. `npm run build` runs four TypeScript project
checks (`tsconfig.json`, `tsconfig.mobile.json`, `tsconfig.node.json`, and
`tsconfig.browser.json`) before the Vite production bundle. `npm run lint`
runs ESLint across the repository. The mobile setup also passes the shared
checks on Node 22.23.2. These checks do not establish successful real-video
inference or native compilation. See [current status](docs/STATUS.md).

### Native projects

```sh
npm run mobile:sync
```

This builds the shared app, copies it and the local model/WASM into both native
projects, and verifies bundle identity/integrity; it does not compile an APK or
iOS app. In a fresh clone or worktree, `npm run mobile:sync` must be run before
`npm run mobile:verify` so that the native assets and config are generated.
`npm run mobile:verify` checks existing copies without modifying them.
`npm run build` also type-checks `capacitor.config.ts`, and `vite.config.ts` and
`vitest.config.ts` with Node types only. Playwright's config and browser-test
sources have a separate type-check project with browser and Node types.
The Capacitor config has no
development-server URL.

- `npm run mobile:assets`: regenerate platform icons/splash from the first-party
  [vector source](resources/README.md).
- `npm run mobile:open:ios`: open Xcode on macOS; unavailable on Windows.
- `npm run mobile:open:android`: open an installed Android Studio.

Java 21/Android SDK and macOS/Xcode respectively are needed for native builds.
Cloud builds are verified in the [workflow](.github/workflows/README.md);
download test artifacts from run5 (one-day GitHub retention). Local copies are
retained in ignored `build/artifacts/run-5/`. iOS simulator output cannot run on a
physical iPhone; Apple signing/provisioning remains separate. Native app-state
events now pause attached videos and cancel unfinished processing; completed clips
stay in memory. The layout uses device safe areas, and fonts use local system
fallbacks. Browser tests verify layout/startup; native device behavior and offline
inference still need platform checks.

### Automated tests

The automated test suite, lint and guarded mobile sync pass on master; current
counts are in [STATUS](docs/STATUS.md). Manual-workout schema/repository/store and App-flow tests
supplement the media tests below. The browser suite additionally checks
synthetic logging, two-tab conflicts, and feature workflows; consult STATUS for
the latest full-browser/hosted/native results.

```bash
npm test -- --maxWorkers=4
```

Vitest runs `src/**/*.test.{ts,tsx}` once using jsdom's simulated browser
objects and the app's existing Vite settings, including the `@` source alias.
It also runs `scripts/**/*.test.mjs` in Node for synthetic packaging fixtures
and `tests/browser/**/*.test.ts` for fixed-pattern integrity checks. Always pass
`--maxWorkers=4` when running the full suite: without concurrency limits,
Vitest spawns worker threads for all CPU cores, causing worker starvation and
jsdom test timeouts on multi-core systems.

The test suite covers:
- **Video & pose analysis**: video metadata loading, frame seeking, pose
  engine lifecycle (GPU initialization with CPU fallback, busy rejection,
  deadlines, cleanup), 2D elbow trigonometry, extrema navigation, clip
  summary contracts, and player/skeleton overlay controls.
- **Workout logging & editing**: transactional IndexedDB storage, schema
  migrations, active workout editing (sets, reps, weights, Warm-up vs Regular
  labels, supersets, notes), session-only rest timer with auto-rest, routine
  templates, and previous-workout autofill.
- **Progress & records**: exercise history filtering, calendar navigation,
  personal records, load charts, and plate calculator.
- **Backup & sync**: JSON file backup/restore (web download and native share
  sheet) and Supabase database sync protocols.
- **Native & accessibility**: mobile config validation, asset integrity,
  native lifecycle handlers, and WCAG AA 4.5:1 color contrast across themes.

See [current status](docs/STATUS.md) for exact results. The canvas uses bounded
display sampling and video-content geometry. Player tests cover seeks, playback
failures, source replacement, leases, and accessible control state. These simulated
checks do not establish actual browser alignment or bench-press landmark accuracy.
Metadata-helper tests cover already-available details, event-driven loading,
unknown-duration recovery, invalid loaded values, one deadline under repeated
events, cancellation, media errors, and listener cleanup on terminal paths.
Seek-helper tests also cover already-current frames, seek completion versus
frame readiness, browser-reported times, failures, and resource cleanup.
Unknown-duration tests cover a single recovery attempt, original-position
restoration, one shared deadline, cancellation, and cleanup. Success confirms
restoration has finished. Failure requests restoration best-effort and returns
promptly; the caller still owns the underlying video's teardown.
Engine tests cover metadata limits before model loading, one shared
initialization budget with GPU-to-CPU fallback, late-model disposal, busy
rejection, seek and total deadlines, cancellation, forward-only sample times, and
copied, validated landmarks. The engine uses the `src/core/video.ts` helpers.
Store tests drive the real engine with a mocked SDK and cover one-clip admission,
selection rejection before any URL is created, cancellation on removal/reset,
blocked admission until cleanup, ignored late callbacks, no-pose versus typed
failure, and URL leases revoked exactly once.
An empty suite exits 1 rather than appearing to pass.
jsdom does not decode real videos or establish MediaPipe inference accuracy.

For repeatable real-decoder/no-person browser checks:

```sh
npx playwright install chromium
npm run test:browser
```

This uses fixed first-party black patterns, the actual local model/runtime and
an owned loopback development server on port 4179 (ensure port 4179 is free
before starting). On Linux, install system browser dependencies with
`npx playwright install --with-deps chromium`. See
[browser setup and limits](tests/browser/README.md). No human footage or
captures enter this suite. Phone/native and real-bench acceptance remain
separate; check STATUS for actual results.

### Model & WASM assets

The MediaPipe pose model and vision WASM runtime are vendored under `public/`
so the app has **no runtime dependency on any third-party CDN**:

- `public/models/pose_landmarker_full.task`
- `public/wasm/*`

`@mediapipe/tasks-vision` is pinned to exactly **0.10.35**, and the six files in
`public/wasm/` are byte-identical to that package's `wasm/` folder (checked
2026-11-02). To upgrade, change the pinned version, reinstall, and refresh the
runtime copy in the same reviewed change:

```bash
# from the project root (bash / PowerShell)
cp node_modules/@mediapipe/tasks-vision/wasm/* public/wasm/
# or Windows cmd:
# copy node_modules\@mediapipe\tasks-vision\wasm\* public\wasm\
```

Vite publishes everything in `public/` unchanged, so that folder holds no
Markdown; its rules are in [AGENTS.md](AGENTS.md#static-files-in-public).

## Privacy

The inspected processing path keeps selected videos on the device. When configured,
optional Supabase accounts send email authentication requests. Confirm sync
transfers validated workout-library records, including routines, goals, body entries
and exercise notes, to that account's database row. No video or pose is included.
Guest logging works without configuration. Sessions use the SDK's browser
storage, and account libraries remain cached locally after sign-out. Fonts, the
pose model and its runtime load locally. Hosted email delivery and physical-device
sync require separate verification. See [account setup](supabase/README.md).

## Build status

The first video milestone has not passed real-bench or physical-phone acceptance.
The historical software checks in [STATUS](docs/STATUS.md) do not establish those.
The next proposed analysis work follows the [feasibility reference](docs/engineering/FEASIBILITY_AND_RISKS.md):

1. Verify a permitted data path, independently labelable task and visible movement
   evidence; check the existing phone pipeline early with the user present.
2. Establish a participant-separated evaluator and reproducible simple baselines.
3. Run a bounded TCN experiment; adopt learned results only if they earn useful
   improvement under predeclared criteria, then optimize the measured bottlenecks.
4. Validate feedback and expand one exercise at a time. Revisit storage or remote
   processing only through separate decisions.

D-065 supersedes D-014/D-061 with the fixed 31-exercise observation catalog.
D-035's arbitrary-view assessment and the old learned-analysis draft still need
separate design and validation.
This roadmap is not implementation, collection, spending or deployment permission.
No generalized accuracy or physical-phone performance claim is established.
