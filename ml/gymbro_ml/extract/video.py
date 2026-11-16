"""CPU-only video-to-pose tooling using the app's local model asset.

This does not establish PC/phone landmark parity: runtimes, delegates and
decoders differ. PyAV supplies presentation timestamps (PTS * time_base),
relative to the stream's declared start. At each k/target_fps before duration,
select the latest decoded frame at or before that target (the first frame
if the target precedes it). Repeated selections of one source frame are
emitted once, never relabeled with an invented grid time. Missing/nonmonotonic
timestamps are unsupported. `time` is this decoded media time, whereas app
exports contain the browser's requested currentTime, not decoded PTS.
"""
from __future__ import annotations

from contextlib import ExitStack
from dataclasses import replace
from fractions import Fraction
from pathlib import Path

from ..contracts import ContractError, PoseFrame, PoseTrace, Provenance, finite
from ..features.pose_trace import (
    parse_pose_trace, parse_provenance, pose_trace_to_json, provenance_to_json,
)

MODEL_PATH = Path(__file__).resolve().parents[3] / "public/models/pose_landmarker_full.task"
MAX_FILE_BYTES = 104_857_600
MAX_PIXELS = 2_073_600


def _bounded(value, ceiling, where):
    if not finite(value) or not 0 < value <= ceiling:
        raise ContractError(where, f"must be positive, finite and at most {ceiling}")


def _dimensions(width, height, max_long_edge):
    if width <= 0 or height <= 0 or max(width, height) > max_long_edge or width * height > MAX_PIXELS:
        raise ContractError("video dimensions", f"{width}x{height} exceeds {max_long_edge}px / {MAX_PIXELS} pixels or is invalid")


def extract_pose_trace(
    video_path, *, recording_id, provenance, target_fps=30,
    max_duration_s=60, max_long_edge=1920,
) -> PoseTrace:
    """Extract real model observations without world landmarks or interpolation.

    Limits may be tightened, never relaxed beyond the app's input bounds.
    Requires optional requirements-extract.txt; no network/model download.
    Decoder and landmarker are closed on success and on every exception.
    No accuracy, phone parity or feasibility gate is established by this tool.
    """
    _bounded(target_fps, 30, "target_fps")
    _bounded(max_duration_s, 60, "max_duration_s")
    _bounded(max_long_edge, 1920, "max_long_edge")
    if not isinstance(recording_id, str) or not recording_id.strip():
        raise ContractError("recording_id", "must be a non-empty label")
    if not isinstance(provenance, Provenance):
        raise ContractError("provenance", "must be a Provenance record")
    parse_provenance(provenance_to_json(provenance), "provenance")
    if not provenance.source.strip():
        raise ContractError("provenance.source", "must be a non-empty label")
    path = Path(video_path)
    try:
        if not path.is_file():
            raise ContractError("video file", "missing or not a regular file")
        size = path.stat().st_size
        if not 0 < size <= MAX_FILE_BYTES:
            raise ContractError("video file", f"must contain 1 through {MAX_FILE_BYTES} bytes")
    except OSError as exc:
        raise ContractError("video file", "cannot read file") from exc
    if path.suffix.lower() != ".mp4":
        raise ContractError("video file", "only .mp4 input is supported")

    try:
        import av
        import mediapipe as mp
    except ImportError as exc:
        raise ContractError("extract-pose", "install ml/requirements-extract.txt into ml/.venv first") from exc
    if not MODEL_PATH.is_file():
        raise ContractError("model", "missing public/models/pose_landmarker_full.task; restore the shipped asset")
    source = (f"{provenance.source}; gymbro_ml extract-pose v1; mediapipe Python {mp.__version__}; "
              f"public/models/pose_landmarker_full.task; PyAV {av.__version__}; CPU; decoded PTS relative to stream start")
    provenance = replace(provenance, source=source)

    try:
        with ExitStack() as stack:
            # Forbid nested/network protocols even if an input is mislabeled.
            container = stack.enter_context(av.open(str(path), options={"protocol_whitelist": "file"}))
            if "mp4" not in container.format.name.split(",") or not container.streams.video:
                raise ContractError("video", "expected an MP4 with a readable video stream")
            stream = container.streams.video[0]
            _dimensions(stream.width, stream.height, max_long_edge)
            if stream.duration is None or stream.time_base is None or stream.start_time is None:
                raise ContractError("video duration", "stream duration, start time and time base are required")
            duration_q = stream.duration * stream.time_base
            duration = float(duration_q)
            _bounded(duration, max_duration_s, "video duration")
            origin = stream.start_time * stream.time_base

            def decoded_frames():
                previous_time = None
                for frame in container.decode(stream):
                    _dimensions(frame.width, frame.height, max_long_edge)
                    if (frame.width, frame.height) != (stream.width, stream.height):
                        raise ContractError("video dimensions", "changing frame dimensions are unsupported")
                    # Rotated images would silently change the model's view.
                    if frame.rotation or stream.metadata.get("rotate", "0") not in ("0", ""):
                        raise ContractError("video", "rotation metadata is unsupported; normalize orientation locally first")
                    if frame.pts is None or frame.time_base is None:
                        raise ContractError("video timestamps", "decoded frame has no presentation timestamp")
                    time = frame.pts * frame.time_base - origin
                    if time < 0 or time >= duration_q or (previous_time is not None and time <= previous_time):
                        raise ContractError("video timestamps", "must strictly increase within the declared duration")
                    previous_time = time
                    yield frame, time

            decoded = iter(decoded_frames())
            current = next(decoded, None)
            if current is None:
                raise ContractError("video", "zero decoded frames; codec may be unreadable")
            following = next(decoded, None)
            options = mp.tasks.vision.PoseLandmarkerOptions(
                base_options=mp.tasks.BaseOptions(model_asset_path=str(MODEL_PATH), delegate=mp.tasks.BaseOptions.Delegate.CPU),
                running_mode=mp.tasks.vision.RunningMode.VIDEO, num_poses=1,
                min_pose_detection_confidence=0.5, min_pose_presence_confidence=0.5,
                min_tracking_confidence=0.5,
            )
            landmarker = stack.enter_context(mp.tasks.vision.PoseLandmarker.create_from_options(options))
            frames = []
            last_ms = -1
            rate = Fraction(str(target_fps))
            step = 0
            while Fraction(step, 1) / rate < duration_q:
                target = Fraction(step, 1) / rate
                while following is not None and following[1] <= target:
                    current, following = following, next(decoded, None)
                frame, time = current
                if not frames or float(time) > frames[-1].time:
                    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame.to_ndarray(format="rgb24"))
                    # MediaPipe requires integer milliseconds; this monotonic
                    # inference clock never replaces the exported decoder time.
                    last_ms = max(round(float(time) * 1000), last_ms + 1)
                    result = landmarker.detect_for_video(image, last_ms)
                    points = None if not result.pose_landmarks else tuple(
                        (p.x, p.y, p.z, p.visibility) for p in result.pose_landmarks[0]
                    )
                    frames.append(PoseFrame(len(frames), float(time), points))
                step += 1
            # Validate the tail too: a corrupt packet after the last sampling
            # target must not become a seemingly successful partial trace.
            for _ in decoded:
                pass
            trace = PoseTrace(recording_id, stream.width, stream.height, duration, target_fps, provenance, tuple(frames))
            return parse_pose_trace(pose_trace_to_json(trace), "extracted pose trace")
    except ContractError:
        raise
    except (av.error.FFmpegError, OSError, ValueError, RuntimeError) as exc:
        raise ContractError("extract-pose", "cannot decode video or run the local pose model; check codec and model installation") from exc
