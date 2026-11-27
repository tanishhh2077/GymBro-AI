# GymBro AI offline ML foundation

This folder holds offline tooling for the feasibility experiments in
[the engineering safeguard](../docs/engineering/FEASIBILITY_AND_RISKS.md)
(E2 annotation agreement, E5 evaluator and baselines, E6 feature parity and
E7 learned-model mechanics). It is not part of the shipped app, and nothing
here changes app behavior, workout data or media handling.

**Evidence status.** Everything committed here runs on synthetic data. Passing
these tests checks that the tooling computes what it claims on hand-checkable
inputs. It does not pass any feasibility gate (G1–G8), and it says nothing
about accuracy on real people, real phones or real bench footage. Every
threshold in `configs/` is an unvalidated engineering placeholder.

## Set up

Use Python 3.12 in a local virtual environment (an isolated folder of Python
packages, so the global Python is untouched):

```powershell
py -3.12 -m venv ml/.venv
ml/.venv/Scripts/python -m pip install -r ml/requirements.txt
# Optional, only for the TCN experiment (CPU-only build, no CUDA):
ml/.venv/Scripts/python -m pip install -r ml/requirements-torch.txt --extra-index-url https://download.pytorch.org/whl/cpu
```

Run commands from the `ml/` folder so Python finds the `gymbro_ml` package.
The data, evaluation and feature code uses only the Python standard library;
PyTorch is needed only for `gymbro_ml/model` and `--tcn`.

## Commands

```powershell
cd ml
.venv/Scripts/python -m pytest                                   # all tooling tests
.venv/Scripts/python -m gymbro_ml pipeline --synthetic --out runs/demo         # end to end
.venv/Scripts/python -m gymbro_ml pipeline --synthetic --tcn --out runs/demo   # plus the TCN
.venv/Scripts/python -m gymbro_ml synth --out runs/dataset       # only write the synthetic dataset
.venv/Scripts/python -m gymbro_ml validate --manifest runs/dataset/manifest.json [--split runs/demo/split.json]
.venv/Scripts/python -m gymbro_ml agreement A.json B.json --tolerance 0.25
.venv/Scripts/python -m gymbro_ml pilot --in <app files> --out <results> [--reference-annotator A] [--checkpoint C]
.venv/Scripts/python -m gymbro_ml pilot-progress --in <app files> [--out <folder>]   # counts only, no scoring
.venv/Scripts/python -m gymbro_ml rep-measures --in <app files> --out <results> [--boundaries labels|rule]   # offline per-rep phases, tempo, 2D angle range
.venv/Scripts/python -m gymbro_ml annotation-from-csv marks.csv --out a.json --recording-id R --annotator-id A `
    --rubric-version draft-x --provenance-kind consented-private --source S --blind --no-model-assisted
.venv/Scripts/python -m gymbro_ml sampling --manifest M --split runs/demo/split.json --out runs/sampling
.venv/Scripts/python -m gymbro_ml compare --manifest M --split runs/demo/split.json --out runs/compare
.venv/Scripts/python -m gymbro_ml.model.experiment --config configs/tcn/tiny-v1.json --out runs/tcn
```

`pipeline` does, in order:

1. Loads the manifest and refuses a non-synthetic dataset stored anywhere Git
   could commit it: inside any checkout of this repository (the main folder or
   any worktree) but outside that checkout's `ml/private/`. Outputs from human
   data must go outside every checkout or under `ml/private/` or `ml/runs/`.
2. Builds a split that keeps every participant's recordings in one partition
   (train, dev or test), then validates it. Unknown participants are refused
   unless `--allow-unknown-participants`, and then the split is labeled
   `recording-only` so no report can claim participant separation.
3. Validates every pose trace and annotation, requires each file's own
   provenance kind to match its manifest entry, then extracts features.
4. Runs the raw peak counter and the validity-aware state machine, and with
   `--tcn` trains the TCN on train only and decodes its phases into
   repetitions.
5. Scores every method on **dev** with one evaluator. The locked **test**
   partition is scored only with `--evaluate-test`; do not use that while
   tuning anything.
6. Compares each second annotator with the reference annotator.
7. Tells every report where the shared elbow-angle input was unobserved
   (masked, or a gap over 0.25 s), so a match credited through hidden motion
   is counted as `matchedThroughUnobservedTime` beside TP/FP/FN.
8. Writes `split.json`, `features/`, `predictions/`, `evaluation/`,
   `agreement.json` and `summary.json`. The same inputs give byte-identical
   files. A rerun into a folder that already holds these outputs is refused,
   so reports from an earlier split cannot sit beside new ones.

`annotation-from-csv` turns an annotator's `time_s,event[,note]` marks into a
validated annotation; `annotation_template_csv()` explains the events. All
metadata comes from the command line, never from file names. `sampling`
re-runs the state machine on traces reduced to 15 or 10 observations per
second by selecting existing frames (risk R07). `compare` trains the TCN for
several seeds and a no-mask-channels ablation on train and compares it with
both baselines on dev, per seed and per participant; its adoption decision is
always `pending` because no useful-improvement criterion has been accepted.

## Module map

| Module | Owns |
| --- | --- |
| `contracts.py` | Shared records, format names, bounded JSON loading, deterministic writing, `phase_targets` |
| `data/` | Annotation/manifest/split parsing and validation, synthetic generator, dataset summary, privacy location guard |
| `features/` | Pose-trace validation, the app-identical elbow measurement, `bench-side-2d`, `body-angles-2d` and `body-pose-2d` features, serialization, observation subsampling, coverage summary |
| `evaluation/` | One-to-one event matching, count/F1/timing/coverage metrics, baselines, reports, annotator agreement, frame phase metrics, dev-only tuning |
| `model/` | PyTorch input encoding, compact TCN, masked loss, seeded training/checkpoints with a named optional input transform, phase-to-repetition decoder |
| `experiments/` | Sampling-rate sensitivity and TCN-versus-baseline comparison |
| `datasets/` | Batch pose extraction and the RepCount label converter (D-068) |
| `pipeline.py`, `__main__.py` | The end-to-end command |

`src/core/elbowAngles.parity.test.ts` runs the app's `measureElbows` on
`fixtures/golden/elbow-parity-v1.json`; the Python tests read the same file.
That is the training-serving parity check for the elbow angle.

## Data contracts (format version 1)

All files are UTF-8 JSON objects with `"format"` and `"version": 1`. Readers
reject unknown formats or versions and, for input files, unknown keys (a typo
such as `repetitons` is an error, not an ignored field). Python records are in
[`gymbro_ml/contracts.py`](gymbro_ml/contracts.py).

Shared conventions:

- **Time** is seconds on the video's media timeline. App exports use the time
  requested in the browser (`currentTime`); offline video extraction uses decoded
  presentation timestamps relative to the stream start, identified in `source`.
  These are different observation clocks, not proven frame alignment. Intervals are
  half-open `[start, end)`, so two intervals that only touch do not overlap.
- **Image coordinates** follow MediaPipe: `x` and `y` are fractions of the image
  width and height (0–1), `y` grows downward. Angles and distances are computed
  after multiplying by the pixel width and height so a non-square image does
  not distort them. `z` is MediaPipe's estimated relative depth; it is not a
  measurement and current features do not use it.
- **Body side** follows MediaPipe: `left` is the lifter's own left arm
  (landmarks 11/13/15), not the left of the image.
- **Missing data stays missing.** No pose, missing joints, low visibility and
  unannotated time are explicit (`null`, masks, unknown intervals). Nothing is
  zero-filled or interpolated before a consumer decides how to handle it.
- **Provenance** is `{"kind", "source", "consentRef"?, "notes"?}` with kind
  `synthetic`, `consented-private`, `public-licensed` or `public-unlicensed`
  (public footage with no stated licence: private research evaluation only). `consented-private`
  requires a non-empty `consentRef`, so consent is never claimed without a
  record. Identifiers are
  pseudonymous strings. `participantId: null` means the identity is unknown;
  tooling never invents one.

### `gymbro.pose-trace` — pose observations for one recording

Mirrors the app's `PoseResult` (`src/types/index.ts`) without world landmarks.

```json
{"format": "gymbro.pose-trace", "version": 1, "recordingId": "syn-p01-s1-r1",
 "landmarkLayout": "mediapipe-pose-33", "width": 1280, "height": 720,
 "duration": 12.0, "targetFps": 30,
 "provenance": {"kind": "synthetic", "source": "gymbro_ml.data.synthetic v1"},
 "frames": [{"index": 0, "time": 0.0, "landmarks": [[0.5, 0.4, 0.0, 0.98], "... 33 entries"]},
            {"index": 1, "time": 0.0333, "landmarks": null}]}
```

Frame `index` and `time` strictly increase; `time` lies in `[0, duration]`.
Each landmark is `[x, y, z, visibility]`; visibility may be `null` (unknown).
Other landmark layouts (for example 17-keypoint COCO) are rejected.

### `gymbro.annotation` — one annotator's labels for one recording

```json
{"format": "gymbro.annotation", "version": 1, "recordingId": "syn-p01-s1-r1",
 "annotatorId": "annotator-a", "rubricVersion": "draft-bench-reps-0",
 "provenance": {"kind": "synthetic", "source": "generator ground truth"},
 "blind": true, "modelAssisted": false,
 "coverage": {"start": 0.0, "end": 12.0},
 "repetitions": [{"start": 1.0, "bottom": 1.9, "end": 2.8}],
 "unknown": [{"start": 6.0, "end": 7.0, "reason": "bar occludes elbow"}]}
```

A repetition runs from the top (`start`) through the turnaround (`bottom`)
back to the top (`end`), with `start < bottom < end`, inside `coverage`,
sorted, and not overlapping each other or an unknown interval. Every
repetition must contain `bottom`: a number, or `null` when the annotator
judged it unobservable. A missing key is an error so a forgotten label cannot
pass as "unobservable". `unknown` may be omitted. `draft-*` rubric versions
are working drafts, not an accepted product labeling standard.

Per-frame phase targets come from repetitions: `eccentric` from start to
bottom, `concentric` from bottom to end, `other` elsewhere inside coverage.
Frames outside coverage, inside unknown intervals or inside a repetition with
an unobservable bottom get the ignore index `-1`.

### `gymbro.dataset-manifest` — which recordings exist and who they belong to

```json
{"format": "gymbro.dataset-manifest", "version": 1, "datasetId": "synthetic-bench-v1",
 "synthetic": true,
 "recordings": [{"recordingId": "syn-p01-s1-r1", "participantId": "syn-p01",
   "sessionId": "syn-p01-s1", "exercise": "bench-press", "view": "side",
   "poseTrace": "traces/syn-p01-s1-r1.json",
   "annotations": ["annotations/annotator-a/syn-p01-s1-r1.json"],
   "provenance": {"kind": "synthetic", "source": "gymbro_ml.data.synthetic v1"}}]}
```

Paths are relative POSIX paths that stay inside the manifest's folder.
Recording IDs and trace files are unique, a session belongs to one
participant, and `synthetic: true` requires every recording to be synthetic
(mixing is refused).

### `gymbro.split` — participant-separated partitions

`{format, version, datasetId, groupBy: "participant", seed, fractions,
participantSeparation: "participant" | "recording-only", partitions: {train,
dev, test}}`. Validation rejects any participant, session or recording found
in more than one partition and any recording missing from all of them.

### `gymbro.features` — model/baseline input for one recording

Keys: `recordingId`, `featureSet` (`bench-side-2d`), `featureVersion` (1),
`side`, `sideSelection` (`auto:max-median-visibility` or `explicit`),
`channels`, `units`, `times`, `dt`, `values`, `mask`, `normalization`.

Channels, in fixed order:

| Channel | Unit | Meaning |
| --- | --- | --- |
| `elbow_angle_deg` | degrees | The app's projected image-pixel elbow angle; not anatomical range of motion |
| `wrist_height` | arm lengths | (shoulder y − wrist y) / arm length; positive = wrist above shoulder in the image |
| `elbow_height` | arm lengths | (shoulder y − elbow y) / arm length |

`values[t][c]` is `null` exactly where `mask[t][c]` is false. `dt[0]` is
`null` and every later `dt` is the positive actual gap to the previous
observation, which can differ from `1/targetFps`. Arm length is one
per-recording median over fully observed frames, so features need the whole
clip (not streaming-compatible); it removes overall scale, not perspective.

### `gymbro.rep-predictions` and `gymbro.evaluation-report`

Predictions hold `method`, `methodVersion`, the full `params` (the whole
config, so a report can be rerun), `repetitions`, half-open `unavailable`
intervals that may touch a repetition's start or end, and `status` (`ok` or
`unavailable` with a reason). Overlapping predicted repetitions are accepted
so the evaluator can score duplicates.

The evaluation report matches each reference repetition to at most one
prediction (most matches, then smallest total time error) within the stated
tolerance, on the `end` (default) or `bottom` event. Precision or recall
with a zero denominator is `null` with a reason, never silently 0 or 1. F1 is
2TP/(2TP+FP+FN): it is 0 when a method predicts nothing although repetitions
exist, and `null` only when there are neither references nor predictions.
Predictions in reference unknown time are excused and counted separately; a
reference repetition in time the method declared unavailable still counts as
missed, because abstaining is not success. When the caller supplies where the
method's input was unobserved, each recording also reports
`referenceInUnobserved` and `matchedThroughUnobservedTime` (`null` when not
supplied, never 0). `configuration.parameterStatus` lists every validation
status found in the method's parameters, and the evidence note flags
unvalidated parameters and any split without participant separation. Frame
phase metrics leave out frames with unobserved input for every method alike
(`excludedUnobservedFrames`). Given the same intervals, `tune_baseline` counts
each match through unobserved time as a miss, so tuning cannot reward
bridging hidden motion; pass `manifest` so it also validates the split.

### Configs

Baseline configs (`configs/baselines/*.json`) are `{method, methodVersion,
status, note, params}`. The pipeline uses `peak-count-v2` (boundaries timed
at arrival in a top band, `top_band_fraction`) and `state-machine-v1`;
`peak-count-v1` stays to reproduce older reports. Changing a config's
behavior means a new file and version, never an edit in place. TCN files use `gymbro.tcn-config`,
`gymbro.tcn-decoder-config`, `gymbro.tcn-run`, `gymbro.tcn-checkpoint` and
`gymbro.tcn-experiment-summary`. Status values: `unvalidated-defaults`
(placeholder), `tuned-on-dev-unvalidated` (output of
`evaluation.tuning.tune_baseline`, which refuses test recordings), and
`synthetic-mechanics-only`. TCN run metadata and checkpoints record
`inputTransform` (for example `no-mask-channels-v1`, or `null`), and
`load_checkpoint` refuses a checkpoint whose transform name does not match.
Experiment reports use `gymbro.sampling-sensitivity`,
`gymbro.model-comparison` (config `gymbro.model-comparison-config`) and
`gymbro.baseline-tuning`. Golden files under `fixtures/golden/` use
test-only formats `gymbro.golden.elbow-parity` and `gymbro.golden.features`.

## Running the labeling pilot with the app (D-063)

[PILOT_GUIDE.md](PILOT_GUIDE.md) is the recording plan and the per-exercise
labeling rubric (`draft-exercise-reps-0`) for all 31 catalog exercises.

1. On the app's Analysis screen, process a video, pick its exercise, choose
   **Label reps**, and mark each rep with the buttons or S/B/N/E/H keys. The
   pose overlay and elbow chart stay hidden while labeling; showing them saves
   the labels as model-assisted.
2. Enter a recording ID, an annotator nickname (no real names), the rubric
   version and the consent reference, then save the labels (JSON or CSV) and,
   once per recording, the pose data. Files download or go to the share sheet;
   nothing is uploaded.
3. Copy each phone's files into its own subfolder of one folder outside the
   repository (or under the ignored `ml/private/`) and run `pilot`. It finds
   the files by content, pairs them by recording ID, takes the exercise from
   the marks CSV header (or `--exercises`), leaves out and lists videos whose
   files do not fit together, and never grades with model-assisted labels. It
   scores the rule detector (and a network given by `--checkpoint`) per
   exercise with 95% Wilson ranges, compares other annotators' independent
   labels with the reference, and writes `pilot-summary.md` and
   `pilot-report.json`.

`fixtures/app/` holds byte-for-byte goldens of both app exporters; tests in
TypeScript and Python read the same files, so the formats cannot drift apart.

## Offline PC video extraction (D-064)

Developer tooling only; the product ships as iOS and Android apps. Install the
optional packages into this checkout's own Python 3.12 environment, then run
from `ml/`:

```powershell
.venv/Scripts/python -m pip install -r requirements-extract.txt
.venv/Scripts/python -m gymbro_ml extract-pose ../tests/fixtures/no-person.mp4 `
    --out runs/synthetic-trace.json --recording-id syn-example `
    --provenance-kind synthetic --source first-party-black-pattern
```

For authorized private recordings, use `--provenance-kind consented-private`
and `--consent-ref REF`; `public-licensed` is also supported. Describe the
actual source with `--source`. Human traces must go outside every checkout or
under this checkout's ignored `ml/private/` or `ml/runs/`; the existing privacy
guard runs before extraction. An output that aliases the input video is refused.
This tooling uploads no input, trace or frame; see Privacy for the library's own
usage reporting. Do not relabel human video as synthetic.

Pins: `mediapipe==0.10.35` exactly matches the app's Tasks Vision version;
`av==16.1.0` supplies the tested Python 3.12 Windows decoder/encoder wheel with
bundled FFmpeg, avoiding a separate FFmpeg executable install. Dependencies stay
optional and confined to `gymbro_ml/extract/`; core tooling remains standard
library only. The CPU landmarker loads the existing
`public/models/pose_landmarker_full.task`; no model or CUDA download occurs.

Sampling requests are `k / target_fps` (default 30). PyAV decodes sequentially;
each target selects the latest frame at or before it (or the first frame when
the target precedes it). A source frame selected repeatedly is emitted once.
Exported `time` is `(frame.pts * frame.time_base) - stream start time`, never
the requested grid time. Missing or non-increasing timestamps are rejected.
The integer millisecond inference clock is kept separate from exported time.
The trace passes the existing strict v1 parser and feeds `extract_features`
unchanged. No pose stays `landmarks: null`; no interpolation, zero-filling or
world landmarks are exported. `source` records package versions, model and clock.

Input bounds match the app: one nonempty MP4, at most 100 MiB, 60 seconds,
1920-pixel long edge and 2,073,600 pixels. API callers may tighten duration,
dimensions and sampling rate, but cannot exceed 30 requested samples/second.
Unknown duration/start time, changing dimensions, rotation metadata and
unreadable codecs are refused with `ContractError`; normalize orientation
locally before retrying a rotated clip. Decoder and model close on every exit.
The CLI processes one video per call, so repeat it for multiple authorized files.

Synthetic tests include the checksum-verified no-person fixture through the
actual model, generated black clips with irregular timing/over-limit metadata,
failure cleanup, strict round trips, privacy and source-preservation checks.
Tests skip via `pytest.importorskip` without optional extraction packages.
This does **not** establish PC/phone landmark parity: runtime, CPU/GPU delegate
and decoder differ, and app timestamps are requested browser times. No human
accuracy, phone performance or feasibility gate is verified. G1–G8 stay **NOT RUN**.

## Generic rep detection and the private RepCount measurement (D-068)

Everything here is exercise-agnostic: `body-angles-2d` v1 features (elbow,
shoulder, hip, knee and ankle angles of one body side) plus the exercise
catalog's main joint and turnaround direction. `body-pose-2d` v1
(`features/body_pose.py`) keeps those angles under the same names and adds one
side's shoulder, elbow, wrist, knee and ankle measured from the hip, plus the
hip's travel from its median position, in clip-median torso lengths. It uses
the whole clip, so it is not streaming compatible.

- `evaluation/relative.py`: rescales the main angle to its own 5th-95th
  percentile range in the clip and runs the validity-aware state machine on it.
  Too little motion or too few observed samples returns `unavailable`.
  Version 2 (`relative-state-machine-v2.json`) sets `bridge_masked_s`: a short
  run of masked samples becomes a time gap instead of abandoning the
  repetition in progress, and is still reported as unavailable.
- `datasets/extract_batch.py VIDEO_DIR OUT_DIR --provenance-kind KIND --source
  TEXT [--workers N] [--timeout SECONDS]`: one pose trace per `.mp4` plus
  `index.json` (native frame rate, or why a video was refused or failed). Each
  video runs in its own child process, so a native crash or hang fails only
  that video. Reruns skip finished traces.
- `datasets/repcount.py` `build_dataset`: converts RepCount-style cycle
  start/end frame labels into annotations, a manifest and a `recording-only`
  split. Slight overlaps are trimmed; unusable labels become unknown intervals.
  The conversion report lists recordings whose kept cycles differ from the
  dataset's own count column (`countColumnMismatches`).
- `experiments/exercise_eval.py`: per-exercise count metrics (normalized count
  error, off-by-one accuracy) and event matching on repetition end times.
- `model/cycle_decode.py`, `model/cycle_train.py`, `configs/tcn/cycle-v1.json`:
  a TCN predicting, per frame, whether it is inside a repetition and the sine
  and cosine of progress through it; the decoder counts one repetition per
  full turn. This suits labels with no turnaround. Decoder version 2 settings
  are optional and off by default: `max_unobserved_seconds` and
  `max_hole_seconds` carry a cycle across short pose misses and short dips of
  the network's confidence, `min_phase_length` treats an undecided phase as
  such a dip, and `turn_origin: "stretch-start"` counts turns from where a
  stretch begins. `configs/tcn/cycle-v2.json` reads `body-pose-2d`, trains 25
  epochs and sets the two bridging tolerances. The optional training setting
  `phaseLoss: "rotation-invariant"` ignores where labellers placed the start
  of a cycle; it needs `turn_origin: "stretch-start"`, and on the private
  dataset it lowered count error slightly at the cost of boundary timing.
- `experiments/cycle_experiment.py`: trains per seed on train, scores the TCN
  and the rule on dev with the same scorer, never reads test, leaves adoption
  pending. Pass `baseline_config_path` for the rule's version 2 when the
  network config uses decoder tolerances, so both methods bridge short misses.

Footage with no stated licence uses `--provenance-kind public-unlicensed`. Keep
it and everything derived from it outside every checkout; a model trained on it
is an experiment artefact only. Results so far are in `docs/STATUS.md` and are
measurements on one dataset, not accuracy evidence.

## Privacy

Real recordings, pose traces, manifests and annotations stay outside Git under
`ml/private/` (ignored) or another approved private location; the pipeline
refuses human data or its outputs anywhere else in any checkout of the
repository, and refuses files whose provenance contradicts the manifest. Committed fixtures are
synthetic and say so in their provenance. Generated outputs go to `ml/runs/`
(ignored). Pose sequences are personal data even without video.

MediaPipe Python 0.10.35 itself attempts to upload usage metadata to Google
(`https://play.googleapis.com/log`): task name, running mode, latency, counts,
platform and versions, once per landmarker session. Its message format has no
field for images, landmarks or file contents, and Google says input data is
never sent, but the PC's IP address reaches Google on any upload that gets
through. There is no supported switch to turn it off (MediaPipe issue #6291).
Blocking the host, pinning an older version or building from source are the
options, and choosing one is the user's decision. The app's bundled
`public/wasm` runtime 0.10.35 contains no such code.
