import type { BackupMerge } from '@/core/workoutBackup';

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
