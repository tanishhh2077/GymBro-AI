# GymBro AI offline ML foundation

This folder holds offline tooling for the feasibility experiments in
[the engineering safeguard](../docs/engineering/FEASIBILITY_AND_RISKS.md)
(E2 annotation agreement, E5 evaluator and baselines, E6 feature parity and
E7 learned-model mechanics). It is not part of the shipped app, and nothing
here changes app behavior, workout data or media handling.

**Evidence status.** Everything committed here runs on synthetic data. Passing
these tests checks that the tooling computes what it claims on hand-checkable
inputs. It does not pass any feasibility gate (G1–G8), and it says nothing
about accuracy on real people, real phones or real bench footage.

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

## Data contracts (format version 1)

All files are UTF-8 JSON objects with `"format"` and `"version": 1`. Readers
reject unknown formats or versions. Python records are in
[`gymbro_ml/contracts.py`](gymbro_ml/contracts.py).

Shared conventions:

- **Time** is seconds on the video's media timeline, the time the app asked the
  browser to show (`currentTime`), not a decoded-frame timestamp. Intervals are
  half-open `[start, end)`.
- **Image coordinates** follow MediaPipe: `x` and `y` are fractions of the image
  width and height (0–1), `y` grows downward. Angles and distances are computed
  after multiplying by the pixel width and height so a non-square image does
  not distort them. `z` is MediaPipe's estimated relative depth; it is not a
  measurement and current features do not use it.
- **Missing data stays missing.** No pose, missing joints, low visibility and
  unannotated time are explicit (`null`, masks, unknown intervals). Nothing is
  zero-filled or interpolated before a consumer decides how to handle it.
- **Provenance** is one of `synthetic`, `consented-private` or
  `public-licensed`, with a free-text `source`. Identifiers are pseudonymous
  strings. `participantId: null` means the identity is unknown; tooling never
  invents one.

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

A repetition runs from the top (`start`) through the turnaround (`bottom`,
`null` when not observable) back to the top (`end`), with
`start < bottom < end`, inside `coverage`, not overlapping each other or an
unknown interval. `draft-*` rubric versions are working drafts, not an
accepted product labeling standard.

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

### `gymbro.split` — participant-separated partitions

Lists recording IDs per partition (`train`, `dev`, `test`), the grouping key
and the seed. Validation rejects any participant, session or recording found
in more than one partition.

### `gymbro.features` — model/baseline input for one recording

Feature set `bench-side-2d` version 1. One body side is used per recording;
the selected side and how it was chosen are recorded. Channels, units and
normalization are listed in the file; `values` holds `null` where `mask` is
false, and `dt` is the actual time since the previous observation.

### `gymbro.rep-predictions` and `gymbro.evaluation-report`

Predictions list repetitions plus unavailable intervals and a status. The
evaluation report holds per-recording count error, one-to-one event matches
under a stated tolerance, precision/recall/F1 with explicit empty-input
rules, boundary timing errors and coverage. Reports are deterministic: the
same inputs produce byte-identical files.

## Privacy

Real recordings, pose traces, manifests and annotations stay outside Git under
`ml/private/` (ignored) or another approved private location. Committed
fixtures are synthetic and say so in their provenance. Generated outputs go to
`ml/runs/` (ignored).
