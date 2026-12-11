"""The synthetic sample athletes in app/sample_data/.

The first group needs nothing but the files: the generator is deterministic and the
planted patterns are strong enough to find. The second group imports every file with
the real parsers and metrics engine; it is skipped until those are on the branch.
"""

import datetime as dt
import importlib.util
import json
from collections import defaultdict
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
SAMPLE_DATA = BACKEND / "app" / "sample_data"
GENERATOR = BACKEND.parents[1] / "scripts" / "synth" / "generate.py"
ATHLETES = ("a", "b", "c")


def _truth(key: str) -> dict:
    return json.loads((SAMPLE_DATA / key / "truth.json").read_text())


def _pattern(key: str, pattern_id: str) -> dict:
    return next(p for p in _truth(key)["patterns"] if p["id"] == pattern_id)


# --- the files and their truth ----------------------------------------------------


@pytest.mark.skipif(not GENERATOR.exists(), reason="generator not in this checkout")
def test_generator_is_deterministic_and_matches_the_committed_files(tmp_path):
    spec = importlib.util.spec_from_file_location("synth_generate", GENERATOR)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.generate(tmp_path)
    for key in ATHLETES:
        committed = sorted(p.name for p in (SAMPLE_DATA / key).iterdir())
        assert sorted(p.name for p in (tmp_path / key).iterdir()) == committed
        for name in committed:
            assert (tmp_path / key / name).read_bytes() == (
                SAMPLE_DATA / key / name
            ).read_bytes(), name


@pytest.mark.parametrize("key", ATHLETES)
def test_every_activity_in_truth_has_a_file_and_back(key):
    truth = _truth(key)
    files = {p.name for p in (SAMPLE_DATA / key).iterdir() if p.suffix in (".gpx", ".tcx", ".fit")}
    assert files == {a["file"] for a in truth["activities"]}
    assert {a["week"] for a in truth["activities"]} == set(range(1, 13))


@pytest.mark.parametrize("key", ATHLETES)
def test_profile_and_recovery_cover_the_12_weeks(key):
    profile = json.loads((SAMPLE_DATA / key / "profile.json").read_text())
    recovery = json.loads((SAMPLE_DATA / key / "recovery.json").read_text())
    assert profile["goal"]["days_per_week"] == len(profile["goal"]["available_days"])
    assert profile["email"].endswith("@example.com")
    assert len(recovery) == 84
    assert recovery[0]["date"] == "2026-09-07" and recovery[-1]["date"] == "2026-11-29"


def test_a_heart_rate_drifts_on_the_long_runs_of_weeks_5_to_8():
    pattern = _pattern("a", "hr_drift")
    long_runs = {a["file"]: a for a in _truth("a")["activities"] if a["kind"] == "long"}
    for name, drift in pattern["values"].items():
        if 5 <= long_runs[name]["week"] <= 8:
            assert drift > 5, name
        else:
            assert drift < 5, name


def test_a_long_runs_of_weeks_9_to_12_start_too_fast():
    pattern = _pattern("a", "fast_start")
    easy = pattern["easy_pace_s_per_km"]
    weeks = {a["file"]: a["week"] for a in _truth("a")["activities"]}
    for name, (first, _middle, last) in pattern["values"].items():
        fast_start = first <= easy * 0.95 and last >= first * 1.05
        assert fast_start == (weeks[name] >= 9), name


def test_b_week_10_is_much_bigger():
    pattern = _pattern("b", "load_spike")
    assert pattern["week_10_vs_weeks_6_9_minutes"] >= 1.4


def test_b_the_1500_m_swim_fades_from_week_6():
    pattern = _pattern("b", "swim_fade")
    weeks = {a["file"]: a["week"] for a in _truth("b")["activities"]}
    for name, (first, second) in pattern["values"].items():
        fade = (second - first) / first
        assert (fade >= 0.08) == (weeks[name] >= 6), name


def test_c_z2_efficiency_improves_then_plateaus():
    pattern = _pattern("c", "plateau")
    by_week = {int(w): v for w, v in pattern["efficiency_by_week"].items()}
    assert by_week[7] > by_week[1] * 1.07
    assert pattern["weeks_8_12_spread_pct"] < 1


def test_c_recovery_is_poor_in_the_last_two_weeks():
    pattern = _pattern("c", "poor_recovery")
    assert pattern["hrv_last_7_vs_previous_28"] < 0.9
    assert pattern["resting_hr_rise_bpm"] >= 5


# --- importing with the real parsers and metrics (once they are merged) -------------


def _engine():
    parsers = pytest.importorskip("app.parsers")
    metrics = pytest.importorskip("app.metrics")
    return parsers, metrics


@pytest.mark.parametrize("key", ATHLETES)
def test_every_file_imports_as_its_truth_says(key):
    parsers, metrics = _engine()
    for activity in _truth(key)["activities"]:
        data = (SAMPLE_DATA / key / activity["file"]).read_bytes()
        parsed = parsers.parse_activity_file(activity["file"], data)
        assert parsed.sport == activity["sport"], activity["file"]
        assert parsed.name == activity["name"], activity["file"]
        assert parsed.warnings == [], activity["file"]
        summary = metrics.summarize(parsed.samples, parsed.sport, parsed.laps)
        assert summary.elapsed_s == pytest.approx(activity["elapsed_s"], abs=2), activity["file"]
        if activity["distance_m"] is None:
            assert not summary.distance_m, activity["file"]
        else:  # acceptance criterion: distance within 1% of truth
            assert summary.distance_m == pytest.approx(activity["distance_m"], rel=0.01)
        assert summary.avg_hr == pytest.approx(activity["avg_hr"], abs=2), activity["file"]
        if activity["sport"] == "swim":
            swum = [lap for lap in parsed.laps or [] if lap["distance_m"]]
            assert swum and all(lap.get("strokes") for lap in swum), activity["file"]


def _daily_loads(key: str) -> dict[dt.date, float]:
    parsers, metrics = _engine()
    profile = json.loads((SAMPLE_DATA / key / "profile.json").read_text())
    recovery = {
        row["date"]: row["resting_hr"]
        for row in json.loads((SAMPLE_DATA / key / "recovery.json").read_text())
    }
    loads: dict[dt.date, float] = defaultdict(float)
    # Tracking starts on the first Monday, before the first activity (see metrics.trends).
    loads[dt.date(2026, 9, 7)] = 0.0
    for activity in _truth(key)["activities"]:
        data = (SAMPLE_DATA / key / activity["file"]).read_bytes()
        parsed = parsers.parse_activity_file(activity["file"], data)
        day = parsed.started_at.date()
        max_hr = metrics.athlete_max_hr(profile["max_hr"], profile["birth_year"], on=day)
        load = metrics.training_load(
            parsed.samples, parsed.sport, max_hr, recovery[day.isoformat()], parsed.laps
        )
        assert load.method == "heart_rate", activity["file"]
        loads[day] += load.value
    return dict(loads)


@pytest.mark.parametrize(("key", "spike_weeks"), [("a", set()), ("b", {10}), ("c", set())])
def test_load_spike_flag_from_week_5_on(key, spike_weeks):
    _parsers, metrics = _engine()
    loads = _daily_loads(key)
    first_monday = dt.date(2026, 9, 7)
    flagged = {
        week
        for week in range(5, 13)
        if metrics.is_load_spike(loads, first_monday + dt.timedelta(weeks=week - 1))
    }
    assert flagged == spike_weeks
