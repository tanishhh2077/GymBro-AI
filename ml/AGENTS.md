# Offline ML tooling guidance

Read [root rules](../AGENTS.md) and [the safeguard](../docs/engineering/FEASIBILITY_AND_RISKS.md).
This folder is offline experiment tooling; the app never imports it.

- Contracts live in `gymbro_ml/contracts.py` and `README.md`. Change a field's
  meaning only with a new format version, and reject unknown versions.
- Commit synthetic data only, labeled `provenance.kind: "synthetic"`. Real
  traces, manifests and annotations go in ignored `private/`; outputs in `runs/`.
  Exception: `fixtures/app/` holds synthetic goldens written by the app's
  exporters, which always label output `consented-private` (real exports are
  human data). Their IDs and `consentRef` say synthetic; never put them in a
  manifest inside the repository.
- `public-unlicensed` data (D-068) and everything derived from it, including
  checkpoints and reports, stays outside every checkout. Never commit, upload or
  redistribute it, and never ship a model trained on it.
- Never zero-fill, interpolate or invent missing observations, participant IDs
  or labels. Keep unknown and unavailable states explicit to the report.
- Synthetic results check mechanics only. Never report them as accuracy, a gate
  pass or a validated threshold. Tunable parameters are versioned config, not
  scientific standards.
- Core data/evaluation/feature code uses the standard library only. PyTorch is
  optional and confined to `gymbro_ml/model/`; its tests skip without it.
- Tests run from this folder: `.venv/Scripts/python -m pytest`.
