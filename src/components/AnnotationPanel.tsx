import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useIsPresent } from "framer-motion";
import type { PoseResult } from "@/types";
import {
  MARK_EVENTS,
  checkMarks,
  marksToCsv,
  sortMarks,
  type AnnotationMeta,
  type Mark,
  type MarkEvent,
} from "@/core/annotationMarks";
import { APP_NAME } from "@/core/names";
import { poseResultToTrace, traceToText } from "@/core/poseTraceExport";
import { fingerprintVideo } from "@/core/videoFingerprint";
import { plainNumber } from "@/core/weightDisplay";
import { isShareCancel, saveStudyFile, saveStudyFiles, type StudyFile } from "@/mobile/workoutBackupExport";
import { useUnsavedChanges } from "./unsavedChanges";
import { useDroppedInput } from "./useDroppedInput";

/** Labels for the accuracy study (D-063). Marks live only in this component, so
 * they end with the clip or a reload; files leave the device only when the user
 * saves them. The panel never shows or computes analysis results. */
interface AnnotationPanelProps {
  /** Hidden but kept (with its marks) while closed; shortcuts work only when open. */
  open: boolean;
  exerciseId?: string | null;
  /** Reads the video's own clock when a mark is placed; React time state lags playback. */
  getTime: () => number;
  /** Clip length the labels cover; the pose result's duration when one exists. */
  duration: number;
  /** Present when pose processing finished; needed only to save the pose data. */
  pose?: PoseResult;
  onSeek: (time: number) => void;
  /** Whether the pose overlay and angle chart are currently shown. */
  modelVisible: boolean;
  onShowModel: () => void;
  onHideModel: () => void;
  save?: typeof saveStudyFile;
  saveAll?: typeof saveStudyFiles;
  /** The clip's selected file; its fingerprint suggests the recording ID. */
  videoFile?: Blob;
  fingerprint?: (file: Blob, signal: AbortSignal) => Promise<string>;
}

const RECORDING_ID = /^[A-Za-z0-9._-]{1,80}$/;
const DROPPED_TIME = "A typed character was not accepted, so this time may be wrong. Select the time and retype it with a point for decimals, or delete it.";
const FILLED_HINT = "Filled from the video file, so the same copied video gets the same ID on every phone. You can change it.";
const SHORTCUTS: Record<string, MarkEvent | "hidden"> = { s: "rep_start", b: "bottom", n: "bottom_unobservable", e: "rep_end", h: "hidden" };
const BUTTONS: Array<{ key: string; event: MarkEvent | "hidden"; label: string }> = [
  { key: "S", event: "rep_start", label: MARK_EVENTS.rep_start.label },
  { key: "B", event: "bottom", label: MARK_EVENTS.bottom.label },
  { key: "N", event: "bottom_unobservable", label: MARK_EVENTS.bottom_unobservable.label },
  { key: "E", event: "rep_end", label: MARK_EVENTS.rep_end.label },
  { key: "H", event: "hidden", label: "" },
];
// The first-run intro sets aria-modal; an open Radix sheet marks itself with data-state.
const OPEN_MODAL = '[aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
// Placeholder details let the marks be checked live before the details are typed.
const DRAFT_META: AnnotationMeta = { recordingId: "draft", annotatorId: "draft", rubricVersion: "draft", consentRef: "draft", blind: true, modelAssisted: false };

export function AnnotationPanel({ exerciseId = null, open, getTime, duration, pose, onSeek, modelVisible, onShowModel, onHideModel, save = saveStudyFile, saveAll = saveStudyFiles, videoFile, fingerprint = fingerprintVideo }: AnnotationPanelProps) {
  const [marks, setMarks] = useState<Mark[]>([]);
  const [recordingId, setRecordingIdState] = useState("");
  // The ID suggested from the video file; the hint shows only while it is unedited.
  const [filledId, setFilledId] = useState<string | null>(null);
  const recordingIdTouched = useRef(false);
  const setRecordingId = (value: string) => {
    recordingIdTouched.current = true;
    setRecordingIdState(value);
  };
  // Computed once per clip (the panel remounts per clip) after the panel first opens.
  // Closing the panel keeps it running; unmounting cancels it, and StrictMode's
  // replay cancels and restarts it, so a result is applied at most once.
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const fingerprintDone = useRef(false);
  useEffect(() => {
    if (!opened || !videoFile || fingerprintDone.current) return;
    const controller = new AbortController();
    // A failed read just leaves the field for the annotator to fill, as before.
    fingerprint(videoFile, controller.signal).then((id) => {
      if (controller.signal.aborted) return;
      fingerprintDone.current = true;
      if (recordingIdTouched.current || !RECORDING_ID.test(id)) return;
      setRecordingIdState(id);
      setFilledId(id);
    }, () => {
      if (!controller.signal.aborted) fingerprintDone.current = true;
    });
    return () => controller.abort();
  }, [opened, videoFile, fingerprint]);
  const [annotatorId, setAnnotatorId] = useState("");
  const [rubricVersion, setRubricVersion] = useState("draft-exercise-reps-0");
  const [consentRef, setConsentRef] = useState("");
  const [independent, setIndependent] = useState(false);
  const [sawOverlayBefore, setSawOverlayBefore] = useState<"" | "yes" | "no">("");
  const [revealedDuringLabeling, setRevealedDuringLabeling] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Off by default: pose data is saved on one phone only (PILOT_GUIDE.md), never persisted.
  const [includePose, setIncludePose] = useState(false);
  // The marks as last saved; differing marks count as unsaved work for the app's leave guard.
  const [savedSignature, setSavedSignature] = useState("[]");
  const nextId = useRef(1);
  const [edit, setEdit] = useState<{ id: string; time: string } | null>(null);
  const [editError, setEditError] = useState("");
  const editInput = useRef<HTMLInputElement | null>(null);
  const editReturn = useRef<HTMLButtonElement | null>(null);
  const editErrorId = useId();
  const droppedId = useId();
  // A number field drops a comma it cannot read, so a typed 1,5 s becomes 15 s and passes the clip length check.
  const dropped = useDroppedInput();
  const timeDropped = dropped.flagged("time");
  const watchTime = dropped.watch("time");
  // Stable, so a re-render never detaches the watcher while a keystroke awaits its input event.
  const timeRef = useCallback((element: HTMLInputElement | null) => { editInput.current = element; watchTime(element); }, [watchTime]);
  const startEdit = (id: string, time: number) => {
    // The app fills the field in, which replaces whatever an earlier edit dropped.
    dropped.clear("time");
    setEdit({ id, time: plainNumber(time) });
    setEditError("");
  };
  const editingId = edit?.id;
  useEffect(() => {
    if (!open) return;
    if (editingId) editInput.current?.focus();
    else if (editReturn.current) {
      if (editReturn.current.isConnected) editReturn.current.focus();
      editReturn.current = null;
    }
  }, [editingId, open]);

  // Seeing the model's pose output while labeling makes the label model-assisted.
  // Adjusted during render (guarded) so it is never missed between renders.
  if (modelVisible && !revealedDuringLabeling) setRevealedDuringLabeling(true);

  const sorted = useMemo(() => sortMarks(marks), [marks]);
  const openHidden = useMemo(() => {
    let open = false;
    for (const m of sorted) {
      if (m.event === "unknown_start") open = true;
      else if (m.event === "unknown_end") open = false;
    }
    return open;
  }, [sorted]);
  const markCheck = useMemo(() => (duration > 0 ? checkMarks(sorted, duration, DRAFT_META) : null), [sorted, duration]);
  const markIssues = markCheck && !markCheck.ok ? markCheck.issues : [];
  const signature = useMemo(() => JSON.stringify(sorted.map((m) => [m.time, m.event, m.note ?? null])), [sorted]);
  const editedMark = edit && marks.find(m => m.id === edit.id);
  const draftChanged = edit !== null && (!editedMark || edit.time !== plainNumber(editedMark.time));
  // A removed clip's player stays on screen for its exit animation, but its marks
  // were discarded with the clip (Remove asks first), so they stop counting at
  // once; otherwise a quick tab change would ask about them a second time.
  const present = useIsPresent();
  useUnsavedChanges(present && ((marks.length > 0 && signature !== savedSignature) || draftChanged));

  const addMark = useCallback((choice: MarkEvent | "hidden") => {
    const event: MarkEvent = choice === "hidden" ? (openHidden ? "unknown_end" : "unknown_start") : choice;
    // Rounded down so a mark at the very end never lands after the clip.
    const at = Math.floor(Math.min(Math.max(getTime(), 0), duration) * 1000) / 1000;
    const mark: Mark = { id: `m${nextId.current++}`, time: at, event };
    setMarks((list) => [...list, mark]);
    setStatus(`${MARK_EVENTS[event].label} marked at ${fmt(at)}.`);
    setError("");
  }, [getTime, duration, openHidden]);

  // Re-subscribes only when the mark handler changes (clip length or an open hidden stretch).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT" ||
        (target.tagName === "INPUT" && (target as HTMLInputElement).type !== "range"))) return;
      // A sheet such as Settings or the first-run intro covers the player, so no key marks the
      // video behind it. A tap on the intro's backdrop or text leaves focus on <body>, so an
      // open modal anywhere counts, not only one holding the key's target.
      if (target?.closest?.('[role="dialog"], [role="alertdialog"]') || document.querySelector(OPEN_MODAL)) return;
      const choice = SHORTCUTS[e.key.toLowerCase()];
      if (!choice) return;
      e.preventDefault();
      addMark(choice);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, addMark]);

  const removeMark = (id: string) => {
    if (edit?.id === id) setEdit(null);
    setMarks((list) => list.filter((m) => m.id !== id));
    setStatus("Mark removed.");
  };
  const undo = () => {
    if (edit?.id === marks.at(-1)?.id) setEdit(null);
    setMarks((list) => list.slice(0, -1));
    setStatus("Last mark removed.");
  };

  const saveTime = () => {
    if (!edit) return;
    if (dropped.blocked("time")) {
      setEditError("Time not saved. Retype the time first.");
      editInput.current?.focus();
      return;
    }
    const value = Number(edit.time);
    if (!edit.time.trim() || !Number.isFinite(value) || !Number.isFinite(duration) || duration <= 0 || value < 0 || value > duration) {
      setEditError(`Enter a time from 0 to ${duration} seconds.`);
      editInput.current?.focus();
      return;
    }
    setMarks(list => list.map(m => m.id === edit.id ? { ...m, time: value } : m));
    setEdit(null);
    setEditError("");
    setError("");
    setStatus(`Mark time changed to ${fmt(value)}.`);
  };

  const detailIssues: string[] = [];
  if (!RECORDING_ID.test(recordingId)) detailIssues.push("Recording ID: use 1–80 letters, digits, dots, dashes or underscores.");
  if (!RECORDING_ID.test(annotatorId)) detailIssues.push("Annotator nickname: use 1–80 letters, digits, dots, dashes or underscores; no real names.");
  if (!rubricVersion.trim()) detailIssues.push("Rubric version is required.");
  if (!consentRef.trim()) detailIssues.push("Consent reference is required (for example \"self\" for your own video).");
  if (!sawOverlayBefore) detailIssues.push("Say whether you watched the pose overlay before labeling.");
  const modelAssisted = revealedDuringLabeling || sawOverlayBefore === "yes";

  const run = async (what: string, task: () => Promise<"download" | "share">, onSaved?: () => void) => {
    if (busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const how = await task();
      onSaved?.();
      setStatus(how === "share" ? `${what} handed to the share sheet.` : `${what} saved to your downloads.`);
    } catch (e) {
      // Dismissing the share sheet is a choice, not a failure; the marks stay unsaved.
      if (isShareCancel(e)) setStatus("Share sheet closed; the files may not have been saved.");
      else setError(e instanceof Error ? e.message : `${what} could not be saved.`);
    } finally {
      setBusy(false);
    }
  };

  const labelsReady = () => {
    if (edit) { setError("Save or cancel the time edit before exporting labels."); return null; }
    if (detailIssues.length) { setError(detailIssues.join(" ")); return null; }
    const meta: AnnotationMeta = { recordingId, annotatorId, rubricVersion: rubricVersion.trim(), consentRef: consentRef.trim(), blind: independent, modelAssisted };
    const result = checkMarks(sorted, duration, meta);
    if (!result.ok) { setError(`Fix the marks first: ${result.issues.map((i) => i.message).join(" ")}`); return null; }
    return { annotation: result.annotation, meta };
  };
  const markSaved = () => setSavedSignature(signature);

  type Ready = NonNullable<ReturnType<typeof labelsReady>>;
  const labelsFile = (ready: Ready): StudyFile =>
    ({ text: `${JSON.stringify(ready.annotation, null, 2)}\n`, filename: `${recordingId}.annotation.json`, format: "json" });
  const csvFile = (ready: Ready): StudyFile =>
    ({ text: marksToCsv(sorted, duration, ready.meta, exerciseId), filename: `${recordingId}.marks.csv`, format: "csv" });
  const poseFile = (result: PoseResult): StudyFile =>
    ({ text: traceToText(poseResultToTrace(result, { recordingId, consentRef: consentRef.trim() })), filename: `${recordingId}.pose-trace.json`, format: "json" });
  const saveOne = (file: StudyFile) => save(file.text, file.filename, file.format);

  const saveLabels = () => {
    const ready = labelsReady();
    if (ready) void run("Labels", () => saveOne(labelsFile(ready)), markSaved);
  };
  const saveCsv = () => {
    const ready = labelsReady();
    if (ready) void run("Marks CSV", () => saveOne(csvFile(ready)), markSaved);
  };
  const savePose = () => {
    if (!pose) return;
    const poseIssues = detailIssues.filter((i) => i.startsWith("Recording ID") || i.startsWith("Consent reference"));
    if (poseIssues.length) { setError(poseIssues.join(" ")); return; }
    void run("Pose data", () => saveOne(poseFile(pose)));
  };
  const saveEverything = () => {
    const ready = labelsReady();
    if (!ready) return;
    const files = [labelsFile(ready), csvFile(ready)];
    if (includePose && pose) files.push(poseFile(pose));
    void run(files.length === 3 ? "Labels, marks and pose data" : "Labels and marks", () => saveAll(files), markSaved);
  };

  return (
    <section hidden={!open} aria-labelledby="label-reps-heading" className="border-t border-white/5 px-4 py-4 text-sm text-slate-300">
      <h3 id="label-reps-heading" className="font-semibold text-white">Label reps for the accuracy study</h3>
      {/* Mark buttons come first so a phone shows them together with the paused video. */}
      <div role="group" aria-label="Add a mark at the current video time" className="mt-2 flex flex-wrap gap-2">
        {BUTTONS.map((b) => (
          <button key={b.key} type="button" className="btn-ghost min-h-11" aria-keyshortcuts={b.key} disabled={!(duration > 0)}
            onClick={() => addMark(b.event)}>
            {b.event === "hidden" ? MARK_EVENTS[openHidden ? "unknown_end" : "unknown_start"].label : b.label} <kbd className="ml-1 text-xs text-slate-500">{b.key}</kbd>
          </button>
        ))}
        <button type="button" className="btn-ghost min-h-11" onClick={undo} disabled={marks.length === 0}>Undo last mark</button>
      </div>

      <p role="status" aria-live="polite" className="mt-2 min-h-[1.25rem] text-slate-300">{status}</p>

      <p className="mt-1 text-slate-400">
        Mark when each rep starts, reaches the turnaround (the bottom mark) and returns to the start position. These are your labels,
        not an analysis by {APP_NAME}. They stay on this screen until you save them; leaving the screen, removing the clip or reloading asks first.
      </p>

      {/* Text, not a box: this panel already sits inside the player's panel (DESIGN.md). */}
      <div className="mt-3">
        {modelVisible ? (
          <p>The pose overlay and angle chart are visible, so these labels will be saved as model-assisted.{" "}
            <button type="button" className="inline-flex min-h-11 min-w-11 items-center text-left underline underline-offset-4" onClick={onHideModel}>Hide them</button></p>
        ) : (
          <p>The pose overlay and angle chart are hidden so your labels come from the video alone.{" "}
            <button type="button" className="inline-flex min-h-11 min-w-11 items-center text-left underline underline-offset-4" onClick={onShowModel}>Show them (marks the labels as model-assisted)</button></p>
        )}
        {revealedDuringLabeling && !modelVisible && <p className="mt-1 text-warn">The overlay was shown while labeling, so these labels are saved as model-assisted.</p>}
        <p className="mt-1 text-xs text-slate-500">Closing this panel keeps your marks but shows the overlay again, which also counts as model-assisted.</p>
      </div>
      <p className="mt-1 text-xs text-slate-500">Pause on the exact moment, then press the button or its key. Use H (“Can’t label from here”, then “Can label again”) for stretches where the movement cannot be seen.</p>

      {sorted.length > 0 && (
        <ol role="list" aria-label="Marks in time order" className="mt-2 space-y-1">
          {sorted.map((m) => {
            const issue = markIssues.find((i) => i.markId === m.id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <button type="button" className="inline-flex min-h-11 min-w-11 items-center font-mono tabular-nums underline underline-offset-4" onClick={() => onSeek(m.time)}
                  aria-label={`Go to ${MARK_EVENTS[m.event].label} at ${fmt(m.time)}`}>{fmt(m.time)}</button>
                <span>{MARK_EVENTS[m.event].label}</span>
                {issue && <span className="text-warn">Problem: {issue.message}</span>}
                <button type="button" className="inline-flex min-h-11 min-w-11 items-center px-1 text-xs text-slate-400 underline underline-offset-4" onClick={() => removeMark(m.id)}
                  aria-label={`Remove ${MARK_EVENTS[m.event].label} at ${fmt(m.time)}`}>Remove</button>
                <button type="button" className="inline-flex min-h-11 min-w-11 items-center px-1 text-xs text-slate-300 underline underline-offset-4" disabled={busy || edit !== null}
                  onClick={e => { editReturn.current = e.currentTarget; startEdit(m.id, m.time); }}
                  aria-label={`Edit time of ${MARK_EVENTS[m.event].label} at ${fmt(m.time)}`}>Edit time</button>
                {edit?.id === m.id && <form noValidate aria-label={`Edit ${MARK_EVENTS[m.event].label} time`}
                  className="flex w-full flex-wrap items-end gap-2 rounded-lg border border-white/15 p-3"
                  onSubmit={e => { e.preventDefault(); saveTime(); }}>
                  <label className="flex min-w-0 flex-col gap-1">
                    <span>Mark time (seconds)</span>
                    <input ref={timeRef} aria-label="Mark time (seconds)" type="number" inputMode="decimal" step="any" min={0} max={duration}
                      value={edit.time} aria-invalid={!!editError || timeDropped}
                      aria-describedby={[timeDropped && droppedId, editError && editErrorId].filter(Boolean).join(" ") || undefined}
                      onChange={e => { setEdit({ ...edit, time: e.target.value }); setEditError(""); }}
                      className="min-h-11 w-36 rounded-lg border border-white/15 bg-ink-950 px-2 py-2 text-white" />
                  </label>
                  <button type="submit" className="btn-ghost min-h-11">Save time</button>
                  <button type="button" className="btn-ghost min-h-11" onClick={() => { setEdit(null); setEditError(""); }}>Cancel edit</button>
                  {timeDropped && <p id={droppedId} role="alert" className="w-full text-warn">{DROPPED_TIME}</p>}
                  {editError && <p id={editErrorId} role="alert" className="w-full text-warn">{editError}</p>}
                </form>}
              </li>
            );
          })}
        </ol>
      )}
      {markIssues.filter((i) => i.markId === null).map((i) => <p key={i.message} className="mt-1 text-warn">Problem: {i.message}</p>)}

      <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 font-semibold text-white">Details saved with the labels</legend>
        <Field label="Recording ID" value={recordingId} onChange={setRecordingId}
          hint={filledId !== null && recordingId === filledId ? FILLED_HINT : "For example p01-exercise-1. No names."} />
        <Field label="Annotator nickname" value={annotatorId} onChange={setAnnotatorId} hint="Pseudonym only, for example annotator-a." />
        <Field label="Rubric version" value={rubricVersion} onChange={setRubricVersion} hint="The labeling guide you followed." />
        <Field label="Consent reference" value={consentRef} onChange={setConsentRef} hint="Where the filmed person's consent is recorded, or self." />
        <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
          <input type="checkbox" checked={independent} onChange={(e) => setIndependent(e.target.checked)} className="h-5 w-5 shrink-0" />
          <span>I have not seen anyone else's labels for this video.</span>
        </label>
        <div role="radiogroup" aria-label="Did you see the pose overlay, angle chart or squat count for this video before labeling?" className="sm:col-span-2">
          <p>Did you see the pose overlay, angle chart or squat count for this video before labeling?</p>
          <label className={CHOICE}><input type="radio" name="saw-overlay" checked={sawOverlayBefore === "yes"} onChange={() => setSawOverlayBefore("yes")} className="h-5 w-5" /> Yes</label>
          <label className={CHOICE}><input type="radio" name="saw-overlay" checked={sawOverlayBefore === "no"} onChange={() => setSawOverlayBefore("no")} className="h-5 w-5" /> No</label>
        </div>
      </fieldset>

      <p className="mt-3 text-xs text-slate-500">
        Pose data describes how a person's body moves. Save it only for someone who agreed, keep it private (for the
        study, in the ignored ml/private folder) and do not post it. Saving is a download or share on this device;
        nothing is uploaded.
      </p>
      {edit && <p className="mt-2 text-xs text-slate-400">Save or cancel the time edit before exporting labels.</p>}
      {pose && (
        <label className="mt-2 flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={includePose} onChange={(e) => setIncludePose(e.target.checked)} className="h-5 w-5 shrink-0" />
          <span>Include pose data (save it on one phone only)</span>
        </label>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost min-h-11 font-semibold" disabled={busy || edit !== null} onClick={saveEverything}>Save all files</button>
        <button type="button" className="btn-ghost min-h-11" disabled={busy || edit !== null} onClick={saveLabels}>Save labels (JSON)</button>
        <button type="button" className="btn-ghost min-h-11" disabled={busy || edit !== null} onClick={saveCsv}>Save marks (CSV)</button>
        {pose && <button type="button" className="btn-ghost min-h-11" disabled={busy} onClick={savePose}>Save pose data (JSON)</button>}
      </div>
      {error && <p role="alert" className="mt-2 text-warn">{error}</p>}
    </section>
  );
}

// The whole label is the tap target, so a small native radio still gets a finger-sized area.
const CHOICE = "mr-2 inline-flex min-h-11 min-w-11 items-center gap-2 pr-3";

function Field({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} maxLength={120}
        className="min-h-11 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-white" autoComplete="off" spellCheck={false} />
      <span className="text-xs text-slate-500">{hint}</span>
    </label>
  );
}

function fmt(s: number): string {
  return `${s.toFixed(2)} s`;
}
