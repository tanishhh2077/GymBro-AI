# GymBro AI current handoff

Updated 2026-11-21, America/Chicago. Read root/scoped AGENTS.md first.
Follow D-024/D-036. Detailed evidence is in [STATUS.md](STATUS.md).

## Current Android emulator developer check

Branch `test/android-emulator-smoke` is unmerged/unpushed. `test:android` drives
the real debug APK on isolated `GymBro_Codex` / emulator-5556; see the
[suite guide](../tests/android/README.md). Startup inset/icon errors were fixed.
Final run: scenarios 1/2/3/4/6 passed; 5 partial (backup/labels/marks native
handoffs passed; no pose exists to export). Exit 2 means that coverage gap.
Local model/WASM responses were 200; no remote/write attempts observed.
Immediate-stop appearance loss and WebGL warnings remain explicit limits;
normal background/relaunch passed. Emulator shut down; user's device untouched.
Checks: 2154 passed/3 existing skips, six helper tests, lint, build/sync, debug
compilation; fresh independent Codex review found no significant issues.
Next: separately authorized positive-pose export coverage and user-owned phone
pilot; camera, phone performance/heat/battery and iOS remain unvalidated.
Teaching: user authorized this suite/driver download; D-024 explain-and-proceed.

## Current backup interruption verification

User approved all three investigation/verification steps. No product defect was
reproduced; runtime code is unchanged. Eight new unit/component cases and two
browser cases cover stale reads, timeout/error/abort cleanup, lost restore
acknowledgements and competing saves before commit, with recovery preserving data.
Codex implemented; fresh independent review found no significant issues.
Checks: 41 focused cases, full 2128 passed/3 existing skips/142 files, lint/build,
and all five backup browser cases passed. Two-tab checks use real local IndexedDB;
controlled callbacks do not establish phone/provider behavior or crash durability.
No native sync rerun, full browser suite, phones or ML checks; runtime/native
packaging evidence remains the prior source-identical run. Nothing pushed.
Next: supported app triage; user-owned phone/E1/E2 work remains.
Teaching: user authorized the bounded investigation; D-024 explain-and-proceed.

## Current account startup safety and provider handover

The user finished using Fable and authorized continued hard tasks in Codex.
Fable's latest ML diagnosis is committed through ca4f925; no ML changes here.
Account/guest session events now supersede both success and failure of the initial
session lookup, including events during subscription. A delayed failure cannot
replace a usable library/screen with startup recovery. Genuine initialization
failure still offers reload/explicit guest fallback; identity isolation is intact.
Codex implemented; fresh independent Codex review found no significant issues.
Checks: 59 focused passed/1 existing skip, full 2120 passed/3 existing skips/142
files, lint, build/native sync (27 files/platform), and the account browser case.
No data-format, dependency, cloud setup or ML change; nothing pushed. Hosted
authentication, full browser suite and phones were not run. Next: supported
app defects; the phone/E1/E2 pilot still needs the user. Teaching: D-024 proceed.

## Current Android sharing hardening

User-selected option 1 is implemented: the private FileProvider allows only
`gymbro-exports/` within cache. All native export formats create/use that folder;
successful handoffs remain OS-managed and failed exports clean up only their file.
Old pending Android content URIs need a fresh export after upgrade; existing cache
files are untouched. No backup-policy, dependency or ML change.
Codex implemented and a fresh independent Codex review found no significant issues.
Checks: 45 focused cases, full 2116 passed/3 existing skips/142 files, lint,
build/native sync (27 files/platform), and seven selected browser cases passed.
Android SDK is absent: no native compilation or physical-phone sharing verified.
Docs updated; nothing pushed. Next: user-present Android recipient-access testing
when a device is available; app-only triage remains separate from Claude's ML work.
Teaching: user approved option 1; explain-and-proceed under D-024.

## Current app fixes: goal-draft safety

Goal Cancel now uses the existing discard confirmation. Declining preserves new,
edited and validation-rejected drafts; unchanged/reverted forms close directly.
Progress overview/detail navigation now uses the same shared guard: opening an
exercise or returning to Progress cannot silently drop a goal draft. Declining
keeps the current screen and inputs; confirmed discard saves nothing. Successful
saves and reverted drafts clear the guard. Existing focus behavior is retained.
Codex self-reviewed these UI fixes: latest 43 focused tests, full 2108 passed/3
existing skips/141 files, lint, build/native sync (27 files/platform), and all three
goal browser cases passed. No ML, storage format, native behavior or dependency changed.
Full browser suite and physical phones were not run; nothing pushed. Continue
supported app-only fixes independently of Claude's ML work; the phone/E1/E2 pilot
still requires the user. Teaching: continued work and "go" authorized D-024.

## Current ML work: generic rep detection on real videos (D-068)

Claude (Fable 5.2) keeps exercise-agnostic offline tooling in `ml/`: a
catalog-driven relative state machine, crash- and hang-tolerant batch pose
extraction, a converter for RepCount cycle labels, per-exercise scoring and a
cycle-phase TCN with a train-on-train, score-on-dev experiment. The private
dataset lives outside the repository at `../gymbro-private-data/poserac/`
(provenance `public-unlicensed`; never commit or upload it). Nothing is in the
app. Version 2 of both methods (2026-11-16) carries a repetition across short
pose-detector misses; the network also reads joint positions (`body-pose-2d`)
and stops at 25 epochs. Dev, 89 recordings, six exercises, three seeds:
network count error 0.375, 52% of videos within one repetition, event F1 0.68;
rule 0.372, 49%, 0.50. Version 1 was 0.44/46%/0.63 and 0.42/48%/0.44. So the
network scores higher event F1 (see the timing note below) and counts about as well as the rule; neither
counts well, and sit-ups are worst. Published pose-based results on this
dataset are in the same range. Camera view explains only part of the error:
on train the rule's count error is 0.31 side-on against 0.42 front-on (squat,
push-up and sit-up gain most), bench press is poor in every view, and dev
shows no clear view effect. A diagnosis on train and dev (2026-11-17) found
no defect in event matching or count scoring and no systematic label offset
in well-observed recordings. Most failures are undercounts. Under fixed
cut-offs, a main joint observed in under 80% of frames or one that does not
follow the labelled cycles accounts for about 63% of failures; how that splits
between the two depends on the cut-offs. Bench press has the least-observed
elbow (median 77% of frames). Viewed frames suggest plates hiding the arm and,
in some recordings, a tracked bystander; neither was measured across all
recordings. The rule ends repetitions about 0.2 s before the labels, so much of
the network's event-F1 lead comes from that (dev 0.50 at 0.5 s and 0.72 at
1.0 s; network 0.68 and 0.76). Test is unread. Asking the pose model for up to three people (2026-11-19,
unmerged branch `feat/ml-multi-person-extract`) made results worse and could
not recover bench press, because the model mostly does not detect the lying
lifter at all. MediaPipe Python 0.10.35 uploads usage metadata (no images or
landmarks) with no supported switch; the user decides whether to block it
before more extraction. These are measurements on one dataset, not
accuracy or a gate result; details and the review disposition are in STATUS.
Next ML step is the user's: footage filmed with the app's own camera advice
(the E1/E2 pilot) is what would show whether a detector is worth an app
design; a one-time test-split check of version 2 is available on request.
The pilot is ready to run (2026-11-20): `ml/PILOT_GUIDE.md` is the recording
plan and rep rubric for all 31 exercises, and `gymbro_ml pilot` scores files
saved from the app per exercise, with 95% ranges and annotator agreement.
A browser rehearsal and shared CSV goldens confirm the app's files fit the
command. An Android emulator (`D:\Android\Sdk`, AVD `GymBro_Pixel`) runs the
debug app on this PC for developer checks; iOS needs a Mac or the macOS CI job.

## Current native lifecycle fix: iOS background handling

Native iOS processing now cancels on Capacitor `pause` (actual background),
not temporary inactivity such as Control Center. Android keeps
`appStateChange` false (activity stopped). Completed clips, URL ownership,
listener cleanup and browser behavior are preserved; no automatic resume.
Codex implemented `fix/ios-background-processing`; fresh read-only Codex review
found no significant issues. Checks: 25 focused cases, full 2093 passed/3 existing
skips/141 files, lint/build/native sync (27 files/platform), and 3 no-person browser
cases with real decoding/MediaPipe. Full browser suite and physical phones were
not run; fake native events do not prove device behavior. Nothing pushed.
Next: user-present iPhone Control Center versus actual background verification;
Android sharing/backup items remain separate. Teaching: D-024 explain-and-proceed.

## Previous native CI fix: compiled asset exclusions

The user authorized the bounded CI asset-check fix from the native audit.
Both compiled-package jobs now call `scripts/verify-native-package.py`, which
reads `NATIVE_EXCLUDED` from the existing mobile verifier. The root `sw.js` must
be absent; every other expected file must exist and match byte-for-byte. Shared
CI runs standard-library tests against synthetic APK ZIPs/iOS directories.

Checks: 7 Python tests/22 platform cases, 35 focused packaging cases, full
2087 passed/3 existing skips/141 files, lint/build/native sync (27 files/platform),
workflow YAML parse and helper checks against current synced assets. The Android
ZIP used locally is synthetic, not a compiled/installable APK. Self-reviewed.
No app, ML, dependency, share, backup, permission or lifecycle changes. No browser,
Gradle/Xcode, simulator, phone or hosted run performed. Nothing pushed.
Next: user-authorized push/hosted native run to obtain fresh compile/startup
results; Android sharing and other native-audit items remain separate tasks.
Teaching: explain-and-proceed D-024; work isolated from the other chats.

## Current app work: manual-data loss safeguards

The user authorized continued important app work separate from Claude's ML work.
Four app-only safety batches are complete:

- Finish cleanup is bound to the reviewed workout/revision and commits cleanup
  plus completion in one existing transaction. Old warnings cannot delete newly
  logged sets. Cleanup reconfirms typed input; invalid finish criteria remove
  nothing. Uncertain saves keep confirmed local data with reload required.
  Populated sets/metadata survive and lone superset survivors are ungrouped.
  Note/calculator sibling keys are distinct. Fresh read-only Codex review found
  no significant issues in this storage-behavior change.
- Body-log Cancel now confirms changed drafts and keeps input when dismissed.
  Set editors include Regular/Warm-up type in their saved-input baseline, so
  type-only changes use the navigation/switch/cancel guards. Save, revert and
  explicit discard clear the dirty flag. These UI-only fixes were self-reviewed.

- Unadded exercise names now use the existing leave/finish guards and survive
  failed saves plus reload recovery. Note drafts follow unrelated library saves
  only when the full saved notes collection has equal own keys/values, independent
  of key order. Actual note changes and stale-tab writes remain protected.
  Fresh read-only Codex review found no significant issues.

- Completed-workout corrections now validate/save name, sets and note together
  in one transaction. Invalid notes cannot leave other corrections half saved;
  omitted notes are preserved and explicit blanks remove them. Failed drafts,
  identity/metadata and stale-editor checks remain intact. Fresh read-only Codex
  review found no significant issues.

Codex implemented the isolated branches. Latest checks: 29 focused cases,
full 2087 passed/3 existing skips/141 files, lint/type checks/build, native sync
(27 files/platform), and 3 relevant browser cases. Full browser suite not rerun.
No schema/store-format, network, media or ML changes; no phone/human validation
claimed. Claude's files, branch, worktree and processes stay untouched.
The user permits continued important app-only fixes. Next: triage supported
app defects; keep ML/model work with Claude. Human/phone pilot and account/device
configuration still require the user's participation. Teaching: D-024 proceed.

## Previous app work: analysis review controls (D-067)

The user authorized all three app usability changes. Label reps now edits a
mark's time with Save/Cancel, finite clip bounds, existing chronological checks,
export blocking during drafts and unsaved-change protection. Model hiding and
v1 exports are unchanged. The native analysis picker searches names/ids/groups,
keeps selections outside results and respects D-066 locks. Chart taps/clicks and
a keyboard slider seek the same video; missing angles and gaps stay unavailable.

Codex implemented the isolated branch; fresh read-only Codex review found no
significant issues. Checks: 64 focused cases, full 2051 passed/3 existing skips
across 140 files, lint/type checks/build, native sync (27 files/platform), and
eight relevant browser cases across passing runs. Two initial browser selector
ambiguities were corrected and affected cases rerun. Full browser suite not
rerun. No ML files, Python tools/tests or Claude processes touched. Physical
phones, native compilation and human accuracy remain unverified. Next remains
the user-owned human/phone pilot; no additional feature is authorized.
Teaching: user approved all three; explain-and-proceed under D-024.

## Previous app work: catalog set linking (D-066)

Any actual logged set in active workouts/history can open analysis. Exact catalog
names/ids and existing bench aliases preselect the exercise; custom names require
an explicit matching catalog choice or Analyze without linking. Three IDs plus
an exact logged-name snapshot bind the clip. Confirmed deletion/rename permanently
detaches it, even after restoration; unconfirmed data does not. Choice stays fixed
while linked, values stay live, and an open clip survives pending requests.
Nothing is persisted or uploaded; workout schemas and analysis are unchanged.

Codex implemented this isolated app branch. Fresh read-only Codex review found
no significant issues. Checks: 102 focused tests; full 2032 passed/3 existing
skips across 140 files; lint/type checks/build; native sync (27 files/platform);
three focused synthetic browser flows (bench, saved Back squat, custom name).
The full browser suite was not rerun. No ML file, Python tool/test or Claude
process was touched. Native compilation, phones and human accuracy remain
unverified. Next: the user-owned human/phone pilot; no further feature authorized.
Teaching: user authorized implementation; explain-and-proceed under D-024.

## Previous app work: multi-exercise observations (D-065)

The user authorized the fixed 31-exercise catalog and an iOS/Android-only product
on 2026-11-16, superseding D-014/D-061. Analysis now starts with an empty grouped
picker, shows unvalidated filming advice, and charts the chosen exercise's main
2D joint angle on one visibility-selected body side. Missing data remains
unavailable; no reps, phases, scores or technique judgments were added. The pose
pipeline and legacy elbow parity remain unchanged. D-063 labels survive exercise
changes; CSV comments include the current exercise id. D-066 now extends D-039 links to catalog exercises as described above.

Codex implemented this branch; a fresh read-only Codex reviewer found one low
onboarding-heading omission, fixed in its own commit. No material algorithm or
lifecycle defect was found by inspection. All 140 unit-test files are covered
across the full run and affected reruns:
1993 passed/3 existing skips; all 53 browser cases are covered across runs.
Python: new files 57 passed, full 661 passed/11 optional/platform skips. Lint,
build and native sync pass (27 files/platform); see STATUS for the initial
timeouts, worker-start failures and temporary navigation limit. Real people,
phones and all accuracy/feasibility gates remain unverified.
Teaching: the supplied task authorized implementation; explain-and-proceed D-024.

## Completed current work

Offline PC `extract-pose` tooling (D-064) converts one local MP4 per invocation
to strict pose-trace v1 using the shipped model, MediaPipe Python 0.10.35 CPU
and PyAV 16.1.0. It records decoded media timestamps, null missing poses and
provenance; enforces input/output guards and never uploads media. See
[`ml/README.md`](../ml/README.md#offline-pc-video-extraction-d-064).
Codex implemented it; fresh read-only review found source-video overwrite,
fixed with same-path/hardlink regression tests and re-reviewed. Checks: Python
619 passed/10 skipped (optional PyTorch absent and symlink unavailable),
26 extraction cases passed, npm 1923 passed/3 skipped/136 files, lint/build
passed on Node 22.23.2. Actual model evidence uses synthetic black pixels only;
no PC/phone parity, human accuracy or gate acceptance. G1–G8 remain NOT RUN.
Teaching: task authorized, explain-and-proceed under D-024. Next remains the
user-owned E1/E2 pilot; PC extraction is an alternative developer input path.

In-app rep labeling (D-063) is integrated. On Analysis, a processed video has
**Label reps**: it hides the pose overlay, coverage badges and elbow chart,
takes marks at the video's own clock (buttons or S/B/N/E/H), checks them live,
and saves labels (JSON/CSV) and the pose trace only on a tap through the local
download/share path. Reveals and the annotator's own answers set
`modelAssisted`/`blind`; unsaved marks use the leave guard. The files load
unchanged in `ml/` (shared goldens in `ml/fixtures/app/`). Nothing is uploaded,
persisted or scored. Fresh review findings (lost marks on leaving, lagging mark
time, end-of-clip rounding, CSV missing the answers) were fixed and verified.
Real footage and phones remain untested.

ML foundation (D-062) is integrated as offline tooling in [`ml/`](../ml/README.md);
the app never imports it. One command, `python -m gymbro_ml pipeline --synthetic
--out runs/demo` from `ml/`, generates a synthetic dataset, refuses human data or
outputs in Git-tracked folders, builds a participant-separated split, validates
contracts, extracts versioned features (elbow angle parity-tested against the app),
runs peak-count v2 and a validity-aware state machine (and with `--tcn` a compact
TCN), and writes deterministic dev-only reports with event F1, count/timing error,
coverage and matches credited through unobserved input. Also: annotator CSV
import, agreement reports without verdicts, dev-only tuning, sampling-rate and
seeded TCN-versus-baseline experiments. Everything is synthetic-tested; no gate
passed. Fresh review findings (privacy guard gaps, bridging rewarded in compare/
tuning/phase scores, F1 empty rule, sampling scope, consent record) were fixed
and re-reviewed.

Task A is integrated. Home opens Body Log, active exercises expose exercise
notes, sync includes body/note choosers with hasSyncConflicts gating, restore
previews show body/note counts, and Routines exposes routine file import/export.
Routine files export v2 numeric superset groups and retain strict v1 reads.
Fresh review found group-boundary loss and stale previews, both corrected.
Native routine export reuses the validated cache/share adapter.

Task B is integrated through Backup and restore → Import workout CSV. Original
parsers support evidenced Strong English legacy, Hevy pounds and FitNotes Android
25.1 variants. See [format limits and provenance](WORKOUT_IMPORT_FORMATS.md).
Imports are local, additive, bounded to 4 MiB/10000 rows, validated and previewed
before revision-bound save. Identical repeats skip; changed sessions conflict.
Unsupported exercise types/variants reject the file. Explicit unit/UTC-offset
choices and warnings cover unavailable metadata and date-only session times.
Fresh independent review found no remaining blocking import defects.

The reverted goals/account accessibility changes are restored. Conflict IDs use
safe type/index IDs, including body/note choices. Sync/guest-copy focus waits for
enabled controls after React commits and guards stale/unmounted operations.
Fresh review found no material regression. Low-priority backlog is native-style
wrapping/modifier handling for account conflict radio arrow keys.

Final checks pass 1842 tests with 3 existing skips/130 files, lint, complete build
and native sync (27 files/platform). Browser evidence covers all 51 cases across
the full run (50 passed) and one affected import-test rerun after its broad
status selector was scoped (1 passed). Task A separately passed all 50 cases.
Actual phones, native sharing, live accounts/sync and real-bench accuracy remain
unverified. No human footage was used or uploaded.

## Vision scope direction (user, 2026-11-16)

D-065 selects the 31-entry `ml/gymbro_ml/exercises.py` catalog, all unvalidated,
for the app's observation interface. D-061's six-exercise direction and its old
design/plan are historical. No rep/phase model, trained-model app integration,
accuracy acceptance, data transmission or store release is implied. The product
ships only as iOS/Android apps; PC/browser checks remain developer evidence.

## Next work and boundaries

The [engineering safeguard](engineering/FEASIBILITY_AND_RISKS.md) records 19 open
risks, eight unresolved gates and ten proposed feasibility experiments. Read it
before major AI work. Next: the user decides the E1/E2 pilot (who records,
consent wording, two blind annotators, a matching tolerance and agreement
criterion). The app and tooling are ready for it: annotators label in the app
(D-063) and save labels plus the pose trace, private data lives in ignored
`ml/private/`, and `agreement` reports timing differences; steps are in
`ml/README.md`. Run E4 phone timing in parallel when the user is present.
Real-data training, criteria acceptance, learned-model app integration, media
transmission, spending and deployment are not approved. Teaching: explain and proceed under
D-024 within the separately approved step.

Current root/local READMEs, architecture, workflow, decision clarification and
planning indexes now reflect these findings. Old drafts are explicitly historical.
The app has no TCN, rep detector, analysis server or new media flow; the offline
`ml/` baselines and TCN scaffold are not validated on human data.

The mandatory screens/import/account-fix work is complete. Task C muscle diagram
is optional and deferred. Verify MuscleMap and dataset licences before any asset
integration, then add the required NOTICE credit. No openGym code was copied or
adapted and no Gym visual media was used. Preserve Task4 and worker branches.

Local master is ahead of origin/master (feasibility docs and D-062 are not
pushed; the user decides when). Branch new work from local master until pushed.
One browser suite owns4179.
Supabase still needs user dashboard setup, all five migrations in order and email
configuration in [the guide](../supabase/README.md). No paid service, signing or
network/settings changes were made. Phone/media work requires user presence.

## Phone and media boundaries

- iPhone 12 Pro Max, reported iOS 26.5.2, no Android phone, paid Apple Developer
  membership or owned Mac. Physical Safari/native behavior remains unverified.
- Use the reviewed phone plan only while the user is present. Agree a trusted
  private connection, re-detect the PC address and bind 5195/5196 to that address.
  Firewall/VPN/router/account/repository settings changes require coordination.
- Private bench videos stay outside Git. Never upload/commit footage, frames or
  pose traces. Current analysis is unvalidated catalog pose/main-joint observations.
  D-035's arbitrary-view assessment still requires design and validation. Record actual
  phone responsiveness/timings separately from build and simulator evidence.

## Environment and Git

Select installed Node 22.23.2 per process and confirm `node -v`. Preserve global
Node 20. Focus checks during implementation, then full test/lint/build once per
feature and affected reruns after fixes. GitHub default is master. Keep branches,
avoid force-push/history rewrites and attribution trailers. Preserve unrelated
servers/containers. Real credentials and human media stay outside tests.
