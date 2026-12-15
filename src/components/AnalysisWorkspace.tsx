import { useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useSessionStore, type SessionStore } from "@/store/useSessionStore";
import { resolveLinkedSet, matchingAnalysisExercise, type ResolvedSet } from "@/core/setLinks";
import { emptyWorkoutData } from "@/core/workouts";
import type { Clip, SetLink, SetAnalysisRequest } from "@/types";
import type { WorkoutData } from "@/types/workout";
import { ANALYSIS_EXERCISES, ANALYSIS_GROUPS, analysisExercise, type AnalysisExercise } from "@/core/analysisExercises";
import { ClipDropzone } from "@/components/ClipDropzone";
import { VideoStage } from "@/components/VideoStage";
import { TrashIcon } from "@/components/icons";
import { useConfirmLeave } from "@/components/unsavedChanges";
import { countOf } from "@/components/trainingDetailText";
import { formatWeight } from "@/core/weightDisplay";

const SESSION_NOTE =
  "This video and its link last until you reload, close the app, or leave the app while it is still processing. They are not saved.";

/** Logged values are the user's entries, kept visibly apart from pose observations (D-002). */
function describeSet(prefix: string, found: ResolvedSet) {
  const { setNumber, exercise, set, workout } = found;
  return `${prefix} set ${setNumber} of ${exercise.name}: ${countOf(set.reps, "rep")} × ${formatWeight(set.weight, workout.unit, { bodyweight: exercise.bodyweight === true, inSentence: true })} (entered by you, not counted from the video), in ${workout.name}.`;
}

interface AnalysisWorkspaceProps {
  session?: SessionStore;
  /** Confirmed workout data used to describe links; never written from here. */
  data?: WorkoutData;
  /** False while workouts are not loaded or need a reload. */
  available?: boolean;
  /** A set chosen on a set row that the next admitted video will be linked to. */
  pendingAnalysis?: SetAnalysisRequest;
  onClearPending?: () => void;
  onBackToSet?: (link: SetLink) => void;
}

export function AnalysisWorkspace({
  session = useSessionStore,
  data = emptyWorkoutData(),
  available = false,
  pendingAnalysis,
  onClearPending,
  onBackToSet,
}: AnalysisWorkspaceProps = {}) {
  const exerciseId = session((s) => s.analysisExerciseId);
  const setExercise = session((s) => s.setAnalysisExercise);
  const clips = session((s) => s.clips);
  const processingState = session((s) => s.processingState);
  const startClip = session((s) => s.startClip);
  const removeClip = session((s) => s.removeClip);
  const retainClipMedia = session((s) => s.retainClipMedia);
  const [refusal, setRefusal] = useState("");
  // Spoken after a removal, when no clip is left to describe.
  const [removalNotice, setRemovalNotice] = useState("");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  // Resolved on every render, so a set deleted while it is pending shows at once.
  const pending = pendingAnalysis ? resolveLinkedSet(data, pendingAnalysis.link, pendingAnalysis.exerciseName) : null;
  const suggestedId = pendingAnalysis ? matchingAnalysisExercise(pendingAnalysis.exerciseName)?.id ?? null : null;
  const [choice, setChoice] = useState({ request: pendingAnalysis, id: suggestedId });
  // A new row request must not reuse an earlier custom-name mapping.
  if (choice.request !== pendingAnalysis) setChoice({ request: pendingAnalysis, id: suggestedId });
  const pendingChoice = choice.request === pendingAnalysis ? choice.id : suggestedId;

  // The pending link is checked again at admission; admission is synchronous, so
  // the data cannot change between this check and the store creating the clip.
  const admit = (file: File) => {
    setRefusal("");
    setRemovalNotice("");
    if (!pendingAnalysis) return startClip(file);
    if (!available || !resolveLinkedSet(data, pendingAnalysis.link, pendingAnalysis.exerciseName)) {
      onClearPending?.();
      setRefusal("That set is no longer available or its exercise name changed, so the video was not opened. Choose a set again, or choose a video to analyze it without a link.");
      return null;
    }
    if (!pendingChoice) { setRefusal('Choose a matching catalog exercise before linking the video.'); return null; }
    const issue = startClip(file, { ...pendingAnalysis, analysisExerciseId: pendingChoice });
    if (!issue) onClearPending?.();
    return issue;
  };

  // A pending request never relabels a clip already open for another set.
  const selectedId = pendingAnalysis && clips.length === 0 ? pendingChoice : exerciseId;
  const selected = selectedId ? analysisExercise(selectedId) : null;
  const exerciseName = selected?.name ?? 'Choose an exercise';
  const accent = '#da9b62';
  const linked = clips.some(c => c.link);
  const pickerLocked = linked || (!!pendingAnalysis && (clips.length > 0 || suggestedId !== null));
  const terms = search.toLowerCase().trim().split(/[\s_-]+/).filter(Boolean);
  const matches = ANALYSIS_EXERCISES.filter(e => terms.every(term => `${e.name} ${e.id} ${e.group}`.toLowerCase().includes(term)));
  // Filtering must never silently clear a chosen exercise or a pending mapping.
  const choices = ANALYSIS_EXERCISES.filter(e => matches.includes(e) || e.id === selectedId);
  const selectionOutsideSearch = selected !== null && !matches.includes(selected);
  const admissionBlocked = clips.length > 0 || processingState !== "idle" || (!!pendingAnalysis && (!pendingChoice || !available));
  const releasing = clips.length === 0 && processingState === "cancelling";
  const addHeadingRef = useRef<HTMLHeadingElement>(null);
  const confirmLeave = useConfirmLeave();

  // The removed clip's section unmounts after its exit animation, taking the
  // focused remove button with it; move keyboard focus somewhere that remains.
  const handleRemove = (id: string) => {
    // Unsaved rep labels belong to this clip and end with it.
    if (!confirmLeave()) return;
    const processing = clips.some((c) => c.id === id && c.status === "processing");
    setRemovalNotice(processing ? "Processing cancelled. The clip was removed." : "The clip was removed.");
    removeClip(id);
    addHeadingRef.current?.focus();
  };

  return (
    // "user" makes every animation below, including the video stage, follow the system reduce-motion setting.
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-full">

      <div className="space-y-6">
        <Hero />

        <Section
          step={1}
          title="Add your exercise video"
          subtitle="Choose an exercise for filming advice and its main joint angle, then add one MP4."
          headingRef={addHeadingRef}
        >
          <div className="mb-3 flex flex-wrap gap-2">
            <span
              className="chip text-xs font-semibold"
              style={{ background: `${accent}1f`, color: 'rgb(var(--pink-text-rgb))' }}
            >
              {exerciseName}
            </span>
            <span
              className="chip text-xs font-semibold"
              style={{ background: `${accent}1f`, color: 'rgb(var(--pink-text-rgb))' }}
            >
              Unvalidated
            </span>
          </div>
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm text-slate-300">
              <span className="mb-1 block">Search exercises</span>
              <input ref={searchRef} type="search" aria-label="Search analysis exercises" value={search} disabled={pickerLocked}
                onChange={e => setSearch(e.target.value)} placeholder="Name or muscle group" maxLength={100}
                className="w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60" />
            </label>
            {search && <button type="button" aria-label="Clear exercise search" className="btn-ghost" disabled={pickerLocked}
              onClick={() => { setSearch(""); searchRef.current?.focus(); }}>Clear</button>}
          </div>
          {search.trim() && <p role="status" className="mb-2 text-xs text-slate-400">
            {matches.length ? `${matches.length} matching exercises.` : 'No matching exercises. Try another name or clear the search.'}
            {selectionOutsideSearch && ' Current selection is kept in the list.'}
          </p>}
          <label className="mb-4 block text-sm text-slate-300">
            <span className="mb-1 block">Exercise for this analysis</span>
            <select aria-label="Analysis exercise" value={selected?.id ?? ''} disabled={pickerLocked}
              onChange={e => pendingAnalysis ? setChoice({ request: pendingAnalysis, id: e.target.value || null }) : setExercise(e.target.value || null)}
              className="w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
              <option value="">Choose an exercise</option>
              {ANALYSIS_GROUPS.filter(group => choices.some(e => e.group === group)).map(group => <optgroup key={group} label={group[0].toUpperCase() + group.slice(1)}>
                {choices.filter(e => e.group === group).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </optgroup>)}
            </select>
          </label>
          {linked && <p className="mb-3 text-xs text-slate-400">The analysis exercise stays fixed while this video is linked to a logged set.</p>}
          {pendingAnalysis && !suggestedId && <p className="mb-3 text-sm text-slate-300">Choose a catalog exercise only if it matches your logged exercise. The app does not guess from custom names. If none matches, analyze without linking.</p>}
          {pendingAnalysis && (pending ? (
            <div role="status" className="mb-4 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-slate-200">
              <p>{describeSet("For your logged", pending)}</p>
              {clips.length > 0 && <p className="mt-2 text-warn">Remove the open video to analyze set {pending.setNumber} of {pending.exercise.name}.</p>}
              <button type="button" className="mt-2 underline underline-offset-4" onClick={onClearPending}>Analyze without linking</button>
            </div>
          ) : (
            <div role="alert" className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
              <p>That set is no longer available or its exercise name changed. Choose a set again, or analyze without linking.</p>
              <button type="button" className="mt-2 underline underline-offset-4" onClick={onClearPending}>Analyze without linking</button>
            </div>
          ))}
          {refusal && <div role="alert" className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">{refusal}</div>}
          {(pendingAnalysis || clips.some((c) => c.link)) && <p className="mb-4 text-xs text-slate-500">{SESSION_NOTE}</p>}
          <RecordingGuide exercise={selected} />
          <ClipDropzone
            onSelect={admit}
            disabled={admissionBlocked}
            disabledMessage={releasing ? "Releasing the previous clip\u2026" : pendingAnalysis && !pendingChoice ? "Choose a matching analysis exercise first" : pendingAnalysis && !available ? "Reload workouts before linking a video" : undefined}
          />
        </Section>

        <AnimatePresence>
          {clips.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <Section
                step={2}
                title="Pose overlay"
                subtitle="Estimated landmarks drawn over your video during playback. Remove the clip to cancel or start over."
              >
                <div className="space-y-6">
                  {clips.map((clip) => (
                    <motion.div
                      key={clip.id}
                      // Position only: animating size squashes the video card while it grows.
                      layout="position"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="chip text-xs font-semibold"
                            style={{
                              background: `${accent}1f`,
                              color: 'rgb(var(--pink-text-rgb))',
                            }}
                          >
                            {exerciseName} &middot; Unvalidated
                          </span>
                          <span className="max-w-[40vw] truncate text-xs text-slate-500">
                            {clip.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemove(clip.id)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/5 text-slate-400 transition-colors hover:bg-danger/15 hover:text-danger"
                          aria-label={
                            clip.status === "processing"
                              ? "Cancel processing and remove clip"
                              : "Remove clip"
                          }
                        >
                          <TrashIcon width={16} />
                        </button>
                      </div>
                      <ClipLink clip={clip} data={data} available={available} onBackToSet={onBackToSet} />
                      <VideoStage
                        clip={clip}
                        exercise={selected}
                        accent={accent}
                        retainMedia={retainClipMedia}
                      />
                    </motion.div>
                  ))}
                </div>
              </Section>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p role="status" aria-live="polite" data-processing-announcement className="sr-only">
        {processingAnnouncement(clips[0], removalNotice)}
      </p>
    </div>
    </MotionConfig>
  );
}

/**
 * The one live region for processing. The visible ring changes on every sampled
 * frame, about 120 times for a clip at the length limit, and speaking each change
 * would bury everything else; quarter steps give at most three progress updates
 * whatever the clip's length, without a timer to release. The progress bar still
 * reports the exact value when a screen reader user moves to it. Completion is
 * worded the same with and without poses, so blind labeling learns nothing from
 * it; a failure is left to the error layer's alert.
 */
function processingAnnouncement(clip: Clip | undefined, removalNotice: string): string {
  if (!clip) return removalNotice;
  if (clip.status === "processing") {
    const fraction = clip.progress?.fraction ?? 0;
    const quarter = Number.isFinite(fraction) ? Math.min(75, Math.floor(fraction * 4) * 25) : 0;
    return quarter > 0 ? `Estimating pose: ${quarter}% done.` : "Estimating pose.";
  }
  if (clip.status === "ready" || clip.status === "no-pose") return "Pose estimation finished.";
  return "";
}

function ClipLink({ clip, data, available, onBackToSet }: {
  clip: { link?: SetLink; linkedExerciseName?: string; linkRemoved?: true };
  data: WorkoutData;
  available: boolean;
  onBackToSet?: (link: SetLink) => void;
}) {
  if (clip.linkRemoved) {
    return <p role="status" className="mb-3 text-sm text-warn">The linked set was removed or its exercise name changed, so this video is no longer linked.</p>;
  }
  const found = clip.link ? resolveLinkedSet(data, clip.link, clip.linkedExerciseName) : null;
  if (!clip.link || !found) return null;
  const link = clip.link;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-slate-300">
      <p className="min-w-0 flex-1">{describeSet("Linked to your logged", found)}</p>
      <button type="button" className="btn-ghost" disabled={!available} onClick={() => onBackToSet?.(link)}>Back to set</button>
    </div>
  );
}

function Hero() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="mb-8 mt-2"
    >
      <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
        See your exercise pose,
        <br />
        <span className="text-gradient">sample by sample.</span>
      </h1>
      <p className="mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
        Choose a video of one exercise set. GymBro AI
        estimates body landmarks in sampled frames and draws them over playback.
        It does not count reps, track the bar, or judge your technique. The video
        is processed on this device and is not uploaded.
      </p>
    </motion.div>
  );
}

function RecordingGuide({ exercise }: { exercise: AnalysisExercise | null }) {
  return (
    <div className="mb-4 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
      <div className="mb-1.5 font-semibold text-white">For the clearest overlay</div>
      <p className="mb-2">{exercise ? `Recommended camera: ${exercise.view} view. This is unvalidated filming advice; the app does not verify the view.` : 'Choose an exercise to see its recommended camera view.'}</p>
      {exercise?.note && <p className="mb-2">{exercise.note}</p>}
      <ul role="list" className="list-disc space-y-1 pl-5 text-slate-400">
        <li>Keep the camera steady.</li>
        <li>Keep your whole body, including hands and feet, in frame for the whole set.</li>
        <li>
          If using a bar, keep its path in frame so you can review it yourself; GymBro AI
          does not track the bar.
        </li>
        <li>
          Have only one lifter in view where possible; other people, such as a
          spotter, can confuse the pose estimate.
        </li>
        <li>Use even, adequate light.</li>
      </ul>
      <p className="mt-2 text-xs text-slate-500">
        Landmarks are estimates. They can be missing or wrong where body parts are
        hidden, and a clear overlay is not a judgment of your form.
      </p>
    </div>
  );
}

function Section({
  step,
  title,
  subtitle,
  headingRef,
  children,
}: {
  step: number;
  title: string;
  subtitle: string;
  /** Lets the page move keyboard focus to this heading. */
  headingRef?: React.Ref<HTMLHeadingElement>;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-10">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 font-mono text-xs font-bold text-accent">
          {step}
        </span>
        <div>
          <h2
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className="text-lg font-bold text-white focus:outline-none"
          >
            {title}
          </h2>
          <p className="text-sm text-slate-400">{subtitle}</p>
        </div>
      </div>
      <div className="pl-0 sm:pl-10">{children}</div>
    </section>
  );
}
