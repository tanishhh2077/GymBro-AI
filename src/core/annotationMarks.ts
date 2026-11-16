/**
 * Repetition labels marked by a person while scrubbing a clip in the app.
 *
 * This is a TypeScript port of the offline mark rules in
 * `ml/gymbro_ml/data/annotation_csv.py`. Marks are human reference labels for
 * feasibility experiments, not model output and not a judgment of form. The
 * output is the `gymbro.annotation` v1 file the offline tools read
 * (`ml/README.md`); `ml/tests/data/test_app_annotation.py` checks that the
 * Python parser accepts what this module writes.
 *
 * Times are seconds on the clip's media timeline. The panel labels the whole
 * clip, so coverage is always [0, duration].
 */

export type MarkEvent =
  | 'rep_start'
  | 'bottom'
  | 'bottom_unobservable'
  | 'rep_end'
  | 'unknown_start'
  | 'unknown_end';

export interface Mark {
  readonly id: string;
  readonly time: number;
  readonly event: MarkEvent;
  /** Kept only on unknown_start, where it becomes the unknown interval's reason. */
  readonly note?: string;
}

export interface AnnotationMeta {
  recordingId: string;
  annotatorId: string;
  rubricVersion: string;
  consentRef: string;
  blind: boolean;
  modelAssisted: boolean;
}

/** markId null = an issue with the whole list, the duration or the metadata. */
export interface MarkIssue {
  markId: string | null;
  message: string;
}

export interface AnnotationJson {
  format: 'gymbro.annotation';
  version: 1;
  recordingId: string;
  annotatorId: string;
  rubricVersion: string;
  provenance: { kind: 'consented-private'; source: string; consentRef: string };
  blind: boolean;
  modelAssisted: boolean;
  coverage: { start: number; end: number };
  repetitions: { start: number; bottom: number | null; end: number }[];
  unknown: ({ start: number; end: number } | { start: number; end: number; reason: string })[];
}

export type MarksCheck = { ok: true; annotation: AnnotationJson } | { ok: false; issues: MarkIssue[] };

export const MARK_EVENTS: Record<MarkEvent, { label: string; description: string }> = {
  rep_start: {
    label: 'Rep start',
    description: 'The bar leaves the top (arms locked out) to begin a repetition.',
  },
  bottom: {
    label: 'Bottom',
    description: 'The bar turns around at the bottom of the current repetition.',
  },
  bottom_unobservable: {
    label: 'Bottom not visible',
    description: 'Use instead of Bottom when you cannot see where the bar turns around.',
  },
  rep_end: {
    label: 'Rep end',
    description: 'The bar is back at the top. Needs a Bottom or Bottom not visible mark first.',
  },
  unknown_start: {
    label: "Can't label from here",
    description: 'Start of a stretch you cannot label (hidden or out of frame). Not inside a repetition. Add a note saying why.',
  },
  unknown_end: {
    label: 'Can label again',
    description: 'End of the stretch you could not label.',
  },
};

export const APP_ANNOTATION_SOURCE = 'GymBro AI app labeling v1';
export const MAX_NOTE_CHARS = 500;

// Python's unicodedata category "Cc": C0 controls, DEL and C1 controls.
function hasControlChar(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

/** Sort by time; equal times keep their given order. Non-finite times go last. */
export function sortMarks(marks: readonly Mark[]): Mark[] {
  const key = (m: Mark) => (Number.isFinite(m.time) ? m.time : Number.POSITIVE_INFINITY);
  return marks
    .map((mark, index) => ({ mark, index }))
    .sort((a, b) => key(a.mark) - key(b.mark) || a.index - b.index)
    .map(({ mark }) => mark);
}

function seconds(t: number): string {
  return `${Number(t.toFixed(3))} s`;
}

/** The note as it will be stored: trimmed, or undefined when empty. */
function cleanNote(note: string | undefined): string | undefined {
  if (typeof note !== 'string') return undefined;
  const trimmed = note.trim();
  return trimmed === '' ? undefined : trimmed;
}

function checkMeta(meta: AnnotationMeta, issues: MarkIssue[]): void {
  const fields: [keyof AnnotationMeta, string][] = [
    ['recordingId', 'recording ID'],
    ['annotatorId', 'annotator ID'],
    ['rubricVersion', 'labeling rubric version'],
    ['consentRef', 'consent record reference'],
  ];
  for (const [key, name] of fields) {
    const value = meta[key];
    if (typeof value !== 'string' || value.trim() === '') {
      issues.push({ markId: null, message: `The ${name} is missing. Fill it in before saving.` });
    }
  }
  if (typeof meta.blind !== 'boolean') issues.push({ markId: null, message: 'Say whether you labeled blind (yes or no).' });
  if (typeof meta.modelAssisted !== 'boolean') {
    issues.push({ markId: null, message: 'Say whether model output was shown while labeling (yes or no).' });
  }
}

/**
 * Check marks against the labeling rules and, when every rule holds, build the
 * annotation file. Collects every issue it can find, each pointing at the mark
 * to fix; an issue about an unfinished repetition or stretch points at the mark
 * that opened it.
 */
export function checkMarks(marks: readonly Mark[], duration: number, meta: AnnotationMeta): MarksCheck {
  const issues: MarkIssue[] = [];
  checkMeta(meta, issues);
  if (!(Number.isFinite(duration) && duration > 0)) {
    issues.push({ markId: null, message: 'The clip length is unknown, so the marks cannot be checked.' });
    return { ok: false, issues };
  }

  const seenIds = new Set<string>();
  const usable: Mark[] = [];
  for (const mark of marks) {
    if (seenIds.has(mark.id)) {
      issues.push({ markId: mark.id, message: 'Two marks share this ID. Delete one and add it again.' });
      continue;
    }
    seenIds.add(mark.id);
    if (!Object.prototype.hasOwnProperty.call(MARK_EVENTS, mark.event)) {
      issues.push({ markId: mark.id, message: `“${String(mark.event)}” is not a mark type this panel knows.` });
      continue;
    }
    if (!Number.isFinite(mark.time) || mark.time < 0 || mark.time > duration) {
      issues.push({ markId: mark.id, message: `This mark's time is outside the clip (0 to ${seconds(duration)}).` });
      continue;
    }
    const note = cleanNote(mark.note);
    if (note !== undefined) {
      if (mark.event !== 'unknown_start') {
        issues.push({
          markId: mark.id,
          message: `Notes are only kept on “${MARK_EVENTS.unknown_start.label}” marks. Remove the note from this mark.`,
        });
      } else if ([...note].length > MAX_NOTE_CHARS) {
        issues.push({ markId: mark.id, message: `This note is too long. Keep it to ${MAX_NOTE_CHARS} characters.` });
      } else if (hasControlChar(note)) {
        issues.push({ markId: mark.id, message: 'This note contains a tab or line break. Keep it on one line.' });
      }
    }
    usable.push(mark);
  }

  let rep: Mark | null = null;
  let bottom: Mark | null = null;
  let unknown: Mark | null = null;
  const repetitions: AnnotationJson['repetitions'] = [];
  const unknownIntervals: AnnotationJson['unknown'] = [];
  const flag = (mark: Mark, message: string) => issues.push({ markId: mark.id, message });

  for (const mark of sortMarks(usable)) {
    const at = seconds(mark.time);
    switch (mark.event) {
      case 'rep_start':
        if (rep) flag(mark, `A new rep starts at ${at}, but the rep started at ${seconds(rep.time)} has no Rep end yet.`);
        else if (unknown) flag(mark, `This rep starts inside the stretch marked “can't label” at ${seconds(unknown.time)}. End that stretch first.`);
        else {
          rep = mark;
          bottom = null;
        }
        break;
      case 'bottom':
      case 'bottom_unobservable':
        if (!rep) flag(mark, `This bottom at ${at} is not inside a rep. Add a Rep start before it.`);
        else if (bottom) flag(mark, `This rep already has a bottom mark at ${seconds(bottom.time)}. Keep only one.`);
        else {
          if (!(mark.time > rep.time)) flag(mark, `The bottom must come after the rep start (${seconds(rep.time)}).`);
          bottom = mark;
        }
        break;
      case 'rep_end':
        if (!rep) flag(mark, `This Rep end at ${at} has no Rep start before it.`);
        else {
          if (!bottom) {
            flag(mark, `The rep from ${seconds(rep.time)} to ${at} has no bottom. Add Bottom, or Bottom not visible if you can't see it.`);
          } else if (!(mark.time > bottom.time)) {
            flag(mark, `The Rep end must come after the bottom (${seconds(bottom.time)}).`);
          } else {
            const bottomTime = bottom.event === 'bottom' ? bottom.time : null;
            repetitions.push({ start: rep.time, bottom: bottomTime, end: mark.time });
          }
          rep = null;
          bottom = null;
        }
        break;
      case 'unknown_start':
        if (rep) flag(mark, `A “can't label” stretch cannot start inside the rep that started at ${seconds(rep.time)}.`);
        else if (unknown) flag(mark, `The “can't label” stretch from ${seconds(unknown.time)} has not ended yet.`);
        else unknown = mark;
        break;
      case 'unknown_end':
        if (!unknown) flag(mark, `This end at ${at} has no “can't label” start before it.`);
        else {
          if (!(mark.time > unknown.time)) flag(mark, `The end of the stretch must come after its start (${seconds(unknown.time)}).`);
          else {
            const reason = cleanNote(unknown.note);
            unknownIntervals.push(
              reason === undefined ? { start: unknown.time, end: mark.time } : { start: unknown.time, end: mark.time, reason },
            );
          }
          unknown = null;
        }
        break;
    }
  }
  if (rep) flag(rep, `The rep that starts at ${seconds(rep.time)} never ends. Add a Rep end.`);
  if (unknown) flag(unknown, `The “can't label” stretch from ${seconds(unknown.time)} never ends. Add an end mark.`);

  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    annotation: {
      format: 'gymbro.annotation',
      version: 1,
      recordingId: meta.recordingId,
      annotatorId: meta.annotatorId,
      rubricVersion: meta.rubricVersion,
      provenance: { kind: 'consented-private', source: APP_ANNOTATION_SOURCE, consentRef: meta.consentRef },
      blind: meta.blind,
      modelAssisted: meta.modelAssisted,
      coverage: { start: 0, end: duration },
      repetitions,
      unknown: unknownIntervals,
    },
  };
}

function csvField(text: string): string {
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * The marks as the offline `time_s,event,note` CSV, with coverage rows for the
 * whole clip. Notes are quoted per RFC 4180. Lines end in LF (the repository
 * stores text with LF; the Python reader and spreadsheets accept it). This only
 * formats: run checkMarks first, because rows it would reject are written as given.
 * With `meta`, `#` comment lines first record who labeled and whether the labels
 * were blind or model-assisted; the offline reader skips comments, so a CSV-only
 * import cannot lose that evidence silently.
 */
export function marksToCsv(marks: readonly Mark[], duration: number, meta?: AnnotationMeta, exerciseId?: string | null): string {
  // Zl/Zp are the Unicode line and paragraph separators, which also end a line for the offline reader.
  const comment = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  const rows = meta ? [
    `# ${APP_ANNOTATION_SOURCE}`,
    `# recordingId=${comment(meta.recordingId)} annotatorId=${comment(meta.annotatorId)} rubricVersion=${comment(meta.rubricVersion)}`,
    `# blind=${meta.blind} modelAssisted=${meta.modelAssisted}`,
  ] : [];
  if (exerciseId) rows.push(`# exerciseId=${comment(exerciseId)}`);
  rows.push('time_s,event,note', `${String(0)},coverage_start,`);
  for (const mark of sortMarks(marks)) {
    const note = cleanNote(mark.note);
    rows.push(`${String(mark.time)},${mark.event},${note === undefined ? '' : csvField(note)}`);
  }
  rows.push(`${String(duration)},coverage_end,`);
  return `${rows.join('\n')}\n`;
}
