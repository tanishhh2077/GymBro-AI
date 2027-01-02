import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BackupMerge } from '@/core/workoutBackup';
import { BackupBodyNoteCounts } from './BackupBodyNoteCounts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('BackupBodyNoteCounts', () => {
  it('renders plain sentences for each non-zero count', async () => {
    const merge: BackupMerge = {
      data: {} as never,
      addedWorkouts: 0,
      addedRoutines: 0,
      addedGoals: 0,
      skippedGoals: 0,
      addedBodyEntries: 3,
      addedExerciseNotes: 2,
      skippedExerciseNotes: 2,
      addedActive: false, addedDetails: false,
      duplicates: 0, differing: [],
    };

    await act(async () => {
      root.render(<BackupBodyNoteCounts merge={merge} />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('3 body entries to add.');
    expect(text).toContain('2 exercise notes to add.');
    expect(text).toContain(
      '2 exercise notes skipped: you already have a different note for those exercises. Your saved notes are kept.'
    );
  });

  it('formats singular counts correctly', async () => {
    const merge: BackupMerge = {
      data: {} as never,
      addedWorkouts: 0,
      addedRoutines: 0,
      addedGoals: 0,
      skippedGoals: 0,
      addedBodyEntries: 1,
      addedExerciseNotes: 1,
      skippedExerciseNotes: 1,
      addedActive: false, addedDetails: false,
      duplicates: 0, differing: [],
    };

    await act(async () => {
      root.render(<BackupBodyNoteCounts merge={merge} />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('1 body entry to add.');
    expect(text).toContain('1 exercise note to add.');
    expect(text).toContain(
      '1 exercise note skipped: you already have a different note for that exercise. Your saved note is kept.'
    );
  });

  it('renders null when all counts are 0', async () => {
    const merge: BackupMerge = {
      data: {} as never,
      addedWorkouts: 0,
      addedRoutines: 0,
      addedGoals: 0,
      skippedGoals: 0,
      addedBodyEntries: 0,
      addedExerciseNotes: 0,
      skippedExerciseNotes: 0,
      addedActive: false, addedDetails: false,
      duplicates: 0, differing: [],
    };

    await act(async () => {
      root.render(<BackupBodyNoteCounts merge={merge} />);
    });

    expect(container.innerHTML).toBe('');
  });
});
