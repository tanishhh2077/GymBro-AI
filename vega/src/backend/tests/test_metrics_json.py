"""The per-activity results must fit in the activities.metrics JSON column as they are."""

import dataclasses
import json

from app.metrics import (
    best_efforts,
    compute_splits,
    heart_rate_zones,
    new_records,
    summarize,
    training_load,
)


def test_per_activity_results_turn_into_json_with_asdict():
    t = list(range(301))
    samples = {"t": t, "distance": [4.0 * s for s in t], "hr": [150] * len(t)}
    efforts = best_efforts(samples)

    results = {
        "summary": dataclasses.asdict(summarize(samples, "run")),
        "splits": [dataclasses.asdict(s) for s in compute_splits(samples, "run")],
        "zones": [dataclasses.asdict(z) for z in heart_rate_zones(samples, max_hr=190)],
        "best_efforts": [dataclasses.asdict(e) for e in efforts],
        "records": [dataclasses.asdict(r) for r in new_records(efforts, {})],
        "load": dataclasses.asdict(training_load(samples, "run", max_hr=190, resting_hr=50)),
    }

    assert json.loads(json.dumps(results)) == results
