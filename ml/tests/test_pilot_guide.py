"""ml/PILOT_GUIDE.md must stay in step with the catalog and the pilot command."""
import re
from pathlib import Path

from gymbro_ml.exercises import EXERCISES
from gymbro_ml.experiments.pilot import videos_for_lower_bound, wilson_interval

GUIDE = (Path(__file__).resolve().parents[1] / "PILOT_GUIDE.md").read_text(encoding="utf-8")


def test_every_catalog_exercise_has_one_rep_definition_with_the_catalog_view_and_joint():
    rows = re.findall(r"^\| [^|]+ \| `([a-z-]+)` \| (side|front) \| (\w+) \|", GUIDE, flags=re.MULTILINE)
    ids = [r[0] for r in rows]
    assert sorted(ids) == sorted(EXERCISES) and len(ids) == len(set(ids))
    for exercise_id, view, joint in rows:
        assert (view, joint) == (EXERCISES[exercise_id].view, EXERCISES[exercise_id].primary_joint), exercise_id


def test_the_range_table_matches_the_scoring_formula():
    rows = re.findall(r"^\| (\d+) \| (\d+)% \|$", GUIDE, flags=re.MULTILINE)
    assert rows
    for videos, percent in rows:
        n = int(videos)
        assert int(percent) == round(100 * wilson_interval(n, n)[0]), videos
    assert f"| {videos_for_lower_bound(0.99)} | 99% |" in GUIDE
