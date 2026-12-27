# GymBro AI current handoff

Updated 2026-12-23, America/Chicago. Read root and scoped `AGENTS.md` first.
This page is the short current state; dated evidence, checks and review
dispositions are in [STATUS.md](STATUS.md), accepted decisions in
[DECISIONS.md](DECISIONS.md). Explain each step briefly and proceed (D-024);
update docs once per task (D-036).

> **Direction changed in December 2026.** This page describes the code as built.
> For what the user has since decided, read
> [Read this first](DECISIONS.md#read-this-first-direction-since-2026-12-23).

## What the product is

GymBro AI ("Your second set of eyes") ships only as iOS and Android apps
(D-065); PC and browser runs are developer checks. It is a manual workout log
(workouts, routines, progress, body log, backup/restore, optional Supabase
account sync) plus on-device video analysis: the user picks one exercise from
the fixed 31-entry catalog (`ml/gymbro_ml/exercises.py`, mirrored in the app)
and one local video; MediaPipe pose estimation (body landmark positions per
frame) runs on the phone and the app draws a skeleton overlay and the main
joint's 2D angle chart. Development builds also count back squats (D-081).
There is no score or technique verdict in the app. Videos are never uploaded.

## How to start

- Node 22.23.2 per process (`.nvmrc`; keep the user's global Node 20); print
  `node -v`. Checks: `npm test`, `npm run lint`, `npm run build`,
  `npm run test:browser` (port 4179, one suite at a time; previews use 4183).
- Offline ML tooling in `ml/` (Python 3.12 venv; see [ml/README.md](../ml/README.md)):
  `.venv/Scripts/python -m pytest`. The app never imports `ml/`.
- Android: SDK in `D:\Android\Sdk` (platform/build-tools 36), virtual phones
  (AVDs) `GymBro_Pixel` (the user's, emulator-5554) and `GymBro_Codex`
  (emulator-5556) in `D:\Android\avd`. Build with `npm run mobile:sync` then
  `android/gradlew.bat assembleDebug`; package `com.gymbroai.app`.
  `npm run test:android` drives the debug app on 5556
  ([suite guide](../tests/android/README.md)). An emulator is not phone validation.
- iOS cannot run on this Windows PC. `.github/workflows/mobile-builds.yml`
  builds and starts the iPhone simulator app on GitHub's macOS runner after a
  push, and its `ios-device` job builds an unsigned device `.ipa` (master
  pushes since 2026-11-28 trigger it; no result is recorded yet, and its
  artifact expires after one day). The user would sign it with their own
  free Apple ID in a Windows sideloading tool ([ios/README.md](../ios/README.md)).
  The user has an iPhone 12 Pro Max, no Android phone, no Mac and no paid
  Apple Developer membership.

## Current state by area

- **Endurance with Vega (prototype, dev only):** `vega/` holds the Vega
  endurance coach (FastAPI + Postgres + its own React app; see
  [vega/README.md](../vega/README.md)). In `npm run dev`, Settings > Endurance
  signs in to a locally running Vega through the `/vega-api` proxy, imports a
  watch file, shows the training log and a demo insight. Not in production
  builds or the phone apps; the native design is the next step in the
  [prototype plan](superpowers/plans/2026-12-09-vega-endurance-prototype.md).
  The independent review (2026-12-11 STATUS) found no Critical/High issues;
  its two Low findings are fixed. D-071 now sets Endurance's scope, accounts,
  data and coach-text limits; the insight follows them (no self-rated
  confidence; "Demo coach" or "Written by AI" label). The dev proxy (and
  `npm test`) refuse a `VEGA_API_TARGET` that is not this computer unless
  `VEGA_API_ALLOW_REMOTE=1` is set; using that override is outside D-071.
  Next Endurance step: the native connection design.
- **Cross-source training insights:** the
  [design](superpowers/specs/2026-12-12-cross-source-training-insights.md)
  puts cross-domain inference in the model and evidence preparation in GymBro.
  The [input builder](../src/core/modelInput.ts) packages cited evidence.
  The [response checker](../src/core/modelResponse.ts) resolves observations
  from that evidence and preserves known gaps. In `npm run dev`, Settings >
  "Coach check-in (demo)" runs both on synthetic meal-timing records with a
  fake model: one accepted answer and one fallback for a citation GymBro
  never sent. Not in production builds. [tests/coach/](../tests/coach/evaluation.ts)
  holds four synthetic case pairs that keep the question and change one piece
  of evidence, with expected facts, supporting records, claims a reviewer must
  reject and replayed fake replies; `runEvaluationCase` accepts any model.
  Code checks citations and gaps only; a person still judges the wording.
  `node tests/coach/printReport.mjs` (add `--write` for
  `test-results/coach-evaluation-report.md`) prints a deterministic report of
  every replayed case: outcome, structural issues and the claims a person
  must still judge. It calls no model and gives no score.
  The [workout evidence adapter](../src/core/workoutEvidence.ts) turns
  completed GymBro workouts in a window into one cited record per logged set
  (warm-up or regular, own unit, added load or assistance, no targets or
  notes); no screen uses it yet. A stored exercise name with characters the
  model input refuses gets U+FFFD in its label, and its `sources` entry keeps
  the exact stored name.
  The [Vega evidence adapter](../src/core/vegaActivityEvidence.ts) prepares
  recorded endurance summaries with explicit units and timestamps. It is
  synthetic-tested and has no live caller. The demo discards an earlier
  result on a new selection, including a return to the same scenario. It
  shows origin and relay for every observed record, and gap spans and times
  without a known zone in labelled UTC.
  [Duplicate merging](../src/core/coachActivityDedup.ts) joins records only
  through an athlete-confirmed link, keeps every copy's source, reports and
  drops differing measurements and times, and refuses repeated source reads.
  The [source session](../src/core/coachSourceSession.ts) binds a confirmed
  health store or external account to one library in memory and discards
  reads on sign-out, library switch or disconnect. No screen reaches either
  yet; the training-input builder and the bound request use them.
  Open for the user: whether duplicate measurements may differ by a
  tolerance (exact match now), and how a screen should treat Vega's unknown
  time zone, which makes every Apple/Vega merge report a time conflict.
  [Check-in evidence](../src/core/coachCheckInEvidence.ts) separates a planned
  run, a self-report and an unanswered window. [Meal timing](../src/core/coachMealTiming.ts)
  measures elapsed time for explicitly paired, timestamped evidence. Both use
  synthetic tests; the dev demo calls meal timing (below), and check-in
  evidence has no app caller yet.
  [Nutrition evidence](../src/core/nutritionEvidence.ts) copies reported
  amounts and units unconverted and lists unreported nutrients as missing;
  [sleep evidence](../src/core/sleepEvidence.ts) counts the union of asleep
  stages in a window minus awake time and returns gaps, never zero sleep.
  Both are synthetic-tested; the dev demo sends its meals through the
  nutrition adapter, and no caller supplies sleep data yet.
  The demo now builds its request with
  [buildCoachTrainingInput](../src/core/coachTrainingInput.ts) and measures
  each paired meal-to-run interval with `measureLoggedMealTiming` (a date-only
  meal gives no interval; a time that is not the exact `toISOString` spelling
  is `time-unreadable`, apart from a date-only `time-imprecise`). The screen
  lists records the evidence cap left out,
  separate from missing data, and shows a point gap as one UTC time.
  [runBoundCoachRequest](../src/core/runBoundCoachRequest.ts) keeps one source
  read open through the source and model stages, so a library switch,
  sign-out or disconnect discards the old result.
  [runMultiSourceCoachRequest](../src/core/runMultiSourceCoachRequest.ts)
  does the same for one or more confirmed sources at once, applies
  athlete-confirmed duplicate links (one run from two sources reaches the
  model once) and delivers all or nothing. Both runners stop after a read
  time limit (default 30 s, whole milliseconds) with an error naming the
  silent sources and send nothing to the model; a reader that throws
  before returning a promise stops the run and no later reader is called.
  A saved link naming a record no source
  returned fails the request; whether to relax that is the user's call
  (2026-12-15 STATUS). Synthetic [walking](../src/core/walkingEvidence.ts)
  and [wearable vitals](../src/core/wearableVitalsEvidence.ts) adapters
  and partial/denied/stale feed tests exist; `node
  tests/coach/compareCandidates.mjs <a.json> <b.json>` compares two reply
  files without a score.
  [compareRecordedRuns](../src/core/coachRunComparison.ts) gives `to - from`
  differences for same-name, same-unit measures of two recorded runs.
  `node tests/coach/replayCandidates.mjs <replies.json>` replays saved model
  replies against the evaluation cases (no score, no model call). The two
  request runners, the new adapters and run comparison have no caller yet.
  The screen shows a listed record's note (for example why a meal-to-run
  interval is unavailable), and the demo's fake model takes its quoted hours
  and citations from the request it receives. A bound request is checked
  before any source read; a run comparison names each side's label and time.
  The screen gives model inferences their own heading, marks its lists as
  lists for iOS VoiceOver, and names each demo radio by its short label.
  Next: a live model or real health data each need a separate decision; no
  real model has been evaluated.
  The [HealthKit export check](../scripts/verify-healthkit-entitlements.mjs)
  compares separate profile and signed app JSON files. Live HealthKit still
  needs a signed-device check. Strava product access through MCP
  needs separate authorization. D-071 still governs Vega.
- **Look and navigation:** four-tab bar (Workout, History, Progress,
  Analyze) with other screens in the settings sheet, and the chalk-and-iron
  identity in [DESIGN.md](DESIGN.md). UI work follows AGENTS "Visual design"
  and is checked as rendered screenshots in Dark and Light.
- **Workout app:** feature-complete for the approved slices (D-030 to D-060,
  D-069, D-070); recent work was data-loss safeguards, the library size
  limit, faster saves, the rescue file and the native safety copy. See the
  2026-11-16 to 2026-11-28 STATUS entries. History, Routines, Account,
  Progress, Backup, Body log and Help load on demand and focus their
  heading when they arrive. Chromium drops focus from a control the save
  disables; an App-level hook returns it after the save, and Workout,
  Routines, Body log and Backup place focus where the pressed control
  disappears. Back buttons say "Back to Workout". A file read that a
  screen's development-only effect replay aborted now ends instead of
  staying on "Reading...", and starting a workout switches view without
  a frame of the old screen.
  Supabase still needs the user's dashboard setup and all five migrations in
  order ([guide](../supabase/README.md)).
- **Rep labeling and the pilot kit (D-063, D-067):** on Analysis, "Label reps"
  (offered while a clip is still processing) hides model output, takes marks
  with buttons, keys or on-screen step buttons, pre-fills the Recording ID from
  the video file (`vid-` plus a short SHA-256 of size and first/last 4 MiB),
  and saves labels, marks CSV and optionally the pose trace through one share
  sheet ("Save all files"). On iOS the app folder is visible in Files and in
  Windows' Apple Devices app for cable transfer (iCloud Backup includes it, so
  the guide says to delete files after copying). Nothing is persisted,
  uploaded or scored in the app. [ml/PILOT_GUIDE.md](../ml/PILOT_GUIDE.md) is the recording plan and rep
  rubric for all 31 exercises; `gymbro_ml pilot-progress` counts collection
  progress and `gymbro_ml pilot` scores app-saved files per exercise with 95%
  ranges, annotator agreement and turnaround timing. `gymbro_ml rep-measures`
  computes offline phases, tempo and signed angle excursions with explicit
  unavailable reasons. A proposal for in-app rep counting (not accepted) is in
  [docs/superpowers/specs/2026-11-26-in-app-rep-counting-design.md](superpowers/specs/2026-11-26-in-app-rep-counting-design.md).
- **Offline ML (D-062, D-064, D-068):** a catalog-driven rule detector
  (relative state machine, version 2 is the default) and a cycle-phase network
  (a small learned sequence model), both scored on one private, unlicensed
  research dataset kept outside the repository at
  `../gymbro-private-data/poserac/` (never commit, upload or ship it; models
  trained on it are test-only). Dev (89 videos): both count about half the sets
  within one rep; most errors are undercounts. Rule v3 (merging short cycles,
  unmerged branch `feat/ml-rule-v3-defragment`) changed no count; a train-only
  study found no single dominant undercount cause, and train-only grouped
  cross-validation of per-exercise thresholds did not pass its pre-registered
  bar, so hand-tuned rules look exhausted on this dataset; a learned counter
  needs consented training data. The test split is unread; dev has one look
  left, reserved for comparing the best candidate alongside pilot data.
  Details: STATUS entries of 2026-11-17 to 2026-11-26.
- **Native:** iOS declares camera/microphone use for "Take Video" (the picker
  offers it); Android shows only a file chooser. Android uses native inset
  handling, system bars follow the app's appearance (emulator-measured), and
  the appearance choice is committed to SharedPreferences before it is shown
  (D-042 amendment). iOS background processing cancels on real backgrounding.
  The Recording ID's SHA-256 fallback runs in a Web Worker with an in-thread
  backup. Android smoke (`npm run test:android`) passed cases 1-4 and 6 on
  2026-12-12; case 5 is partial because the synthetic video has no person.
  Android back closes the intro, Settings, pickers and confirm boxes
  one at a time (emulator-checked 2026-12-23, smoke case 7); with
  nothing open it does nothing.
  Checked radios and checkboxes draw in the accent colour in the emulator's
  WebView (at least 6.9:1 resting, 2026-12-12 STATUS).

## Open decisions for the user

1. MediaPipe Python 0.10.35 uploads usage metadata (no images or landmarks)
   with no supported off switch; no PC pose extraction until the user decides
   (block the host, pin an older version, or build from source).
2. Record and label round one of the pilot (6 exercises x 10 videos, a second
   person labels 10), following the guide. First check on the iPhone the
   device-only unknowns in the 2026-11-22 STATUS entries: Take Video opens
   the camera, the Recording ID matches for a video picked from Photos versus
   Files, the Recording ID fills in by itself (a built-in SHA-256 covers a
   missing `crypto.subtle`), Save all files delivers every file, processing
   time, and marks after backgrounding.
3. Hosted results need the user's GitHub sign-in: "Non-human browser checks"
   failed at `15266cb` and `d0259bd` (2026-12-10 STATUS; the local suite
   passes on master, and `c75cbb1` on `ci/browser-check-reliability`
   patches the old top navigation and is no longer needed), and no iOS or
   Android build result is recorded.
4. Storage proposal ([design](superpowers/specs/2026-11-28-workout-storage-design.md)):
   the native safety copy (option A) is built (D-070); per-workout records
   (option B) wait for iPhone timing.
5. Branch cleanup (2026-12-23, user-approved): GitHub now holds only
   `master` and Task 4's `feat/task4-browser-acceptance` (preserve it);
   every merged and superseded branch, including the two ML experiments,
   was deleted. Codex: twelve local coach and Vega branches still carry
   1-3 commits not on master (`chore/vega-ci-followups` holds the
   `a70374b` line-ending fix); merge or close them.
   `feat/ml-synthetic-dev-gap` is in master but its folder has two
   uncommitted files.
6. Record a decision for the Strong/Hevy/FitNotes CSV importer already on
   master: D-038 covers only GymBro's own JSON backup.
7. Coach runner (2026-12-15 STATUS): should a saved duplicate link that
   names a record no source returned be ignored or dropped and reported
   instead of failing the request, and should two accounts at one
   provider be tagged per record or refused in one request? Also open:
   whether the `VEGA_API_ALLOW_REMOTE` dev override should exist at all,
   and a layout change so History calendar days reach 44 px.
8. From the focus, wording and coach fixes (second 2026-12-15 STATUS
   entry): how the read-timeout message names two accounts at one
   provider (an athlete label on the source confirmation, ordinals that
   match a future source picker, or a screen naming them from
   `error.sources`); whether Enter in the Reps, RPE or exercise name
   field should move focus (it closes the phone keyboard, and focus falls
   to the page); whether Progress, itself a tab, keeps its "Back to
   Workout" link.
9. From the Analyze, sync preview and interface fixes (third 2026-12-15
   STATUS entry): the top bar's rule (current tab name, section names
   such as "Training", or no label); whether a clip's blind-labeling
   choice survives leaving Analyze (now results show on return and the
   annotator's answer alone decides "model-assisted"); whether pose-data
   save controls always show while labeling blind; whether the sync
   preview's replaced list also shows the cloud's new name and uses one
   date style; where focus goes after Mark as done on Home.
10. From the History, Progress and sync fixes (fourth 2026-12-15 STATUS
   entry): how a weight typed with a decimal comma ("72,5") should be
   read, since Chromium turns it into 725 today; whether Progress lists
   exercises alphabetically regardless of letter case (now capitals
   first); whether "spelling N" is the right marker for look-alike
   names; whether tapping History while viewing a workout returns to
   the list; whether a second-tab conflict should offer to keep typed
   edits; and the Summary's "Back to Workout" label when opened from
   History.
11. From the 2026-12-16 STATUS entry: read a comma as a decimal point
   or only flag it (flagging now); the start form's unit default (always
   lb); what Android back does with nothing open (nothing now); whether
   Hevy bodyweight, timed, failure and dropset rows are skipped with a
   warning instead of refusing the file; replacing changed imported
   workouts on re-export; the import preview's UTC times; whether an
   unchanged routine save should write; import of duplicate routine
   names; the Analyze skeleton and chart colours and which control is
   loud once a clip is loaded; the installable app description; and
   wording: "spelling N", "less assist", "Mark as done" vs "Dismiss".
12. From the import wording, body number and editor fixes (second
   2026-12-16 STATUS entry): whether the new refusal wording for CSV,
   device, safety-copy and guest data reads well; whether body values
   past 20 decimals should keep "1E-25" style; how a tiny converted
   weight shows ("≈ 0 lb" now; "under 0.5 lb", hidden, or a rounding
   note); whether closing Workout warns about edited warm-up rows left
   in a closed panel (no warning now); whether the Analyze overlay fade,
   processing layer fade and progress ring motion stay.
13. From the 2026-12-17 STATUS entry: the guest-copy and safety-copy
   conflict wording (delete or discard one version; "Signing out opens
   the guest library"); "Analyze video" under each set in History
   detail (taller rows) or an icon-only button; History calendar days
   are 31-40 px at 320-360 px (below 44 px).
14. From the 2026-12-23 STATUS entry: whether the labeling step buttons
   ("−1s", "+0.1s") are named by their visible amounts; whether the
   Home start button's and Progress rows' second line joins their name;
   "1.000" saves 1 (a point-decimal read; joins the comma decision).
15. From the second 2026-12-23 STATUS entry: RPE on its own line in the
   phone set table at 320 px with Larger text; the new Help wording and
   whether Help should cover rep labeling, routine sharing, body log
   and goals, plates and warm-ups, appearance and the backup reminder;
   Backup's boxed sections (a restyle per DESIGN.md); Account's intro
   when accounts are not configured; a one-point Progress chart; the
   empty "Choose video" area beside an open clip.
16. From the third 2026-12-23 STATUS entry: on WebKit (iPhone) a
   multi-character insertion like "22,5" can still save 225 - make the
   weight a text field the app parses, or accept and state the limit;
   whether every heading the app focuses shows the focus ring (some do
   now, others set none); where focus goes after Enter logs a set or
   adds an exercise (the page body now, so the keyboard closes); the
   tab bar's place in Tab order (before the content now) or a skip link;
   Escape in inline set and body-entry editors.
17. From the 2026-12-25 STATUS entry: focus after a reopened intro goes
   to the Settings gear (or the Home heading); the Analyze h1 is the
   tagline; save confirmations can be announced twice; the no-pose
   notice may be announced twice or not at all; where the body form's
   alert sits when its fields stack; Progress while a reload is needed
   (hidden now, or read-only); refusal text repeated in the top alert
   and inline; the correction editor fully disabled after a conflict;
   Cancel disabled in the goal and body forms while the store refuses.
18. From the 2026-12-25 retry and live region STATUS entry: whether to
   find body log entries already saved twice by a retried save (two real
   entries can share a date and values); the crash screen's title read
   inside its alert; Progress empty states now announce only their
   sentence, without the title; the storage alert no longer reads the
   rescue offer; more room for the rep records table at 320 px with
   Larger text (a shorter date or stacked rows).
19. From the retried sets STATUS entry: whether re-choosing the same
   routine file after an unconfirmed import counts as a retry (today it
   imports again); whether Repeat last set should guard a retry (a
   second press means one more copy); whether a goal retry that matches
   the landed goal should succeed instead of "You already have a goal".
20. From the 2026-12-26 defect hunt STATUS entry: whether a backup
   conflict with the active workout should advise discarding it (it
   says "Choose another backup"); whether History search should ignore
   accents; calendar week start by locale, arrow keys across months and
   jumping to a typed date; the conflict text after another tab deleted
   the workout; while labeling blind, the pose-file controls show
   whether a pose was found (hide them, allow them for no-pose clips, or
   accept); after sign-in the app opens Workout, not Account; a failed
   Confirm after another tab saved does not say the cloud was updated;
   the sync preview does not list cloud records this phone deleted.
21. From the 2026-12-27 defect hunt STATUS entry: whether a signed-in
   account's own library may open offline from a saved session that
   cannot be verified (today an expired token offline offers only
   guest use); Add goal in an exercise that already has one; body trend
   points placed by date; future-dated body entries in "Last month";
   Help search treating "warmup" and "warm-up" alike; the wording of
   the out-of-space and safety copy outcome lines.

## Known limits and backlog (details in STATUS)

- Nothing is verified on a physical phone: native sharing and cancel
  semantics, multi-file share targets, camera, speed, heat, battery.
  Playwright's WebKit on Windows found no iPhone-relevant defect, but it
  cannot decode H.264 or play Web Audio, so it says nothing about media.
  `npm run test:browser:webkit` runs the suite there without `@h264` tests.
- The browser suite warms the dev server before the first spec (up to
  3 minutes); a slower PC or Linux CI may need a longer limit, and the
  restart after Vite's 504 is checked only against a synthetic server.
- Sync treats a cloud library at a lower revision, or at the same revision
  with other contents, as reset: preview adds and deletes nothing, so this
  device's deletions since its last sync can return. A replacement at a
  higher revision is undetectable without a server-side library id (a
  migration); the preview names what Confirm deletes from this phone and
  the records it replaces with the cloud's version. Codex's `a70374b`
  (LF line endings for Vega sample fixtures) is still only on
  `chore/vega-ci-followups`.
- Still open from the bug hunt and the fixes that followed (2026-12-14
  STATUS entries): one-tap Remove set and RPE carry-over (product
  questions). Under heavy load the `modelInput` size test nears its
  limit. Accessibility audit
  leftover: History calendar days are 37-43 px at Larger text or 360 px
  (a layout call).
- Typed numbers: every weight, measurement, rep-mark time and custom
  rest field flags a comma the field dropped and refuses the save (RPE
  excepted). The iPhone decimal keypad may have no minus key for
  assisted loads, and phone keypads may send the comma differently
  (unchecked on a phone). Pastes are refused unless the pasted text
  landed intact; a point dropped next to the existing point is not
  caught. A multi-character insertText is checked like a paste in
  Chromium and the Android WebView (emulator-checked with DevTools); in
  WebKit the event's data is already stripped, so "22,5" can save 225
  there. No real keyboard path into a number field is known.
- A save that lands after the repository's 10 s timeout is reported
  unconfirmed; after Reload the form says what was saved and the next
  save is new (sets, exercises, warm-ups) or writes nothing if identical
  (body log, routines). Routine file imports and Repeat last set are not
  guarded (decision 19). How often a commit outlasts 10 s on a phone is
  unmeasured.
- Defect-hunt leftovers (2026-12-26 STATUS entry): re-importing a
  Strong CSV with the other unit adds every workout again (by design of
  its IDs); the exported CSV has no BOM, so Windows Excel may garble
  non-ASCII names (unchecked); routine names with accents or non-Latin
  letters export with shortened file names; the rest timer follows the
  device clock, so a clock change shortens or holds a rest; with timer
  controls open at 320 x 568 Larger text the docked timer covers most
  of the page; a model-start failure shows the raw technical error;
  Android's picker may grey out .json files (needs a phone).
- From the 2026-12-27 hunts: every load failure says "try reloading",
  even with no IndexedDB or a newer database; a "detect" failure still
  shows the raw error; warm-up loads can fall below the bar; the picker
  offers a look-alike custom exercise differing only in accents or
  case; rest defaults changed in another tab show only after a reload;
  weekly consistency bars shrink to stubs at 320 px Larger text; body
  entry dates are stored as local midnight, so travel can shift a day.
- Typed numbers: the dropped-character guard now checks IME-composed
  and dragged text (2026-12-27); a real keyboard's composition (Gboard,
  iOS) is unmeasured, and WebKit's order is taken from its source.
- Small leftovers (2026-12-23 and 2026-12-25 STATUS entries): the
  disabled drop-area video icon is 1.9-2.1:1 (decorative); the active
  workout has many landmarks and the Rest timer h2 comes last; the rep
  records table fits 320 px Larger text by 2 px, so a wider weight or
  date format would scroll; the focus test helper does not model
  Chromium's blur when a focused element is removed.
- Model start runs on the page's main thread: one 2.6-3.8 s task on Windows
  Chromium, so a Cancel tap waited 4.8-7.0 s. Moving MediaPipe off the main
  thread changes `PoseEngine` and needs a decision; phone timing unmeasured.
- Android: WebGL GL_INVALID_OPERATION messages come from the pinned
  MediaPipe GPU path on the emulator (tests/android/README.md). Appearance
  reads and writes time out after 2 s and the first paint uses the saved
  native choice ([src/mobile/README.md](../src/mobile/README.md)); the
  branded splash is not covered.
- Storage: the app requests persistent storage at startup and Backup shows
  the device's answer; a failed load offers a raw rescue file; each library
  keeps a native safety copy (D-070) that the app offers to restore, above
  whichever screen opens, after a wipe. None of these is checked on a phone
  yet.
- Saves reuse frozen validated history and no longer re-check the library
  for its next revision (Log set about 42 ms at 1000 workouts in Chromium,
  was about 60 in the same paired runs); the remaining cost (IndexedDB put
  and read-back, one full check) still grows with history because the
  library is one IndexedDB record. The Workout screen's 90% capacity note
  reuses the size a save recorded instead of serializing the log. The
  library limit is now measured in backup/cloud bytes (D-069), so 1000
  workouts is the real cap.
  Screens fade in (opacity only). Touch sizes, contrast, hover and pressed
  states are browser-checked only (2026-11-27 STATUS).
- Optional Task C muscle diagram stays deferred and needs approval. Licences
  are checked ([note](research/2026-11-27-muscle-assets-licensing.md):
  MuscleMap geometry and the dataset's non-media data are MIT; its media are
  excluded); add the full licences and NOTICE credit with any integration.
- [Engineering feasibility and risks](engineering/FEASIBILITY_AND_RISKS.md)
  lists the open risks and unresolved gates; read it before major AI work.

## Boundaries to keep

- Private videos, frames and pose traces stay outside Git; human data only in
  ignored `ml/private/` or `ml/runs/`. Tests use synthetic data only.
- No rep counting beyond D-081, scores, technique findings, medical claims or
  learned-model app integration without a new decision. No real-data training of shipped
  models, media transmission, spending or deployment is approved.
- Phone work over the PC (ports 5195/5196 on a trusted private connection)
  needs the user present; firewall, VPN, router, account and repository
  settings changes are the user's.
- Git: typed branches from current `origin/master`, Conventional Commits, atomic green
  commits, fast-forward integration, no force-push, no attribution trailers.

## Next task

The next step belongs to the user: download the unsigned iPhone build from a
current "Mobile prototypes" run (start one from the Actions tab if the last
artifact has expired), install it on the iPhone and run the pilot guide's
first check,
then record pilot round one. On the phone also note what Backup reports
for storage protection, and that no safety copy offer appears on a normal
launch. After pilot results, answer the rep counting
proposal's open questions. Without those, agent work is app defects, test
reliability, reviews and the synthetic coach slices for development builds;
a live model or real health data needs a decision. D-024 teaching applies; continued
development was authorized. Phones and OS settings remain user-owned.
