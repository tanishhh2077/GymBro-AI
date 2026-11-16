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
| `features/` | Pose-trace validation, the app-identical elbow measurement, `bench-side-2d` features, serialization, observation subsampling, coverage summary |
| `evaluation/` | One-to-one event matching, count/F1/timing/coverage metrics, baselines, reports, annotator agreement, frame phase metrics, dev-only tuning |
| `model/` | PyTorch input encoding, compact TCN, masked loss, seeded training/checkpoints with a named optional input transform, phase-to-repetition decoder |
| `experiments/` | Sampling-rate sensitivity and TCN-versus-baseline comparison |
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

- **Time** is seconds on the video's media timeline, the time the app asked the
  browser to show (`currentTime`), not a decoded-frame timestamp. Intervals are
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
  `synthetic`, `consented-private` or `public-licensed`. `consented-private`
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

1. On the app's Analysis screen, process a side-view bench video, choose
   **Label reps**, and mark each rep with the buttons or S/B/N/E/H keys. The
   pose overlay and elbow chart stay hidden while labeling; showing them saves
   the labels as model-assisted.
2. Enter a recording ID, an annotator nickname (no real names), the rubric
   version and the consent reference, then save the labels (JSON or CSV) and,
   once per recording, the pose data. Files download or go to the share sheet;
   nothing is uploaded.
3. Move the files into `ml/private/<dataset>/` (`traces/<id>.json`,
   `annotations/<annotator>/<id>.json`), write a manifest there, and run
   `validate` and `agreement` (or `pipeline --manifest`). Two annotators label
   the same recordings independently before comparing.

`fixtures/app/` holds byte-for-byte goldens of both app exporters; tests in
TypeScript and Python read the same files, so the formats cannot drift apart.

## Privacy

Real recordings, pose traces, manifests and annotations stay outside Git under
`ml/private/` (ignored) or another approved private location; the pipeline
refuses human data or its outputs anywhere else in any checkout of the
repository, and refuses files whose provenance contradicts the manifest. Committed fixtures are
synthetic and say so in their provenance. Generated outputs go to `ml/runs/`
(ignored). Pose sequences are personal data even without video.
