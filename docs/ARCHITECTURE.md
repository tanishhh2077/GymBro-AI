# System architecture

Updated 2026-11-08. This map distinguishes observed implementation, historical
task-specific behavior and proposed future analysis.

## Current contracts and proposed ML direction

The current workout library writes schema6 and strictly reads versions 1–6.
Routines, goals, workout notes, RPE, supersets, bodyweight load semantics, body
entries and exact-name exercise notes remain structured manual records, separate
from session-only video/pose data. See [workouts.ts](../src/core/workouts.ts),
[workout types](../src/types/workout.ts) and the current
[Supabase setup/migration sequence](../supabase/README.md). The Task16/Task26
sections below describe their historical schema introductions, not current writes.

Implemented app vision remains local pose extraction, projected 2D elbow
observations and playback. The app has no repetition detector, trained temporal
model, calibrated feedback, ONNX inference or analysis server. Separately, the
offline [`ml/`](../ml/README.md) tooling (D-062) holds dataset/split validation,
an evaluator, deterministic baselines, features with app elbow parity and a TCN
scaffold; the app never imports it and it is tested only on synthetic data. D-061's six exercises are a
planning direction; the earlier design/plan require revision before approval.

The proposed next ML experiment freezes MediaPipe, establishes independent phase/
event labels and simple baselines, then compares a compact temporal convolutional
network (TCN). A TCN learns patterns across time; it must earn adoption on unseen
participants. ST-GCN, alternative runtimes, quantization and remote/GPU serving
remain conditional experiments. GPU training does not require GPU serving.

Read [engineering feasibility and risks](engineering/FEASIBILITY_AND_RISKS.md)
before major analysis work: data/label/visibility checks and early physical-phone
feasibility precede model expansion. Versioned observations, features, predictions
and evidence are proposed boundaries, not implemented contracts. Pose transmission
and result persistence need separate decisions; existing account sync grants
neither. Numerical acceptance criteria remain pending, not scientific standards.

Task 13's `tests/browser/` exercises the existing development-server application
with actual media decoding and local MediaPipe, reading the existing dev store
without adding production globals. Fixed first-party patterns in `tests/fixtures/`
are gated by regular-file/length/SHA-256 preflight. Playwright owns loopback 4179
with strict port/no reuse, one worker and no media captures or retained test
output. The separate Ubuntu browser workflow uploads no artifacts. This adds
development tooling only; hosted/local results belong in STATUS and establish
neither production/native execution nor useful human landmarks.

## Existing implementation

The shared application is React/TypeScript/Vite. Capacitor 8.6.0 now wraps its
build in iOS/Android projects under D-022. Both native wrappers now compile in
cloud CI; run3 also verifies visible iPhone-simulator startup after earlier
blank/home-screen captures exposed weak test readiness. Neither is verified on
physical devices or native video inference.
Task25 adds optional Supabase accounts/manual sync under D-044. Task14 supplies a local IndexedDB
repository for manual workouts under D-030. Its transaction compares revisions
before writing and exposes saved state only after completion; failed/unknown
reads and uncertain writes require recovery without overwriting old data.

AccountRoot selects the guest or authenticated account library. Root App owns
Home/Workout/Analyze navigation and native lifecycle registration.
Manual contracts in `types/workout.ts` stay independent of pose/media types.
`WorkoutHome`, `WorkoutEditor` and `WorkoutHistory` use the separate workout
store/repository; `AnalysisWorkspace` retains the existing video pipeline.
Task24 loads that screen through React.lazy on Analyze, with a loading status
and error boundary. PoseEngine imports the MediaPipe SDK during its existing
bounded, cancellable detector initialization. Native packages include these
chunks among their verified local web assets.
Task22's shared exercise picker searches bundled names and names derived from
saved records. Task23's root appearance hook follows device changes and keeps
the System/Light/Dark preference in a separate device-local localStorage key.
Leaving analysis pauses/releases the visible player without removing its clip
or canceling the independent job; native app-background cancellation remains.
No video, object URL, frame, landmark or form finding enters the workout database.
Units are fixed per workout. History retains those units. The local tracking
features include saved routines, a session-only rest timer and derived workout
progress/records. D-039/D-066 link analysis to any actual logged set for
the session only. `src/core/setLinks.ts` resolves workout, exercise and set IDs
plus an exact logged-name snapshot. Exact catalog names/ids and existing bench
aliases preselect the exercise; custom names require an explicit matching choice.
Admission rechecks the request and fixes the choice on the clip. Confirmed
deletion or rename permanently detaches it; unavailable data does not. Values
and set position stay live. Workout/backup/sync schemas are unchanged.
Live analysis remains future work.

D-067 adds three session-only controls in the existing components:
`AnnotationPanel.tsx` edits a mark's time without changing its ID/event, validates
clip bounds, reuses chronological checks and blocks label export during a draft.
Changed drafts and saved edits use the existing leave guard; export v1 and model
hiding are unchanged. `AnalysisWorkspace.tsx` filters catalog names/ids/groups
while retaining the selected option and respecting link locks. `JointTimeline.tsx`
maps chart clicks through rendered geometry and provides a keyboard slider; both
use the existing player seek callback. Measurements, gaps and media ownership
remain unchanged.

Current data flow:

```text
Local file selection
  -> store admission: validateSelection (one .mp4, at most 100 MiB) and the one-clip/busy gate
  -> browser object URL, leased by the hidden decoder and each visible player
  -> hidden HTML video element owned by one store job (fresh engine, AbortController, job token)
  -> PoseEngine job: bounded metadata read, then duration/dimension validation before any model work
  -> per-job MediaPipe Pose Landmarker (GPU attempted, CPU fallback, one shared initialization budget)
  -> bounded seek to each sample time; detection only when the reported media time moves forward
  -> validated, copied normalized landmarks and inferred world landmarks at actual media time
  -> visible HTML video plus canvas skeleton overlay
```

"Upload" currently means choosing a local file. The inspected processing path
does not send that file to a server. External Google Fonts were removed in Task 6;
system fonts and the local model/runtime make startup self-contained. Browser
startup checks observed no external requests; this is not a general runtime
network/privacy audit or proof of offline inference on a phone.

## Repository layout

```text
AGENTS.md, CLAUDE.md   Shared agent rules; every CLAUDE.md contains only "@AGENTS.md"
README.md              Setup, commands, stack, privacy summary
spec.md                Current milestone contract and acceptance criteria
docs/                  Brief, decisions, handoff, status, architecture, workflow, reviews
docs/superpowers/plans/  Active implementation plan and its progress checkboxes
src/                   Application source (ownership table below)
public/                Files served unchanged: pose model and MediaPipe runtime; no Markdown
ios/, android/         Native Capacitor wrappers; scoped root guidance covers generated subdirectories
resources/             First-party vector branding source for native icons/splash screens
capacitor.config.ts    Native identity, local dist webDir and system-bar configuration
scripts/               Native bundle/model/runtime integrity guard and synthetic filesystem tests
.vscode/               Shared editor guidance only; other editor files are ignored
index.html, *.config.*, tsconfig*.json   Vite, Vitest, ESLint, Tailwind/PostCSS, TypeScript settings
tests/                 Maintained non-human browser checks and fixed synthetic fixtures
```

Generated or local-only, and ignored by Git: `node_modules/`, `dist/` (build output), `.vitest/`, `*.tsbuildinfo`, and `.superpowers/` (scratch snapshots and logs from earlier sessions; history, not a source of truth).

Every authored directory except `public/` has an `AGENTS.md` (rules), a `CLAUDE.md` (imports those rules for Claude Code), and a `README.md` (what the directory holds). `public/` is the exception because Vite publishes every file in it; its rules are in the root [AGENTS.md](../AGENTS.md#static-files-in-public). Native top-level guidance covers generated platform subdirectories; do not add Markdown to copied web assets or resource catalogs.

TypeScript configuration: `npm run build` runs `tsc -b` against the root `tsconfig.json`, which checks `src/` with DOM types and the `@/` alias. It then checks `vite.config.ts` and `vitest.config.ts` through `tsconfig.node.json`, which loads Node types only, because those files run in Node when Vite or Vitest starts ([D-027](DECISIONS.md#d-027-type-check-the-build-configuration-files)). `scripts/build-config.test.mjs` fails if either file leaves that check. The unused template `tsconfig.app.json` was deleted.

The build additionally checks `capacitor.config.ts` through
`tsconfig.mobile.json`. `npm run mobile:sync` builds `dist/` and uses Capacitor to
copy/update both native projects and installed plugin references. Copied web
assets, runtime config, builds, caches, local SDK paths and signing files are
ignored. There is no remote development-server URL in the native configuration.
`mobile:sync` now verifies the native copies against `dist/`, local model and
installed MediaPipe runtime, allowing only Capacitor's two exact empty Cordova
compatibility stubs. It checks native bundle IDs/configs, local entrypoints and
obvious forbidden served files; it is not a general secret/network scanner.
Native cloud compilation and visible iOS startup passed in Step 4; its artifacts
are retained locally under ignored `build/artifacts/run-3/`. The macOS Vision
guard recognizes both brand/workflow labels, rejects the splash, and permits
bounded startup retries. It processes only the empty shell, not workout media.

`src/mobile/nativeLifecycle.ts` owns one native app-state listener per App mount,
including handles delivered after cleanup. Native background events pause attached
videos and call the existing store reset only while processing/cancelling. The
store still owns abort, decoder cleanup and delayed URL revocation. Completed
clips remain in memory; foreground events do not resume media or work. Browser
sessions register no native listener. Registration/removal failures are caught
and emit fixed diagnostics without video information; native behavior still needs
physical-device verification. CSS accepts platform safe-area environment values
or custom variables. Android SystemBars uses native inset handling and
MainActivity enables edge-to-edge rendering.

`src/mobile/useNativeAppearance.ts` serializes native bar updates from the resolved
app theme and skips superseded queued writes. On Android, the local
`NativeAppearancePlugin` first applies an Activity-only window-background overlay;
the bundled SystemBars API then sets contrasting status/navigation icons. This
also colors native padding outside older WebViews. Configuration changes restore
the overlay without changing the OS theme or recreating the Activity. iOS uses
the bundled style API; browsers make no native calls. Bridge failures produce a
fixed diagnostic, and this boundary writes no preference, workout or media data.

## Current ownership

| Area | Responsibility |
| --- | --- |
| `src/App.tsx` | Page composition: fixed Bench Press / Side view labels, recording guidance, honest scope copy, the dropzone (disabled while a clip is loaded or `processingState` is not `idle`, reading "Releasing the previous clip…" while a removed clip is still being released), and the clip list with a remove/cancel button that moves keyboard focus to the "Add your bench press video" heading |
| `src/components/ClipDropzone.tsx` | `onSelect`/`disabled`/`disabledMessage` props; runs `validateSelection` on chosen or dropped files (so multiple-file drops are rejected), hands one file to `onSelect`, and shows a rejection in a named `role="alert"`; a "Choose video" button is the keyboard path. While mounted it claims file drags anywhere on the page, so the browser never opens a dropped file and unloads the app |
| `src/store/useSessionStore.ts` | `createSessionStore` factory and the app's `useSessionStore`: at most one clip, admission via `validateSelection`, one owned job per clip, `processingState` (`idle`/`processing`/`cancelling`), leased object URLs (see "Session ownership" below), and an injected monotonic clock for the observed `processingMs` (D-026) |
| `src/core/PoseEngine.ts` | One processing job at a time: metadata validation before model work, bounded initialization, per-job detector, sampling, observation validation and copying, progress, coverage, and cleanup |
| `src/core/video.ts` | Bounded metadata reading, one-attempt unknown-duration recovery, and frame-ready seeking on a video element the caller owns |
| `src/core/processingLimits.ts` | `M1_LIMITS`: the spec's input bounds, sampling rate, and time budgets in one frozen object |
| `src/core/processingErrors.ts` | Shared `PoseEngineError` carrying a failure `kind` and processing `stage` |
| `src/core/clipPolicy.ts` | `validateSelection`: the admission check (exactly one non-empty `.mp4`, at most 100 MiB) run before any URL, decoding, or model work; called by the store's `startClip` |
| `src/core/*.test.ts` | Vitest contract tests using simulated media and a mocked MediaPipe SDK |
| `src/components/VideoStage.tsx` | Leased, contain-fit player keyed by clip/source identity; event-synchronized seeking, restart, speed state, guarded play failures, accessible controls, persistent no-pose live region, neutral sampled-detection labels, and an observed processing-time badge when `processingMs` is present |
| `src/components/SkeletonOverlay.tsx` | Uses `poseDisplay` at video time; follows the actual video box, projects into contain content, applies DPR once, clears unavailable data, redraws on paused media/layout events, and owns RAF only during playback |
| `src/components/poseDisplay.ts` | Pure display calculations: exact observations, bounded interpolation/endpoint holds, drawing eligibility, and centered CSS-pixel video content; used by the overlay without modifying raw observations |
| `src/core/landmarks.ts` | Landmark indices, the 33-landmark count, and skeleton topology |
| `src/core/math.ts` | Geometry/signal helpers; `elbowAngles.ts` uses `angleAt` on 2D image-pixel points, and the other helpers have no consumer yet |
| `src/core/exercises.ts` | Display names and accent for the one supported lift and view (Bench Press, Side); no taglines or measurement claims (D-028) |
| `src/types/index.ts` | Shared data shapes, failure kinds/stages; bench/side/upload only, no analysis or score types (D-028) |
| `public/models/`, `public/wasm/` | Bundled pose model and the MediaPipe runtime, byte-identical to the pinned `@mediapipe/tasks-vision` 0.10.35 package |

## Pose engine lifecycle

Task 5 adds `src/core/elbowAngles.ts` as a separate deterministic measurement
layer: versioned image-pixel angle estimates, per-side abstention, real media
times/observation indices, gap-separated lines and measured-sample navigation.
It does not use inferred model z/world coordinates; the legacy score/flag types were removed (D-028).
Its 40 geometry tests are synthetic; real bench/anatomical validity is unverified.
Task9's `src/core/elbowSummary.ts` aggregates that series into per-side sample
availability and earliest raw extrema. `ElbowSummaryPanel.tsx` links extremes to
the same player seek handler. Counts are not confidence or time coverage;
extremes can contain tracking errors and are not per-rep ROM. No smoothing,
new geometry, media ownership or detector behavior is introduced.
`src/components/ElbowTimeline.tsx` now consumes this series for completed clips,
following the player's media-time events and delegating raw-sample jumps to its
existing seek handler. Measurement failures leave video replay/removal usable.
The panel owns no media resources or timers. Its gap-separated SVG traces and
per-side unavailability do not certify a target person or anatomical accuracy.

- Before any work or timer starts, every limit must be a positive finite number and every timeout must fit a browser timer (at most 2,147,483,647 ms); otherwise the call fails with kind `validation`. An invalid value would otherwise disable a bound silently (`duration > NaN` is always false) or fire a timer at once.
- A `processVideo` call is one job. A second call while a job runs (or while `init()` runs) is rejected with kind `busy` and the message "The pose engine is busy with another operation". The job owns an internal `AbortController`; the caller's `signal`, `close()`, and the total deadline all stop it through that controller.
- Order: validate the sampling rate; read metadata (10 s budget) and reject duration over 60 s, long edge over 1920 px, or more than 2,073,600 px with kind `validation`, stage `metadata`; then initialize the model. No runtime or model is loaded for a rejected video.
- Initialization loads the runtime and tries GPU, then CPU, all within one 60 s deadline. The SDK calls cannot be cancelled, so a detector that arrives after cancellation or timeout is closed, and a late rejection is consumed without starting the CPU fallback.
- Each seek has a 10 s budget; the whole call has 300 s, counted from the call's start. Cancellation and deadlines cannot interrupt the synchronous `detectForVideo` call; they take effect when it returns.
- Each job creates its own detector and closes it on success, failure, timeout, and cancellation, so the old detector is closed before the next job creates a new one. Every job therefore pays model-loading time. `init()` optionally prepares one detector ahead of time that only the next job adopts; it is tested but has no current caller. Overlapping `init()` calls are rejected as `busy` rather than shared.
- `close()` is idempotent: it cancels a running job (whose cleanup closes its detector) and closes an unused prepared detector.

## Session ownership

- `startClip(file, request?)` accepts an optional `LinkedAnalysisRequest` containing `link`, `exerciseName` and `analysisExerciseId`. It returns a `SelectionIssue` immediately or `null`. It rejects busy sessions and invalid files before acquiring resources, validates the catalog ID/name/three IDs, and copies the request into the clip while fixing its catalog choice. `detachLink(id)` removes both the link and name snapshot and sets `linkRemoved`; it preserves the video. To choose another clip, remove the current one first.
- Each admitted clip gets a fresh `PoseEngine`, `AbortController`, and job object; the job object is the ownership token. Every progress, result, error, and `engineDelegate` update checks that its job still owns the session, so late callbacks from a removed job change nothing.
- Outcomes: `ready` (at least one sampled frame had a pose), `no-pose` (completed, no pose detected; `pose` is kept, `error` is empty), or `error` with `errorKind` from the engine's failure kind.
- Removing a clip (or `reset()`) removes it from the store at once, clears `engineDelegate`, and aborts its job. `processingState` stays `cancelling`, blocking admission, until the job has settled (engine closed, hidden video detached) and every lease on the URL is released; then the URL is revoked exactly once.
- On screen, `App.tsx`'s `AnimatePresence` keeps the removed clip's `VideoStage` mounted, and so holding its lease, until the fade-out animation ends (about 0.3 s observed). Admission therefore reopens only after that animation; changing or removing the animation changes admission timing. In a hidden tab the animation pauses, so `cancelling` lasts until the tab is visible again.
- Leases: the hidden decoder holds one from admission until its job ends; each mounted `VideoStage` holds one through `retainClipMedia`, whose release function is idempotent. A lease on a live clip does not revoke its URL when released, so StrictMode's mount-unmount-mount cycle is safe.

## Data and time contracts

- `PoseFrame.time` is the `currentTime` read back from the browser after each seek, in seconds, rather than a computed value. It is usually the seek target; it is not a decoded frame's presentation timestamp. `index` is the order of retained samples, not a source-frame number.
- Sample requests are at `step / targetFps`. A sample is kept only when the reported position is later than the last kept one; repeated or backward positions are skipped without detection. A non-finite, negative, or beyond-duration position is a `video-load` error.
- The detector clock is separate from media time: integer milliseconds, strictly increasing, bumped by 1 ms when distinct media times round to the same millisecond. It restarts with each job's new detector.
- `PoseResult.fps` records the target sampling rate, not the video's original frame rate.
- Landmarks are copied out of the SDK result. Each pose must have exactly 33 landmarks with finite `x`, `y`, `z`; otherwise the job fails with kind `detect`. Finite off-image coordinates are kept unchanged. If a result omits visibility, the engine leaves it absent; however, the pinned MediaPipe 0.10.35 library itself replaces absent coordinates and visibility with 0 before returning results. A visibility of 0 can therefore mean "no value" as well as a real 0, so display code must not treat 0 as reliably known (Task 3).
- Normalized image coordinates are used for overlays. Inferred world landmarks are model estimates with different units and semantics; do not mix them silently.
- A missing pose is represented by `null`. Missing observations must not be silently converted into successful detections, zero angles, or scientifically supported interpolated evidence.
- Coverage summarizes pose detections over retained samples. It is not a calibrated confidence estimate or a technique score.

## Observed gaps and risks

The engine-level gaps found by earlier inspection (unbounded seek and initialization waits, no concurrency guard, shared detector timestamps, missing duration and dimension bounds) are addressed and covered by mocked contract tests. The 100 MiB file-size bound is enforced by `validateSelection` in the store's `startClip`. The earlier store gaps (an unbounded legacy metadata wait, no cancellation on removal, and a shared engine across clips) are replaced by the session ownership above and covered by mocked store tests. PC decoding/inference on no-person patterns is recorded in STATUS; real bench accuracy and physical-phone behavior remain unverified.

Still open, owned by later tasks:

- Coverage badges now explicitly say sampling target and percentage of sampled positions with a pose, using neutral styling. They do not describe source FPS or technique quality.
- The interface was checked in a real Chromium browser on 2026-11-03 (Task 2 Step 7, recorded in STATUS) with rejected inputs, an undecodable file, and a synthetic decodable clip without a person. No bench-press video has been processed, so overlay alignment and landmark quality remain unverified (Task 4).
- The overlay now preserves missing observations and bounded display gaps through `poseDisplay.ts`. Simulated component tests verify canvas calls and cleanup; real-media timing, anatomical alignment, and actual screen-reader announcements remain unverified (Task 4).
- The UI no longer offers other exercises or views, and its copy describes pose visualization only. Task 12 (D-028) deleted the unrendered `ExercisePicker.tsx` with its lift icons, `App.css` and the unreferenced Vite template assets in `src/assets/` and `public/`. Its Step 3 removed the squat/deadlift and front/45° metadata and the unused analysis types that implied analyzers, view-invariant biomechanics and numeric scores; `Exercise`, `CameraAngle` and `ClipSource` now hold only `bench`, `side` and `upload`. `math.ts` gap filling still has no consumer.

[STATUS.md](STATUS.md) tracks verification evidence for these items.

## Intended boundaries for the first milestone

- File eligibility/metadata validation runs before expensive processing.
- Session orchestration owns one active job, cancellation, stale-result protection, and media cleanup.
- Pose estimation produces observations and descriptive processing metadata. It does not produce bench-press judgments or bar-tracking output.
- Playback/overlay consumes video-relative observations and presents missing/uncertain data honestly.
- Future measurement functions consume explicit observations and output measurements with units and validity. A later findings layer attaches interpretations and supporting evidence.
- A small real-video verification path distinguishes actual inference and alignment from mocked orchestration tests.

Keep analysis logic independent of React. Reuse existing working boundaries instead of migrating stacks solely because a preferred technology was listed in the brief.

## Mobile direction and deferred services

The intended release is an installed mobile app. D-022 authorizes the iOS/Android
Capacitor prototype before full bench acceptance, prioritizing iPhone. Native
compilation and visible iPhone-simulator startup passed in run3; physical-phone
workflow and native video-inference checks remain future gates. Packaging does
not convert browser inference into a native MediaPipe implementation or establish
acceptable performance.

Record the tested device, OS, runtime, model, delegate, clip characteristics, processing time, failure/cancellation behavior, and available resource measurements. Do not choose the processing architecture from an App Store target alone. Prototype evidence determines whether local processing remains suitable or another implementation/service is justified.

Python/NumPy may support evaluation or a later analysis implementation. Task25's
Supabase/PostgreSQL backend serves manual workout accounts/sync under D-044.
Saving measurements and retaining/uploading raw videos remain separate decisions.

## Saved routines and library schema2 (Task16)

Historical Task16 introduction; current schema6 behavior is summarized above.

The same local IndexedDB document/revision now includes optional routines.
Database version remains1; document schema is2. Strict v1 records normalize in
memory by replacing only the version digit, without writing or adding an empty
array. This preserves exact-cap legacy records. The next explicit successful
transaction writes v2, still using final-size validation and atomic revision
comparison. Unknown/future/corrupt records remain untouched and block editing.

Routines hold name/unit/ordered definitions and independently optional set/rep
targets; actual completed sets never live in a template. Starting copies fresh
IDs/order/unit/targets into a new empty-set active workout, with no live template
reference. Existing active/history data therefore survive template edits/deletion.
Whole-routine edits carry the revision captured with their source record at open;
reload does not legitimize an old editor draft. The repository catches concurrent
changes during a save. React adds Routines/library/editor plus Home access; active
workouts display planned guidance separately from actual rows/counts. No media,
account/cloud/native service or dependency changes. Old binaries reject schema2
and require an app update/reload; do not silently strip new fields for old code.

## Manual rest timer (Task15)

`WorkoutRestTimer` is mounted by root App for the active workout, keyed by its
ID and outside conditional screens. Its local React state stores an idle phase,
a running Date.now finish time or paused milliseconds. Display updates use the
clock rather than counting callbacks; focus/visibility events catch up delayed
updates. Effects release intervals/listeners on pause/expiry/unmount. Completing
or discarding the workout after a successful save unmounts it; failed saves keep
the same timer. No persisted record/schema, media store or native plugin changes.
Reload/restart resets this session-only timer; completion is in-app, not an OS
notification. Default/presets are builder choices, not rest recommendations.

## Derived workout progress (Task17)

`core/workoutProgress.ts` reads validated completed history and produces readonly
`types/progress.ts` records. Exact saved exercise name and unit identify each
group. Actual logged sets supply heaviest weight, most reps and best reps at each
entered load. Each result retains its workout/exercise/set identity and original
weight/reps pair. Ranking uses secondary reps/weight, then earliest finish and
lexical source identity. Duplicate exercise entries share one workout chart point.

Home opens `WorkoutProgress`. Its native SVG shows all completed-workout points,
evenly spaced in finish order, with exact values and source links in tables.
Tables initially show 20 rows and reset paging on group/revision changes. Current
history is the only source, so reload/deletion recomputes results. Derived stats
add no persisted schema. Root navigation reuses saved-workout detail and retains
the active-workout-keyed timer.

## Manual workout backups (Task18)

`core/workoutBackup` validates the version 1 file envelope and uses existing v1/v2
library validation. Known-field comparisons ignore object-key order while keeping
array order. ID-based additions preserve current records. Conflicts reject the
whole import. Destination revisions and aggregate bounds drive the existing
repository transaction. Identical imports avoid writes.

The bounded FileReader helper decodes strict UTF-8 under a 4 MiB byte cap and
10-second read timeout. `WorkoutBackup` captures preview source/revision and
subscribes synchronously to load/busy/source changes, releasing stale readers.
Home owns navigation. The root rest timer retains its active-workout identity.

`mobile/workoutBackupExport` owns browser download URLs and native cache/share
artifacts. Filesystem 8.1.5/Share 8.0.3 are pinned and synchronized. iOS embeds the
file-timestamp privacy reason C617.1. All native formats write randomized files
under `Directory.Cache/gymbro-exports/`, creating missing parents. Android's
private FileProvider permits that subdirectory alone through explicit URI grants.
The former external-storage and whole-cache roots are removed; pending old
content URIs require a fresh export after upgrade. Native recipients retain access
to successful cache files, managed by the OS. Export messages report admission/handoff. Actual
file saving, picker behavior and performance need physical-device verification.

## Optional accounts and workout sync (Task25)

`main` mounts `AccountRoot`. Missing configuration opens the established guest
store. Configured accounts load the Supabase SDK on demand and restore email-code
sessions. Guest uses `gymbro-workouts`; an account uses
`gymbro-account:<service-host>:<user-uuid>`. Identity changes remount App and reset
the video session, links and timer. A session subscription event supersedes the
initial account lookup, including a late lookup failure. Startup errors offer
reload or explicit guest recovery only before any session event arrives.
Guest copying uses the existing additive,
revision-bound backup merge and leaves the guest source available.

`core/workoutSync` compares workout/routine/goal/body-entry/exercise-note records
against the previous shared snapshot. Independent changes merge; unchanged-side
deletions propagate,
and concurrent edits/deletes require a device/cloud choice. Active-to-finished
transitions retain the workout ID. Two distinct active workouts block merging.
`previewSync` captures local/cloud revisions. `confirmSync` owns the store busy
flag, checks the local preview and writes through a cloud compare-and-swap RPC.
The repository then commits `current` and `shared` together. A failed remote save
allows continued logging. Uncertain local commits require reload. Retrying reads
the server again against the previous local baseline, preserving explicit conflicts.

`accountService` validates public configuration, email/code inputs and manual
snapshots. Every database request pins the checked session's bearer token, then
checks identity again before accepting its result. Fetch has a 20-second abort
deadline. SDK authentication owns its persisted session/refresh lifecycle.
The backend migrations restrict reads to `auth.uid()`, revoke direct writes and
expose one owner-bound, validated, revision-checked RPC with a fixed search path.
`supabase/README.md` owns setup and verification boundaries. Cloud configuration,
hosted email/API behavior and physical-device sync still require observation.

## Workout summaries, set kinds and rest defaults (Task26)

Task26 introduced schema3; current writes use schema6. At that stage, strict
v1/v2 validation read only the original fields, then changed the version digit
without writes or added defaults.
An optional `kind` marks Regular/Warm-up sets, with missing kind interpreted as
Regular. Regular writes omit the field. Backup record identity and canonical sync
include kinds. The second Supabase migration extends the owner-only validator to
schema3 while preserving schema2 rows. Apply migrations in filename order.

After a confirmed finish, App selects the saved workout ID and opens a derived
summary. History can open the same summary. `core/workoutSummary` validates its
finished source and derives elapsed wall time, counts and entered-load volume.
Summary totals include warm-ups. Progress metrics skip marked warm-ups and
previous-value suggestions match the selected kind. Repeat copies the last
actual set's kind, while edit calls with an omitted kind preserve the saved kind.

`useExerciseRest` keeps bounded exact-name duration preferences in separate
guest/account localStorage keys. Settings failures retain session values with a
notice. AccountRoot passes its identity scope into App. Exercise controls can
start rest manually or provide the duration to opt-in auto-rest after a successful
new-set save. The root timer keeps its existing deadline/cleanup behavior, with
running state and auto-start reset on reload or workout/account change.

## Runtime reference sources

These sources establish available platform capabilities, not GymBro AI's measured performance or approval for distribution:

- [MediaPipe Pose Landmarker for iOS](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/ios): native support includes stored videos.
- [MediaPipe Pose Landmarker for Python](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/python): a future evaluation/implementation option.
- [Capacitor documentation](https://capacitorjs.com/docs): packaging the existing web application and native device integration.
- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality): distribution requires a useful, complete experience; a framework choice does not guarantee review outcomes.
