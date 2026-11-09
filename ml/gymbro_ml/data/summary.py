"""Dataset composition summary for reports.

A metric over 400 recordings from 3 people is weak evidence about a 4th
person (risk R02), so reports should print how many independent people and
sessions a result rests on and which identities are unknown. Unknown
identities are listed by recording ID, never counted as extra people.
"""
from __future__ import annotations

from collections import Counter
from typing import Any

from ..contracts import DatasetManifest


def _sorted_counts(counter: Counter[str]) -> dict[str, int]:
    return {key: counter[key] for key in sorted(counter)}


def summarize_dataset(manifest: DatasetManifest) -> dict[str, Any]:
    """Deterministic, JSON-ready counts by participant, session, exercise, view,
    provenance and number of annotation files."""
    recs = manifest.recordings
    by_participant = Counter(r.participant_id for r in recs if r.participant_id is not None)
    sessions = {r.session_id for r in recs if r.session_id is not None}
    return {
        "datasetId": manifest.dataset_id,
        "synthetic": manifest.synthetic,
        "recordings": len(recs),
        "participants": len(by_participant),
        "recordingsByParticipant": _sorted_counts(by_participant),
        "recordingsWithUnknownParticipant": sorted(r.recording_id for r in recs if r.participant_id is None),
        "sessions": len(sessions),
        "recordingsWithUnknownSession": sorted(r.recording_id for r in recs if r.session_id is None),
        "recordingsByExercise": _sorted_counts(Counter(r.exercise for r in recs)),
        "recordingsByView": _sorted_counts(Counter(r.view for r in recs)),
        "recordingsByProvenance": _sorted_counts(Counter(r.provenance.kind for r in recs)),
        # String keys (valid JSON object keys) in numeric order: 0, 2, 10, not 0, 10, 2.
        "recordingsByAnnotationCount": {
            str(n): c for n, c in sorted(Counter(len(r.annotations) for r in recs).items())
        },
    }
