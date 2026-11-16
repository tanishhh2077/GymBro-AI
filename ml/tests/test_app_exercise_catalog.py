"""Catalog contract shared with the app; no human inputs."""
import json
from pathlib import Path
from gymbro_ml.exercises import EXERCISES


def test_app_exercise_catalog():
    entries = json.loads((Path(__file__).resolve().parents[1] / "fixtures/app/exercise-catalog.json").read_text())
    actual = [dict(id=e.id, name=e.name, group=e.group, primaryJoint=e.primary_joint,
                   view=e.view, turnaround=e.turnaround, note=e.note, status=e.status)
              for e in EXERCISES.values()]
    assert actual == entries
    assert len(entries) == 31
