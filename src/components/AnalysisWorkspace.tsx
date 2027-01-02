import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useSessionStore, type SessionStore } from "@/store/useSessionStore";
import { resolveLinkedSet, matchingAnalysisExercise, type ResolvedSet } from "@/core/setLinks";
import { emptyWorkoutData } from "@/core/workouts";
import type { Clip, SetLink, SetAnalysisRequest } from "@/types";
import type { WorkoutData } from "@/types/workout";
import { ANALYSIS_EXERCISES, ANALYSIS_GROUPS, analysisExercise, type AnalysisExercise } from "@/core/analysisExercises";
import { recognizeExercise, squatTrace } from "@/core/formCheck";
import { findSquatReps, supportsRepFindings } from "@/core/repFindings";
import { PastSelf } from "@/past/PastSelf";
import { ClipDropzone } from "@/components/ClipDropzone";
import { VideoStage } from "@/components/VideoStage";
import { TrashIcon } from "@/components/icons";
import { LiveStatus } from "@/components/LiveStatus";
import { useConfirmLeave } from "@/components/unsavedChanges";
import { countOf, setAmount } from "@/components/trainingDetailText";
import { APP_NAME } from "@/core/names";
import { formatWeight } from "@/core/weightDisplay";

const SESSION_NOTE =
  "This video and its link last until you reload, close the app, or leave the app while it is still processing. They are not saved.";

/** Logged values are the user's entries, kept visibly apart from pose observations (D-002). */
function describeSet(prefix: string, found: ResolvedSet) {
  const { setNumber, exercise, set, workout } = found;
  return `${prefix} set ${setNumber} of ${exercise.name}: ${setAmount(set)} × ${formatWeight(set.weight, workout.unit, { bodyweight: exercise.bodyweight === true, inSentence: true })} (entered by you, not counted from the video), in ${workout.name}.`;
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
  /** The account whose kept squats are shown. */
  scope?: string;
}

export function AnalysisWorkspace({
  session = useSessionStore,
  data = emptyWorkoutData(),
  available = false,
  pendingAnalysis,
  onClearPending,
  onBackToSet,
  scope = "guest",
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
  // Named from the video only while nobody has chosen; a choice always wins.
  const recognizedId = useMemo(() => clips[0]?.pose ? recognizeExercise(clips[0].pose) : null, [clips]);
  // Someone labeling reps without the model's answers must not see its guess either.
  const [blind, setBlind] = useState(false);
  const recognized = !blind && !selectedId && !pendingAnalysis && recognizedId ? analysisExercise(recognizedId) : null;
  const selected = selectedId ? analysisExercise(selectedId) : recognized;
  const open = clips[0], squatPose = selected && supportsRepFindings(selected) ? open?.pose : undefined;
  const trace = useMemo(() => {
    const found = squatPose && findSquatReps(squatPose);
    return found?.status === "counted" ? squatTrace(squatPose!, found.reps) ?? undefined : undefined;
  }, [squatPose]);
  const openSet = open?.link && available ? resolveLinkedSet(data, open.link, open.linkedExerciseName) : null;
  const figure = data.about?.figure === "woman" ? "female" as const : "male" as const;
  const exerciseName = selected?.name ?? 'Choose an exercise';
  const accent = '#f1ece2';
  const linked = clips.some(c => c.link);
  const pickerLocked = linked || (!!pendingAnalysis && (clips.length > 0 || suggestedId !== null));
  const terms = search.toLowerCase().trim().split(/[\s_-]+/).filter(Boolean);
  const matches = ANALYSIS_EXERCISES.filter(e => terms.every(term => `${e.name} ${e.id} ${e.group}`.toLowerCase().includes(term)));
  // Filtering must never silently clear a chosen exercise or a pending mapping.
  const choices = ANALYSIS_EXERCISES.filter(e => matches.includes(e) || e.id === selected?.id);
  const selectionOutsideSearch = selected !== null && !matches.includes(selected);
  const admissionBlocked = clips.length > 0 || processingState !== "idle" || (!!pendingAnalysis && (!pendingChoice || !available));
  const releasing = clips.length === 0 && processingState === "cancelling";
  const addHeadingRef = useRef<HTMLHeadingElement>(null);
  const confirmLeave = useConfirmLeave();
  const resultRef = useRef<HTMLDivElement>(null);
  const openId = clips[0]?.id;
  // The result appears above the button that was pressed, so bring it into view.
  useEffect(() => { if (openId) resultRef.current?.scrollIntoView?.({ block: 'start' }); }, [openId]);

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

  // A video linked to a set needs its exercise chosen before it can be opened, so only then is that asked first.
  const pickFirst = !!pendingAnalysis && !suggestedId;
  const picker = <>
    {selected && <p className="mb-3 text-sm text-slate-300">{exerciseName} &middot; Unvalidated</p>}
    <div className="mb-3 flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-sm text-slate-300">
        <span className="mb-1 block">Search exercises</span>
        <input ref={searchRef} type="search" value={search} disabled={pickerLocked}
          onChange={e => setSearch(e.target.value)} placeholder="Name or muscle group" maxLength={100}
          className="w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60" />
      </label>
      {search && <button type="button" aria-label="Clear exercise search" className="btn-ghost" disabled={pickerLocked}
        onClick={() => { setSearch(""); searchRef.current?.focus(); }}>Clear</button>}
    </div>
    {/* On the screen before the first letter, so each count is a change a screen reader announces. */}
    <LiveStatus className="mb-2 text-xs text-slate-400" message={!search.trim() ? '' :
      (matches.length ? `${countOf(matches.length, 'matching exercise')}.` :'No matching exercises. Try another name or clear the search.')
      + (selectionOutsideSearch ? ' Current selection is kept in the list.' : '')} />
    <label className="mb-4 block text-sm text-slate-300">
      <span className="mb-1 block">Exercise for this analysis</span>
      <select value={selected?.id ?? ''} disabled={pickerLocked}
        onChange={e => pendingAnalysis ? setChoice({ request: pendingAnalysis, id: e.target.value || null }) : setExercise(e.target.value || null)}
        className="w-full rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
        <option value="">Choose an exercise</option>
        {ANALYSIS_GROUPS.filter(group => choices.some(e => e.group === group)).map(group => <optgroup key={group} label={group[0].toUpperCase() + group.slice(1)}>
          {choices.filter(e => e.group === group).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </optgroup>)}
      </select>
    </label>
    <LiveStatus className="mb-3 text-sm text-slate-300" message={recognized ? `This looks like a ${recognized.id === 'back-squat' ? 'squat' : recognized.name.toLowerCase()}. Choose another exercise if that\u2019s wrong.` : ''} />
    {linked && <p className="mb-3 text-xs text-slate-400">The analysis exercise stays fixed while this video is linked to a logged set.</p>}
    {pendingAnalysis && !suggestedId && <p className="mb-3 text-sm text-slate-300">Choose a catalog exercise only if it matches your logged exercise. The app does not guess from custom names. If none matches, analyze without linking.</p>}
  </>;

  return (
    // "user" makes every animation below, including the video stage, follow the system reduce-motion setting.
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-full">

      <div className="space-y-6">
        <Hero />

        {/* The result leads once there is one; choosing another video or exercise comes after it. */}
        <div ref={resultRef} className="scroll-mt-4">
        <AnimatePresence>
          {clips.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <Section
                title="Your set"
                subtitle="Your joints are estimated and drawn over the video."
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
                      {/* The labels wrap beside the remove button: a truncated file name hid its end at Larger text. */}
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                          <span className="text-sm text-slate-300">
                            {exerciseName} &middot; Unvalidated
                          </span>
                          <span className="min-w-0 text-xs text-slate-500 [overflow-wrap:anywhere]">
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
                        figure={figure}
                        after={squatPose && <PastSelf scope={scope} trace={trace} figure={figure}
                          filmedAt={clip.file instanceof File ? clip.file.lastModified : undefined}
                          load={openSet && openSet.set.weight > 0 ? { weight: openSet.set.weight, unit: openSet.workout.unit } : undefined} />}
                        accent={accent}
                        onBlind={setBlind}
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

        <Section
          ruled={clips.length > 0}
          title="Add your exercise video"
          subtitle="A squat, deadlift or bench press is named for you. For anything else, choose the exercise below."
          headingRef={addHeadingRef}
        >
          {pickFirst && picker}
          {pendingAnalysis && (pending ? (
            // Hairlines set the pending set apart like a ledger row; accent is kept for interactive text (DESIGN.md).
            // Only the notice is live, so its button is not read out as part of it.
            <div className="mb-4 border-y border-white/10 py-3 text-sm text-slate-200">
              <div role="status">
                <p>{describeSet("For your logged", pending)}</p>
                {clips.length > 0 && <p className="mt-2 text-warn">Remove the open video to analyze set {pending.setNumber} of {pending.exercise.name}.</p>}
              </div>
              <button type="button" className="mt-2 underline underline-offset-4" onClick={onClearPending}>Analyze without linking</button>
            </div>
          ) : (
            <div className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
              <p role="alert">That set is no longer available or its exercise name changed. Choose a set again, or analyze without linking.</p>
              <button type="button" className="mt-2 underline underline-offset-4" onClick={onClearPending}>Analyze without linking</button>
            </div>
          ))}
          {refusal && <div role="alert" className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">{refusal}</div>}
          {(pendingAnalysis || clips.some((c) => c.link)) && <p className="mb-4 text-xs text-slate-500">{SESSION_NOTE}</p>}
          <ClipDropzone
            onSelect={admit}
            disabled={admissionBlocked}
            disabledMessage={releasing ? "Releasing the previous clip\u2026" : pendingAnalysis && !pendingChoice ? "Choose a matching analysis exercise first" : pendingAnalysis && !available ? "Reload workouts before linking a video" : undefined}
          />
          {!pickFirst && <div className="mt-8">{picker}</div>}
          <RecordingGuide exercise={selected} />
        </Section>
        {clips.length === 0 && <PastSelf scope={scope} figure={figure} />}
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
  const found = clip.link ? resolveLinkedSet(data, clip.link, clip.linkedExerciseName) : null;
  const link = clip.link;
  // The removal notice stays beside the video, empty and out of the layout, so a link lost while the video is open is
  // a change a screen reader announces.
  return <>
    <LiveStatus className="mb-3 text-sm text-warn"
      message={clip.linkRemoved ? 'The linked set was removed or its exercise name changed, so this video is no longer linked.' : ''} />
    {link && found && <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-slate-300">
      <p className="min-w-0 flex-1">{describeSet("Linked to your logged", found)}</p>
      <button type="button" className="btn-ghost" disabled={!available} onClick={() => onBackToSet?.(link)}>Back to set</button>
    </div>}
  </>;
}

function Hero() {
  return (
    // No entrance of its own: the shared screen fade already answers opening Analyze (DESIGN.md).
    <div className="mb-8 mt-2">
      <h1 className="text-3xl text-white">
        Check your form
      </h1>
      <p className="mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
        Film one set. {APP_NAME} follows your joints over the video, and replays a
        squat, deadlift or bench press on the 3D body. It doesn’t track the bar or
        judge your technique.
      </p>
    </div>
  );
}

function RecordingGuide({ exercise }: { exercise: AnalysisExercise | null }) {
  return (
    // Advice belongs to this section, so it is a heading and text rather than a box (DESIGN.md).
    <div className="page-guide mb-5 text-sm text-slate-300">
      <h3 className="mb-1.5">For the clearest overlay</h3>
      <p className="mb-2">{exercise ? `Recommended camera: ${exercise.view} view. This is unvalidated filming advice; the app does not verify the view.` : 'Choose an exercise to see its recommended camera view.'}</p>
      {exercise?.note && <p className="mb-2">{exercise.note}</p>}
      <ul role="list" className="list-disc space-y-1 pl-5 text-slate-400">
        <li>Keep the camera steady.</li>
        <li>Keep your whole body, including hands and feet, in frame for the whole set.</li>
        <li>
          If using a bar, keep its path in frame so you can review it yourself;{" "}
          {APP_NAME} does not track the bar.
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
  title,
  subtitle,
  headingRef,
  ruled = false,
  children,
}: {
  title: string;
  subtitle: string;
  /** Lets the page move keyboard focus to this heading. */
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** A hairline above, separating it from the section before (DESIGN.md: rules, not cards). */
  ruled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`mb-10 ${ruled ? "border-t border-white/10 pt-6" : ""}`}>
      <div className="mb-4">
        <h2
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="text-lg focus:outline-none"
        >
          {title}
        </h2>
        <p className="text-sm text-slate-400">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}
