# Sorma current handoff

Updated 2027-01-02, America/Chicago. Read root and scoped `AGENTS.md` first.
This page is the short current state; dated evidence, checks and review
dispositions are in [STATUS.md](STATUS.md), accepted decisions in
[DECISIONS.md](DECISIONS.md). Explain each step briefly and proceed (D-024);
update docs once per task (D-036).

> **Direction changed in December 2026.** This page describes the code as built.
> For what the user has since decided, read
> [Read this first](DECISIONS.md#read-this-first-direction-since-2026-12-23).

## What the product is

Sorma ("Your second set of eyes", called Narova until 2026-12-31 and GymBro AI before that) ships only as iOS and Android apps
(D-065); PC and browser runs are developer checks. It is a manual workout log
(workouts, routines, progress, body log, backup/restore, sign-up and automatic
workout sync through Supabase) plus on-device video analysis: the user picks one exercise from
the fixed 31-entry catalog (`ml/gymbro_ml/exercises.py`, mirrored in the app)
and one local video; MediaPipe pose estimation (body landmark positions per
frame) runs on the phone and the app draws a skeleton overlay and the main
joint's 2D angle chart. It names a squat, deadlift or bench press by itself and
replays a squat on the 3D body (D-097). It also
counts squats and names a clearly higher or deeper rep, marked as a test.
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
  builds and starts the iPhone simulator app on GitHub's macOS runner, and its
  `ios-device` job builds an unsigned device `.ipa`. Both run only when started
  from the Actions tab; the files expire after one day. The user would sign it with their own
  free Apple ID in a Windows sideloading tool ([ios/README.md](../ios/README.md)).
  The user has an iPhone 12 Pro Max, no Android phone, no Mac and no paid
  Apple Developer membership.

## Current state by area

- **Goals and the future you's voice (D-105):** `src/core/goalPath.ts` and
  `src/core/futureVoice.ts`, shown by `src/mitra/Goals.tsx` and `src/future/`.
  The chosen path lives in Mitra's memory; the goals are worked out each time.
- **Landing page (D-102):** a separate small site in `site/`, not public and never in
  the app's build. Rules and commands: [site/AGENTS.md](../site/AGENTS.md). Not tried
  on a real phone or in Safari.
- **Sore spots, life, desk and past self (D-099):** screens in
  [src/care](../src/care/AGENTS.md) and `src/past/`, opened from Ask Mitra, a
  muscle on Home and Analyze. Marks and life live in Mitra's memory; kept squats
  in `src/store/squatStore.ts`. All stay on the device.
- **Vega:** `vega/` is a separate endurance coach app (FastAPI, Postgres, its own
  React site; see [vega/README.md](../vega/README.md)). The app no longer
  connects to it (D-082). It stays as the source for Mitra's training rules.
- **Evidence checks for Mitra's later versions (no caller in the app):** the
  [input builder](../src/core/modelInput.ts) packages cited evidence, and the
  [response checker](../src/core/modelResponse.ts) refuses answers that cite
  anything not sent and keeps known gaps. Adapters prepare
  [workout](../src/core/workoutEvidence.ts), [sleep](../src/core/sleepEvidence.ts),
  [nutrition](../src/core/nutritionEvidence.ts),
  [walking](../src/core/walkingEvidence.ts) and
  [wearable](../src/core/wearableVitalsEvidence.ts) evidence, tested on synthetic
  data only. [tests/coach/](../tests/coach/evaluation.ts) replays saved replies
  against four synthetic case pairs: `node tests/coach/printReport.mjs`,
  `replayCandidates.mjs` and `compareCandidates.mjs`. They call no model and give
  no score. The [design](superpowers/specs/2026-12-12-cross-source-training-insights.md)
  explains the split. No real model has been evaluated, and sending a
  model real health data needs a decision. The
  [HealthKit export check](../scripts/verify-healthkit-entitlements.mjs) still
  needs a signed device.
- **Look and navigation:** the app is black with ivory light. The opening, Home
  and Lift show no tab bar; History, Progress and Analyze (D-089) keep the
  four-tab bar, and so do the pages opened from Settings. There is no light
  version (D-104). UI work follows AGENTS "Visual design" and
  [DESIGN.md](DESIGN.md), and is checked as rendered screenshots.
- **3D body:** Settings, 3D body shows the sculpted man or woman (turn, light a
  muscle group, watch a squat). `src/body3d/` draws it with WebGL 2 from packed
  files in `public/models/body/`; read [BODY_FIGURE.md](BODY_FIGURE.md) for
  sources, licences, format and what is unproven.
- **Home (D-086):** the body, one line about what is next, Lift and Check form;
  a muscle opens its progress. Code and rules:
  [src/home/AGENTS.md](../src/home/AGENTS.md), `src/core/nextUp.ts` and
  `src/core/muscleProgress.ts`. `BodyRoom` in `App.tsx` holds the one figure that
  the opening, Home and Lift share. Browser specs move around with `goTo` in
  `tests/browser/app.ts`, because Home has no tab bar.
- **Build your body (D-098):** Settings has a beta screen where the 3D figure takes
  on someone's measurements, for 18 and over. Rules: [src/shape/AGENTS.md](../src/shape/AGENTS.md);
  the shape is `src/body3d/reshape/`, and another screen can wear it with
  `useBodyShape` in `src/lift/LiftBody.tsx`. Not tried on a phone.
- **Laptop Home:** a window of 1024 by 560 or more shows the body, progress by muscle and
  a slider through the weeks. Code and rules: [src/desk/AGENTS.md](../src/desk/AGENTS.md)
  and `src/core/trainingYear.ts`. Browser specs run at 1000 px wide, so they get the
  phone's Home; `desk.spec.ts` sets its own size. The same window gives the pages a top line and
  History, Progress and Check form a layout of their own (`src/desk/pages.css`, D-103).
- **Sleep debt and energy (D-094):** the Sleep sheet opens on Today, with
  sleep debt, the day's energy line and the best time to lift; the body's light follows
  it. After short sleep the next workout is offered with fewer sets. Code:
  `core/sleepEnergy.ts`, `core/lighterDay.ts`, `store/usualSets.ts`,
  `health/SleepToday.tsx`.
- **Apple Health (D-092):** on iPhone, Settings has an Apple Health page, and Home
  shows sleep and the heart when there are records. Read only, in memory only. Code
  and rules: [src/health/AGENTS.md](../src/health/AGENTS.md). The reader compiles on
  GitHub's Mac and has never run on an iPhone.
- **Meet the future you (D-095):** Home opens two likely versions of the
  person, with ranges for a lift, goals and past checks. Code and rules:
  [src/future/AGENTS.md](../src/future/AGENTS.md), `src/core/forecast.ts` and
  [FORECAST.md](FORECAST.md). Tested on made-up logs only.
- **Mitra (D-093):** "Ask Mitra" on Home's next workout answers, moves workouts,
  eases a day and remembers. Settings, You and your plan has how it talks, what it
  remembers and its AI. Code and rules: [src/mitra/AGENTS.md](../src/mitra/AGENTS.md).
  The iPhone's AI and real OpenAI and Anthropic accounts have never been tried.
- **Opening and setup (D-085):** the body wakes up, setup asks
  its questions once per library, and a greeting leads Home. Code and rules:
  [src/welcome/AGENTS.md](../src/welcome/AGENTS.md) and `src/core/trainingPlan.ts`.
  Tests start past it: `testSetup.ts` (jsdom) and `opening` in `tests/browser/app.ts`.
- **Lifting flow (D-084):** Lift opens black full-screen pages: choose a workout,
  arrange the list, log one set at a time, rest, summary. Code and rules:
  [src/lift/AGENTS.md](../src/lift/AGENTS.md) and `src/core/liftPlan.ts`. During a
  workout the app reopens there. The older one-page screen (`WorkoutEditor`) is
  behind "Full form"; tests of it go through `openFullForm` (browser) or
  `testNavigation.ts` (jsdom). History and the other screens still have
  the old look.
- **Exercises not to suggest (D-090):** "Don't suggest this" on an exercise swaps it
  for another of the same muscle and keeps it out of what Lift builds or offers
  next; Settings, You and your plan lists them. Saved as `training.avoid`; rules in
  `src/core/trainingPlan.ts`.
- **Workout app:** feature-complete for the approved slices (D-030 to D-060,
  D-069, D-070); recent work was data-loss safeguards, the library size
  limit, faster saves, the rescue file and the native safety copy. See the
  2026-11-16 to 2026-11-28 STATUS entries. History, Routines, Account,
  Progress, Backup, Body log and Help load on demand and focus their
  heading when they arrive. Chromium drops focus from a control the save
  disables; an App-level hook returns it after the save, and Workout,
  Routines, Body log and Backup place focus where the pressed control
  disappears. Back buttons say "Back to Home". A file read that a
  screen's development-only effect replay aborted now ends instead of
  staying on "Reading...", and starting a workout switches view without
  a frame of the old screen.
- **Accounts and sync (D-083):** with a configured service the app opens on
  sign-up by emailed code, syncs workouts by itself and can delete the account.
  These screens and Settings have the black and ivory look (D-088).
  Body data and videos stay on the device. Records use schema 8. The user's
  Supabase project needs every migration through
  `202701010001_exercises_not_suggested.sql`, and sign-up cannot work
  there until it has its own email sender and code templates
  ([guide](../supabase/README.md)). No build is connected to it yet.
  Records on a device are out of reach until the first sign-in, which needs
  a connection.
- **Rep labeling and the pilot kit (D-063, D-067):** in development builds only
  (D-082), on Analysis, "Label reps"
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
  handling and light system bar icons on black. iOS background processing cancels on real backgrounding.
  The Recording ID's SHA-256 fallback runs in a Web Worker with an in-thread
  backup. Android smoke (`npm run test:android`) passed cases 1-4 and 6 on
  2026-12-12; it has not run since D-082 changed cases 3 and 5.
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
7. Closed 2026-12-27: the coach runner and the Vega dev proxy were removed
   (D-082). Still open: a layout change so History calendar days reach 44 px.
8. From the focus, wording and coach fixes (second 2026-12-15 STATUS
   entry): whether Enter in the Reps, RPE or exercise name
   field should move focus (it closes the phone keyboard, and focus falls
   to the page); whether Progress, itself a tab, keeps its "Back to
   Home" link.
9. From the Analyze, sync preview and interface fixes (third 2026-12-15
   STATUS entry): the top bar's rule (current tab name, section names
   such as "Training", or no label); whether a clip's blind-labeling
   choice survives leaving Analyze (now results show on return and the
   annotator's answer alone decides "model-assisted"); whether pose-data
   save controls always show while labeling blind; where focus goes after Mark as done on Home.
10. From the History, Progress and sync fixes (fourth 2026-12-15 STATUS
   entry): how a weight typed with a decimal comma ("72,5") should be
   read, since Chromium turns it into 725 today; whether Progress lists
   exercises alphabetically regardless of letter case (now capitals
   first); whether "spelling N" is the right marker for look-alike
   names; whether tapping History while viewing a workout returns to
   the list; whether a second-tab conflict should offer to keep typed
   edits; and the Summary's "Back to Home" label when opened from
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
13. From the 2026-12-17 STATUS entry: the safety-copy conflict
   wording (delete or discard one version); "Analyze video" under each set in History
   detail (taller rows) or an icon-only button; History calendar days
   are 31-40 px at 320-360 px (below 44 px).
14. From the 2026-12-23 STATUS entry: whether the labeling step buttons
   ("−1s", "+0.1s") are named by their visible amounts; whether the
   Home start button's and Progress rows' second line joins their name;
   "1.000" saves 1 (a point-decimal read; joins the comma decision).
15. From the second 2026-12-23 STATUS entry: RPE on its own line in the
   phone set table at 320 px with Larger text; the new Help wording and
   whether Help should cover rep labeling, routine sharing, body log
   and goals, plates and warm-ups, and the backup reminder;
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
   accept).
21. From the 2026-12-27 defect hunt STATUS entry: Add goal in an exercise that already has one; body trend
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
  with other contents, as reset: it adds and deletes nothing, so this
  device's deletions since its last sync can return. A replacement at a
  higher revision is undetectable without a server-side library id (a
  migration). If a write's answer was lost and another device saved right
  after it, a record discarded in between can return once. Codex's `a70374b`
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
- From the 2027-01-02 security pass, all needing a phone to check: Mitra's
  memory, and on Android the sign-in, sit in the web view's storage, which
  iCloud and Google phone backups can include (the iPhone's sign-in is in the
  keychain, [what to check](STATUS.md)); the app sets no Content-Security-Policy; and two browser
  tabs can overwrite each other's Mitra memory. `npm audit` still lists
  `@capacitor/assets`, used only to make icons from our own files.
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

In D-082's build order, Apple Health comes next. History, Progress, Analyze and the
settings sheet still have the old look, which now stands out next to Home and Lift. Separately, the pilot below still waits for the user.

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
