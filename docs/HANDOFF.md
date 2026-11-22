# GymBro AI current handoff

Updated 2026-11-22, America/Chicago. Read root and scoped `AGENTS.md` first.
This page is the short current state; dated evidence, checks and review
dispositions are in [STATUS.md](STATUS.md), accepted decisions in
[DECISIONS.md](DECISIONS.md). Explain each step briefly and proceed (D-024);
update docs once per task (D-036).

## What the product is

GymBro AI ("Your second set of eyes") ships only as iOS and Android apps
(D-065); PC and browser runs are developer checks. It is a manual workout log
(workouts, routines, progress, body log, backup/restore, optional Supabase
account sync) plus on-device video analysis: the user picks one exercise from
the fixed 31-entry catalog (`ml/gymbro_ml/exercises.py`, mirrored in the app)
and one local video; MediaPipe pose estimation (body landmark positions per
frame) runs on the phone and the app draws a skeleton overlay and the main
joint's 2D angle chart. There is no rep counting, score or technique verdict
in the app. Videos are never uploaded.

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
  push. The user has an iPhone 12 Pro Max, no Android phone, no Mac and no paid
  Apple Developer membership.

## Current state by area

- **Workout app:** feature-complete for the approved slices (D-030 to D-059);
  recent work was data-loss safeguards, backup interruption checks, Android
  sharing scope and account-startup safety. See the 2026-11-1x STATUS entries.
  Supabase still needs the user's dashboard setup and all five migrations in
  order ([guide](../supabase/README.md)).
- **Rep labeling and the pilot kit (D-063, D-067):** on Analysis, "Label reps"
  (offered while a clip is still processing) hides model output, takes marks
  with buttons, keys or on-screen step buttons, pre-fills the Recording ID from
  the video file (`vid-` plus a short SHA-256 of size and first/last 4 MiB),
  and saves labels, marks CSV and optionally the pose trace through one share
  sheet ("Save all files"). Nothing is persisted, uploaded or scored in the
  app. [ml/PILOT_GUIDE.md](../ml/PILOT_GUIDE.md) is the recording plan and rep
  rubric for all 31 exercises; `gymbro_ml pilot-progress` counts collection
  progress and `gymbro_ml pilot` scores app-saved files per exercise with 95%
  ranges and annotator agreement.
- **Offline ML (D-062, D-064, D-068):** a catalog-driven rule detector
  (relative state machine, version 2 is the default) and a cycle-phase network
  (a small learned sequence model), both scored on one private, unlicensed
  research dataset kept outside the repository at
  `../gymbro-private-data/poserac/` (never commit, upload or ship it; models
  trained on it are test-only). Dev (89 videos): both count about half the sets
  within one rep; most errors are undercounts. Rule v3 (merging short cycles,
  unmerged branch `feat/ml-rule-v3-defragment`) changed no count; a train-only
  study found no single dominant undercount cause, so a fix must be
  per-exercise or learned. The test split is unread. Details: STATUS entries
  of 2026-11-17 to 2026-11-22.
- **Native:** iOS declares camera/microphone use for "Take Video" (the picker
  offers it); Android shows only a file chooser. Android uses native inset
  handling. iOS background processing cancels on real backgrounding.
  Unmerged/unpushed `fix/native-theme-bars` (`62a61d6`, `3452318`) synchronizes
  native backgrounds/icons with resolved appearance and strengthens smoke proof.
  Checks: 2179 passed/3 existing skips, 15 helpers, lint, build/sync, Android debug
  compilation. Final native check: launch passed; contrast failed under a focused
  Android system ANR dialog; cases 2–5 not run. Rendering remains unverified.
  Owned emulator stopped. Fresh Codex review found no material source issues.

## Open decisions for the user

1. MediaPipe Python 0.10.35 uploads usage metadata (no images or landmarks)
   with no supported off switch; no PC pose extraction until the user decides
   (block the host, pin an older version, or build from source).
2. Record and label round one of the pilot (6 exercises x 10 videos, a second
   person labels 10), following the guide. First check on the iPhone the
   device-only unknowns in the 2026-11-22 STATUS entries: Take Video opens
   the camera, the Recording ID matches for a video picked from Photos versus
   Files, `crypto.subtle` exists (else the ID field stays empty), Save all
   files delivers every file, processing time, and marks after backgrounding.
3. Pushing: local master is far ahead of origin; pushing also triggers the
   hosted iOS/Android builds.
4. `npm audit fix` (dev/build-only advisories; the shipped app has none).
5. Cleanup of merged worktrees and branches, and whether to keep the unmerged
   `feat/ml-multi-person-extract` (made results worse) and
   `feat/ml-rule-v3-defragment`. Preserve Task 4's branch.

## Known limits and backlog (details in STATUS)

- Nothing is verified on a physical phone: native sharing and cancel
  semantics, multi-file share targets, camera, speed, heat, battery.
- Several heavy unit tests time out under CPU load (2026-11-22 entry); a test
  task for them was offered to Codex.
- Android: an immediate force-stop can lose a just-changed appearance
  setting; WebGL warnings during empty-video inference.
- Optional Task C muscle diagram stays deferred: verify the MuscleMap and
  dataset licences and add NOTICE credit before any asset integration.
- [Engineering feasibility and risks](engineering/FEASIBILITY_AND_RISKS.md)
  lists the open risks and unresolved gates; read it before major AI work.

## Boundaries to keep

- Private videos, frames and pose traces stay outside Git; human data only in
  ignored `ml/private/` or `ml/runs/`. Tests use synthetic data only.
- No rep counting, scores, technique findings, medical claims or learned-model
  app integration without a new decision. No real-data training of shipped
  models, media transmission, spending or deployment is approved.
- Phone work over the PC (ports 5195/5196 on a trusted private connection)
  needs the user present; firewall, VPN, router, account and repository
  settings changes are the user's.
- Git: typed branches from local master, Conventional Commits, atomic green
  commits, fast-forward integration, no force-push, no attribution trailers.

## Next task

The next step belongs to the user: decide item 1 and record pilot round one.
Without that, useful agent work is limited to app defects, test reliability
and reviews of open branches.
Before integrating the native appearance branch, rerun its strict
`--only-appearance` check on a stable owned emulator. D-024 teaching applies;
continued development was authorized. Phones and OS settings remain user-owned.
