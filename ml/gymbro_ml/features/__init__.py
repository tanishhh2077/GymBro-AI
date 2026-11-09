"""Pose-trace parsing and versioned feature extraction (standard library only).

The elbow geometry here mirrors the app's `src/core/elbowAngles.ts`; a shared
golden file (`ml/fixtures/golden/elbow-parity-v1.json`) is checked by both the
Python tests and `src/core/elbowAngles.parity.test.ts`.

Typical use (run from `ml/`):

    from gymbro_ml.features.pose_trace import load_pose_trace
    from gymbro_ml.features.extract import extract_features
    from gymbro_ml.features.serialize import features_to_json, load_features

    seq = extract_features(load_pose_trace(path), side="auto", min_visibility=0.5)
    write_json(out_path, features_to_json(seq))

Feature set `bench-side-2d` version 1 has three channels in this fixed order:
`elbow_angle_deg` (degrees), `wrist_height` and `elbow_height` (arm-lengths).
Look channels up by name (`seq.channels.index("wrist_height")`) in baselines;
a learned model may rely on the order because it cannot change within a
version. `values[t][c]` is None exactly when `mask[t][c]` is False, and
`dt[t]` is the recorded gap to the previous observation (None for the first),
which can differ from 1/targetFps. The `normalization` object records the arm
length, its status, the visibility cutoff and the side-selection scores.

These are 2D image measurements of one body side. Arm-length normalization
removes scale, not perspective; depth z and world landmarks are not used; and
none of this is validated against real bench footage.
"""
