import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Clip, ProcessingFailureKind } from "@/types";
import type { AnalysisExercise } from "@/core/analysisExercises";
import { SkeletonOverlay } from "./SkeletonOverlay";
import { JointTimeline } from "./JointTimeline";
import { FormCheck } from "./FormCheck";
import { LiftCheck } from "./LiftCheck";
import { ReplayBody, type Replay } from "./ReplayBody";
import { findSquatReps, supportsRepFindings } from "@/core/repFindings";
import { squatTrace } from "@/core/formCheck";
import { findLift, liftFor } from "@/core/liftFindings";
import type { Figure } from "@/body3d/figureFile";
import { AnnotationPanel } from "./AnnotationPanel";
import {
  AlertIcon,
  CpuIcon,
  PauseIcon,
  PlayIcon,
  RestartIcon,
} from "./icons";

interface VideoStageProps {
  clip: Clip;
  accent?: string;
  exercise?: AnalysisExercise | null;
  /** The 3D figure that replays a lift. */
  figure?: Figure;
  /** Shown under the replay, and hidden with the model's output while labeling. */
  after?: ReactNode;
  /** Lease the clip's URL while this player shows it; returns the release. */
  retainMedia: (id: string) => () => void;
  /** Told while someone labels reps without seeing the model's answers, so the screen around it hides them too. */
  onBlind?: (blind: boolean) => void;
}

const SPEEDS = [0.25, 0.5, 1] as const;
// Same amounts as the position slider's arrow keys (Shift for 1 s).
const STEPS = [
  { delta: -1, label: "Back 1 second", text: "−1s" },
  { delta: -0.1, label: "Back 0.1 seconds", text: "−0.1s" },
  { delta: 0.1, label: "Forward 0.1 seconds", text: "+0.1s" },
  { delta: 1, label: "Forward 1 second", text: "+1s" },
] as const;

export function VideoStage(props: VideoStageProps) {
  return <VideoStagePlayer key={`${props.clip.id}:${props.clip.url}`} {...props} />;
}

function VideoStagePlayer({
  clip,
  accent = "#f472b6",
  exercise = null,
  figure = "male",
  after,
  retainMedia,
  onBlind,
}: VideoStageProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [labeling, setLabeling] = useState(false);
  // Once opened, the panel stays mounted (hidden when closed) so closing it never discards marks.
  const [labelingStarted, setLabelingStarted] = useState(false);
  // While labeling, model output stays hidden unless the annotator chooses to see it.
  const [modelShownWhileLabeling, setModelShownWhileLabeling] = useState(false);
  const attached = useRef(false);
  const playAttempt = useRef(0);
  const fallbackDuration = finiteDuration(clip.pose?.duration ?? 0);
  const displayDuration = duration || fallbackDuration;

  // The overlay needs detected poses; playback only needs a completed clip, so a
  // no-pose clip can still be replayed without implying anything about its quality.
  const ready = clip.status === "ready" && !!clip.pose;
  const playable = ready || clip.status === "no-pose";
  const frames = clip.pose?.frames ?? [];
  const showModel = !labeling || modelShownWhileLabeling;
  useEffect(() => { onBlind?.(!showModel); return () => onBlind?.(false); }, [onBlind, showModel]);
  const pose = clip.pose, isSquat = exercise !== null && supportsRepFindings(exercise);
  const squat = useMemo(() => pose && isSquat ? findSquatReps(pose) : null, [pose, isSquat]);
  const lift = exercise && liftFor(exercise);
  const lifted = useMemo(() => pose && lift ? findLift(pose, lift) : null, [pose, lift]);
  const replayed = useMemo((): Replay | null => {
    if (lifted?.status === "counted") return { lift: lifted.lift === "deadlift" ? "deadlift" : "bench", trace: lifted.trace };
    const trace = pose && squat?.status === "counted" ? squatTrace(pose, squat.reps) : null;
    return trace && { lift: "squat", trace };
  }, [pose, squat, lifted]);
  const replay = playable && showModel && replayed;

  // The source is set here rather than as a JSX prop so a StrictMode remount
  // re-attaches it after cleanup detached it.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const release = retainMedia(clip.id);
    attached.current = true;
    playAttempt.current++;
    v.src = clip.url;
    return () => {
      attached.current = false;
      v.pause();
      v.removeAttribute("src");
      v.load();
      release();
    };
  }, [clip.id, clip.url, retainMedia]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => setTime(v.currentTime);
    const onMeta = () => setDuration(finiteDuration(v.duration));
    const onPlay = () => { setPlaying(true); setPlaybackError(null); };
    const onPause = () => setPlaying(false);
    const onEnd = () => setPlaying(false);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("seeked", onTime);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("durationchange", onMeta);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onEnd);
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("seeked", onTime);
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("durationchange", onMeta);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onEnd);
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = speed;
  }, [speed]);

  const startPlayback = async (fromStart = false) => {
    const v = videoRef.current;
    if (!v) return;
    const attempt = ++playAttempt.current;
    setPlaybackError(null);
    try {
      if (fromStart) {
        v.currentTime = 0;
        setTime(v.currentTime);
      }
      await v.play();
    } catch {
      if (attached.current && attempt === playAttempt.current) {
        setPlaying(!v.paused && !v.ended);
        setPlaybackError("Playback could not start. Try Play again, or remove this clip and choose another.");
      }
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void startPlayback();
    else {
      playAttempt.current++;
      v.pause();
    }
  };

  // Stable so the labeling panel's key listener is not rebuilt on every time update.
  const getLabelTime = useCallback(() => videoRef.current?.currentTime ?? 0, []);

  const scrub = (value: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = value;
    setTime(value);
  };

  // Phones have no arrow keys, so labeling gets on-screen steps. Pausing first keeps
  // the marked moment where the annotator stepped to; the step starts from the
  // element's own time because the `time` state lags behind a playing video.
  const step = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    playAttempt.current++;
    v.pause();
    scrub(Math.min(displayDuration, Math.max(0, v.currentTime + delta)));
  };

  return (
    <div role="region" aria-label="Video player" className="overflow-hidden rounded-xl bg-ink-900">
      {/* One grid cell holds the video's box and a failure message, so a message
          bigger than a small portrait clip widens and grows the stage instead of
          spilling over the controls. */}
      <div className="grid w-full bg-black">
        <div className={`relative col-start-1 row-start-1 justify-self-center ${replay ? "" : "min-h-[220px]"}`}>
          <video
            ref={videoRef}
            playsInline
            muted
            preload="auto"
            aria-label="Selected video"
            style={{ objectFit: "contain" }}
            className={`block max-w-full ${replay ? "max-h-[38vh]" : "max-h-[70vh]"} ${playable ? "cursor-pointer" : ""}`}
            onClick={playable ? togglePlay : undefined}
          />
          {ready && showModel && (
            <SkeletonOverlay
              videoRef={videoRef}
              frames={frames}
              targetFps={clip.pose!.fps}
              color={accent}
            />
          )}

          <ProcessingLayer clip={clip} />
        </div>
        <ErrorLayer clip={clip} />
      </div>

      {/* Right under the video, so both are on a phone's screen at once. */}
      {replay && <ReplayBody replay={replay} figure={figure} playing={playing} time={time} getTime={getLabelTime} />}

      {/* "No pose detected" is the model's result too, so blind labeling hides it. */}
      <NoPoseNotice visible={clip.status === "no-pose" && showModel} />
      {playbackError && <div role="alert" className="px-4 pt-3 text-sm text-warn">{playbackError}</div>}

      {/* Controls */}
      <div role="toolbar" aria-label="Video controls" className="flex flex-col gap-3 px-4 py-3">
        {/* Wraps the time below when Larger text leaves the slider too narrow to drag. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!playable}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-transform motion-safe:active:translate-y-px disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <PauseIcon width={20} aria-hidden="true" /> : <PlayIcon width={20} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => void startPlayback(true)}
            disabled={!playable}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label="Restart"
          >
            <RestartIcon width={18} aria-hidden="true" />
          </button>

          <input
            type="range"
            aria-label="Video position"
            className="scrubber min-w-[6rem] flex-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            min={0}
            max={displayDuration}
            step={0.01}
            value={time}
            disabled={!playable}
            aria-valuemin={0}
            aria-valuemax={displayDuration}
            aria-valuenow={time}
            aria-valuetext={`${fmt(time)} of ${fmt(displayDuration)}`}
            onChange={(e) => scrub(parseFloat(e.target.value))}
            onKeyDown={(e) => {
              if (!playable) return;
              if (e.key === " " || e.key === "k" || e.key === "K") {
                e.preventDefault();
                togglePlay();
              } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                e.preventDefault();
                const delta = e.shiftKey ? 1 : 0.1;
                // The element's own time: the `time` state lags a playing video,
                // so a forward step from it could land behind the current frame.
                scrub(Math.max(0, (videoRef.current?.currentTime ?? time) - delta));
              } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                e.preventDefault();
                const delta = e.shiftKey ? 1 : 0.1;
                scrub(Math.min(displayDuration, (videoRef.current?.currentTime ?? time) + delta));
              } else if (e.key === "Home") {
                e.preventDefault();
                scrub(0);
              } else if (e.key === "End") {
                e.preventDefault();
                scrub(displayDuration);
              }
            }}
          />

          <span className="ml-auto shrink-0 text-sm tabular-nums text-slate-400">
            {fmt(time)} / {fmt(displayDuration)}
          </span>
        </div>

        {labeling && playable && (
          <div role="group" aria-label="Step video for labeling" className="grid grid-cols-4 gap-2">
            {STEPS.map(({ delta, label, text }) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={() => step(delta)}
                className="min-h-11 rounded-md bg-white/5 px-1 font-mono text-sm tabular-nums text-slate-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {text}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Playback speed" className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400">Speed</span>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                aria-pressed={speed === s}
                disabled={!playable}
                className={`min-h-11 min-w-11 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  speed === s
                    ? "bg-accent text-on-accent"
                    : "bg-white/5 text-slate-400 hover:bg-white/10"
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          {/* Study tool, development builds only. Offered during processing too, so an
              annotator can choose labeling before any model output appears and stay blind to it. */}
          {import.meta.env.DEV && (playable || clip.status === "processing") && (
            <button
              type="button"
              aria-expanded={labeling}
              onClick={() => { setLabeling((v) => !v); setLabelingStarted(true); setModelShownWhileLabeling(false); }}
              className="min-h-11 whitespace-nowrap rounded-md bg-white/5 px-2 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {labeling ? "Close rep labeling" : "Label reps"}
            </button>
          )}
        </div>
      </div>
      {playable && squat && showModel && <FormCheck findings={squat} time={time} onSeek={scrub} />}
      {playable && lifted && showModel && <LiftCheck findings={lifted} time={time} onSeek={scrub} />}
      {playable && showModel && after}
      {clip.pose && showModel && <CoverageSummary clip={clip} />}
      {playable && clip.pose && showModel && (exercise
        ? <JointTimeline pose={clip.pose} joint={exercise.primaryJoint} time={time} onSeek={scrub} />
        : <p className="px-4 py-3 text-sm text-slate-400">Choose an exercise to see its main joint angle.</p>)}
      {import.meta.env.DEV && playable && labelingStarted && (
        <AnnotationPanel
          open={labeling}
          exerciseId={exercise?.id ?? null}
          getTime={getLabelTime}
          duration={clip.pose?.duration ?? displayDuration}
          pose={ready ? clip.pose : undefined}
          onSeek={scrub}
          modelVisible={showModel}
          onShowModel={() => setModelShownWhileLabeling(true)}
          onHideModel={() => setModelShownWhileLabeling(false)}
          videoFile={clip.file}
        />
      )}
    </div>
  );
}

function ProcessingLayer({ clip }: { clip: Clip }) {
  const pct = clip.progress ? Math.round(clip.progress.fraction * 100) : 0;
  return (
    <AnimatePresence>
      {clip.status === "processing" && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-ink-950/85"
        >
          <div
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Estimating pose progress"
            className="relative h-20 w-20"
          >
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
              <circle
                cx="40"
                cy="40"
                r="34"
                fill="none"
                stroke="rgb(var(--foreground-rgb) / 0.08)"
                strokeWidth="6"
              />
              <circle
                cx="40"
                cy="40"
                r="34"
                fill="none"
                stroke="rgb(var(--accent-rgb))"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 34}
                strokeDashoffset={2 * Math.PI * 34 * (1 - pct / 100)}
                style={{ transition: "stroke-dashoffset 0.2s linear" }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-lg font-light tabular-nums text-white">
              {pct}%
            </div>
          </div>
          <div className="text-center">
            <div className="text-sm font-semibold text-white">
              Estimating pose…
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {clip.progress
                ? `${clip.progress.processedFrames} frames · ${clip.progress.currentTime.toFixed(1)}s`
                : "Preparing…"}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const FAILURE_TITLES: Partial<Record<ProcessingFailureKind, string>> = {
  validation: "This video is outside the supported limits",
  "video-load": "The video could not be read",
  "no-duration": "The video's length could not be read",
  init: "The pose model could not start",
  timeout: "Processing took too long",
  detect: "Pose estimation failed",
  busy: "The pose engine was busy",
};

/** A processing failure: the job did not complete, so nothing can be replayed. */
function ErrorLayer({ clip }: { clip: Clip }) {
  if (clip.status !== "error") return null;
  // A start-up timeout is recorded as a timeout, but it concerns the model, not
  // the video, so it shares the model-failure advice rather than "too long".
  const modelStartTimedOut = clip.errorKind === "timeout" && clip.errorStage === "initialization";
  const title = modelStartTimedOut
    ? "The pose model did not start in time"
    : (clip.errorKind && FAILURE_TITLES[clip.errorKind]) ?? "Processing failed";
  // A model that failed to start says nothing against this video, and each new
  // clip starts a fresh engine, so choosing the same video again is a real retry.
  const advice = clip.errorKind === "init" || modelStartTimedOut
    ? "Remove the clip, then choose the same video again to retry."
    : "Remove the clip to try another.";
  // Every init message carries the SDK's own error text, which names no cause a lifter
  // can act on, so it moves under Details; other kinds' messages are already plain.
  const technical = clip.errorKind === "init";
  return (
    // Positioned like the video's box and after it, so it paints above the video's frame.
    <div
      role="alert"
      className="relative col-start-1 row-start-1 flex flex-col items-center justify-center gap-3 bg-ink-950/90 px-6 py-6 text-center"
    >
      <AlertIcon width={24} className="shrink-0 text-danger" aria-hidden="true" />
      <div className="max-w-sm text-sm">
        <div className="font-semibold text-white">{title}</div>
        <div className="mt-1 text-slate-300">
          {technical
            ? "The pose-estimation files could not be loaded or started on this device. No part of this video was analyzed."
            : clip.error}
        </div>
        <div className="mt-2 text-xs text-slate-400">{advice}</div>
        {technical && clip.error && (
          <details className="mt-2 text-xs text-slate-400">
            <summary className="cursor-pointer text-slate-300">Details</summary>
            <p className="[overflow-wrap:anywhere]">{clip.error}</p>
          </details>
        )}
      </div>
    </div>
  );
}

/**
 * A completed result with no detected pose. It does not cover the video, which
 * can still be replayed, and it says nothing about the lifter's technique.
 */
function NoPoseNotice({ visible }: { visible: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={visible ? "flex items-start gap-2 border-t border-warn/20 bg-warn/10 px-4 py-3 text-sm" : undefined}
    >
      {visible && <>
      <AlertIcon width={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
      <div>
        <div className="font-semibold text-white">No pose detected in the sampled frames</div>
        <div className="mt-0.5 text-slate-300">
          This is not a judgment of your form. Check that one lifter&apos;s body and
          required joints are visible in good light, then try another
          clip. You can still replay this video.
        </div>
      </div>
      </>}
    </div>
  );
}

/** Facts about the run, listed as text: none of them is a quality rating. */
function CoverageSummary({ clip }: { clip: Clip }) {
  const pose = clip.pose!;
  const rate = Math.round(pose.coverage.detectionRate * 100);
  return (
    <ul role="list" aria-label="Pose coverage summary" className="space-y-0.5 px-4 pb-3 text-xs leading-relaxed text-slate-400">
      <li className="flex items-center gap-1.5">
        <CpuIcon width={13} aria-hidden="true" /> {pose.delegate}
      </li>
      <li>Sampling target: {pose.fps} samples/s</li>
      <li>{rate}% of sampled positions with a pose</li>
      {clip.processingMs !== undefined && (
        <li>Processing took {(clip.processingMs / 1000).toFixed(1)} seconds on this device</li>
      )}
    </ul>
  );
}

function finiteDuration(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function fmt(s: number): string {
  if (!Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}
