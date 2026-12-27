import { useId, useState } from 'react';
import type { BackupMerge } from '@/core/workoutBackup';
import { plainNumber } from '@/core/weightDisplay';
import type { BodySyncConflict, ExerciseNoteSyncConflict } from '@/core/workoutSync';
import { BODY_MEASUREMENT_NAMES } from '@/core/workouts';
import type { BodyEntry } from '@/types/body';
import { BODY_MEASUREMENT_LABELS, bodyEntryDate, bodyEntryValues, bodyNotePreview } from './bodyText';
import { distinctTitles, reuseLastTitles } from './distinctTitles';
import { unbroken } from './trainingDetailText';

function parseTimestamp(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function getNoteTimestamp(conflict: ExerciseNoteSyncConflict, value?: unknown): number | undefined {
  if (value && typeof value === 'object') {
    const valObj = value as Record<string, unknown>;
    const direct = parseTimestamp(valObj.updatedAt ?? valObj.timestamp ?? valObj.date);
    if (direct !== undefined) return direct;
  }
  const confObj = conflict as unknown as Record<string, unknown>;
  return parseTimestamp(confObj.updatedAt ?? confObj.timestamp ?? confObj.date);
}

/** One side of a body log conflict. Shows date, weight with unit, measurements, and note. */
export function BodyVersion({ value }: { value: BodyEntry | null }) {
  if (!value) return <p className="text-sm text-slate-400">Deleted</p>;

  const dateStr = bodyEntryDate(value.date);
  const measurementEntries = value.measurements
    ? BODY_MEASUREMENT_NAMES
        .filter(name => value.measurements?.[name] !== undefined)
        .map(name => ({ name, text: `${BODY_MEASUREMENT_LABELS[name] ?? name}: ${unbroken(`${plainNumber(value.measurements![name]!)}${value.lengthUnit ? ` ${value.lengthUnit}` : ''}`)}` }))
    : [];

  return (
    <div className="min-w-0 space-y-1 break-words text-sm text-slate-300">
      <p className="font-medium text-white">{dateStr}</p>
      {value.weight !== undefined && (
        <p>
          {/* A value keeps its unit on its line; the label and separate values can still wrap. */}
          Weight: {unbroken(`${plainNumber(value.weight)}${value.unit ? ` ${value.unit}` : ''}`)}
        </p>
      )}
      {/* One line each and no group label, as on the Body log screen: at 360 px with Larger text a version is narrower
          than the word "Measurements", which broke mid-word. Tailwind removes list markers, and iOS VoiceOver then stops
          announcing a list without this role. */}
      {measurementEntries.length > 0 && (
        <ul role="list" className="space-y-1">
          {measurementEntries.map(entry => <li key={entry.name}>{entry.text}</li>)}
        </ul>
      )}
      {value.note && (
        <p className="whitespace-pre-wrap">Note: {value.note}</p>
      )}
    </div>
  );
}

/** One side of an exercise note conflict. Shows exercise name, note text, and updated timestamp. */
export function ExerciseNoteVersion({
  name,
  value,
  timestamp,
}: {
  name: string;
  value: string | null;
  timestamp?: number;
}) {
  if (value === null) return <p className="text-sm text-slate-400">Deleted</p>;

  return (
    <div className="min-w-0 space-y-1 break-words text-sm text-slate-300">
      <p className="font-medium text-white">{name}</p>
      <p className="whitespace-pre-wrap">{value}</p>
      {timestamp !== undefined && (
        <p className="text-xs text-slate-400">Updated {new Date(timestamp).toLocaleDateString()}</p>
      )}
    </div>
  );
}

/**
 * Entries store only a day, so two conflicts from one day are told apart by the values of the version on this phone
 * (the cloud's when this phone deleted it).
 */
function bodyConflictTitles(conflicts: readonly BodySyncConflict[]): string[] {
  return distinctTitles(conflicts.map(conflict => {
    const entry = (conflict.device ?? conflict.cloud)!;
    return { title: `Body conflict · ${bodyEntryDate(conflict.date)}`,
      details: [...bodyEntryValues(entry), ...(entry.note ? [`Note: ${bodyNotePreview(entry.note)}`] : [])] };
  }));
}

export function BodyNoteConflicts({
  bodyConflicts,
  noteConflicts,
  choices,
  onChoose,
}: {
  bodyConflicts: readonly BodySyncConflict[];
  noteConflicts: readonly ExerciseNoteSyncConflict[];
  choices: Readonly<Record<string, 'device' | 'cloud'>>;
  onChoose: (key: string, choice: 'device' | 'cloud') => void;
}) {
  const baseId = useId();
  // Kept for the list's lifetime, so a choice reuses the titles of conflicts that hold the same entries.
  const [bodyTitlesFor] = useState(() => reuseLastTitles(bodyConflictTitles));
  if (bodyConflicts.length === 0 && noteConflicts.length === 0) return null;
  const bodyTitles = bodyTitlesFor(bodyConflicts);

  return (
    <div className="space-y-4">
      {bodyConflicts.map((conflict, index) => (
        <fieldset key={conflict.key} className="min-w-0 max-w-full space-y-3 rounded-lg border border-warn/30 p-3">
          <legend className="max-w-full break-words px-1 text-sm font-semibold text-white">
            {bodyTitles[index]}
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {(['device', 'cloud'] as const).map(source => {
              const inputId = `${baseId}-body-${index}-${source}`;
              return (
                <div key={source} className="min-w-0 space-y-2">
                  <label htmlFor={inputId} className="flex items-center gap-2 text-sm font-medium text-white">
                    <input
                      id={inputId}
                      aria-describedby={`${inputId}-details`}
                      type="radio"
                      name={conflict.key}
                      value={source}
                      checked={choices[conflict.key] === source}
                      onChange={() => onChoose(conflict.key, source)}
                    />
                    {source === 'device' ? 'Keep device' : 'Keep cloud'}
                  </label>
                  <div id={`${inputId}-details`}><BodyVersion value={conflict[source]} /></div>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}

      {noteConflicts.map((conflict, index) => {
        const timestamp = getNoteTimestamp(conflict);
        return (
          <fieldset key={conflict.key} className="min-w-0 max-w-full space-y-3 rounded-lg border border-warn/30 p-3">
            <legend className="max-w-full break-words px-1 text-sm font-semibold text-white">
              Exercise note conflict · {conflict.name}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {(['device', 'cloud'] as const).map(source => {
                const noteVal = conflict[source];
                const sourceTs = getNoteTimestamp(conflict, noteVal) ?? timestamp;
                const inputId = `${baseId}-note-${index}-${source}`;
                return (
                  <div key={source} className="min-w-0 space-y-2">
                    <label htmlFor={inputId} className="flex items-center gap-2 text-sm font-medium text-white">
                      <input
                        id={inputId}
                        aria-describedby={`${inputId}-details`}
                        type="radio"
                        name={conflict.key}
                        value={source}
                        checked={choices[conflict.key] === source}
                        onChange={() => onChoose(conflict.key, source)}
                      />
                      {source === 'device' ? 'Keep device' : 'Keep cloud'}
                    </label>
                    <div id={`${inputId}-details`}><ExerciseNoteVersion name={conflict.name} value={noteVal} timestamp={sourceTs} /></div>
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

/** The restore preview's body and note counts. Nothing is saved until Restore additions, so additions are "to add". */
export function BackupBodyNoteCounts({ merge }: { merge: BackupMerge }) {
  const sentences: string[] = [];

  const addedBody = merge.addedBodyEntries ?? 0;
  const addedNotes = merge.addedExerciseNotes ?? 0;
  const skippedNotes = merge.skippedExerciseNotes ?? 0;

  if (addedBody > 0) {
    sentences.push(
      addedBody === 1
        ? '1 body entry to add.'
        : `${addedBody} body entries to add.`
    );
  }

  if (addedNotes > 0) {
    sentences.push(
      addedNotes === 1
        ? '1 exercise note to add.'
        : `${addedNotes} exercise notes to add.`
    );
  }

  if (skippedNotes > 0) {
    sentences.push(
      skippedNotes === 1
        ? '1 exercise note skipped: you already have a different note for that exercise. Your saved note is kept.'
        : `${skippedNotes} exercise notes skipped: you already have a different note for those exercises. Your saved notes are kept.`
    );
  }

  if (sentences.length === 0) return null;

  return (
    <div className="space-y-1 text-sm text-slate-300">
      {sentences.map((sentence, index) => (
        <p key={index}>{sentence}</p>
      ))}
    </div>
  );
}
