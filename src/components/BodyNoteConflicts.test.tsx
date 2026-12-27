import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupMerge } from '@/core/workoutBackup';
import type { BodySyncConflict, ExerciseNoteSyncConflict } from '@/core/workoutSync';
import type { BodyEntry } from '@/types/body';
import {
  BackupBodyNoteCounts,
  BodyNoteConflicts,
  BodyVersion,
  ExerciseNoteVersion,
} from './BodyNoteConflicts';
import { distinctTitles } from './distinctTitles';

// Passes through to the real titles; the spy only counts how often they are rebuilt.
vi.mock('./distinctTitles', async original => {
  const actual = await original<typeof import('./distinctTitles')>();
  return { ...actual, distinctTitles: vi.fn(actual.distinctTitles) };
});

vi.setConfig({ testTimeout: 30_000 });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
});

const sampleBodyEntry: BodyEntry = {
  id: 'b1',
  date: 1_700_000_000_000,
  weight: 80.5,
  unit: 'kg',
  measurements: { waist: 82, leftArm: 35.5 },
  lengthUnit: 'cm',
  note: 'Morning before breakfast.',
};

const bodyDay = (time: number) => new Date(time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

describe('BodyVersion', () => {
  it('renders "Deleted" when value is null', async () => {
    await act(async () => {
      root.render(<BodyVersion value={null} />);
    });
    expect(container.textContent).toBe('Deleted');
  });

  it('renders date, weight with unit, measurements, and note', async () => {
    await act(async () => {
      root.render(<BodyVersion value={sampleBodyEntry} />);
    });
    const text = container.textContent ?? '';
    // The same date format as the entry's heading on the Body log screen.
    expect(text).toContain(bodyDay(sampleBodyEntry.date));
    expect(text).toContain('80.5\u00a0kg');
    expect(text).toContain('Waist: 82\u00a0cm');
    expect(text).toContain('Left arm: 35.5\u00a0cm');
    expect(text).toContain('Morning before breakfast.');
  });

  it('keeps each value with its unit and lets separate values wrap', async () => {
    await act(async () => {
      root.render(<BodyVersion value={{ ...sampleBodyEntry, weight: 80.2 }} />);
    });
    const text = container.textContent ?? '';
    // Larger text at 360 px otherwise left "kg" or "cm" alone at the start of the next line.
    expect(text).toContain('Weight: 80.2 kg');
    expect([...container.querySelectorAll('li')].map(item => item.textContent)).toEqual(['Waist: 82 cm', 'Left arm: 35.5 cm']);
  });

  it('gives each measurement its own line without a group label wider than half a conflict', async () => {
    await act(async () => {
      root.render(<BodyVersion value={sampleBodyEntry} />);
    });
    // At 360 px with Larger text each version is narrower than "Measurements", which then broke mid-word. The Body log
    // screen names measurements the same way, without a group label.
    expect(container.textContent).not.toContain('Measurements');
    const list = container.querySelector('ul[role="list"]')!;
    expect([...list.children].map(item => [item.tagName, item.textContent]))
      .toEqual([['LI', 'Waist: 82\u00a0cm'], ['LI', 'Left arm: 35.5\u00a0cm']]);
  });

  it('writes tiny values in ordinary decimal notation instead of exponent notation', async () => {
    await act(async () => {
      root.render(<BodyVersion value={{ ...sampleBodyEntry, weight: 1e-10, measurements: { waist: 2.5e-8 } }} />);
    });
    const text = container.textContent ?? '';
    expect(text).toContain('Weight: 0.0000000001\u00a0kg');
    expect(text).toContain('Waist: 0.000000025\u00a0cm');
    expect(text).not.toMatch(/\de-\d/);
  });

  it('handles entry without weight or without unit', async () => {
    const entryWithoutWeight: BodyEntry = {
      id: 'b2',
      date: 1_700_000_000_000,
      measurements: { neck: 38 },
      lengthUnit: 'in',
    };
    await act(async () => {
      root.render(<BodyVersion value={entryWithoutWeight} />);
    });
    expect(container.textContent).not.toContain('Weight');
    expect(container.textContent).toContain('Neck: 38\u00a0in');
  });
});

describe('ExerciseNoteVersion', () => {
  it('renders "Deleted" when value is null', async () => {
    await act(async () => {
      root.render(<ExerciseNoteVersion name="Bench press" value={null} />);
    });
    expect(container.textContent).toBe('Deleted');
  });

  it('renders exercise name, note text, and updated timestamp when provided', async () => {
    const timestamp = 1_700_000_000_000;
    await act(async () => {
      root.render(
        <ExerciseNoteVersion
          name="Bench press"
          value="Tuck elbows and drive feet."
          timestamp={timestamp}
        />
      );
    });
    const text = container.textContent ?? '';
    expect(text).toContain('Bench press');
    expect(text).toContain('Tuck elbows and drive feet.');
    expect(text).toContain(`Updated ${new Date(timestamp).toLocaleDateString()}`);
  });

  it('renders cleanly without timestamp', async () => {
    await act(async () => {
      root.render(
        <ExerciseNoteVersion
          name="Barbell Squat"
          value="Brace core before descent."
        />
      );
    });
    const text = container.textContent ?? '';
    expect(text).toContain('Barbell Squat');
    expect(text).toContain('Brace core before descent.');
    expect(text).not.toContain('Updated');
  });
});

describe('BodyNoteConflicts', () => {
  it('renders body conflict with side-by-side radio choices and triggers onChoose', async () => {
    const onChoose = vi.fn();
    const bodyConflict: BodySyncConflict = {
      key: 'body/b1',
      date: sampleBodyEntry.date,
      device: sampleBodyEntry,
      cloud: { ...sampleBodyEntry, weight: 81.2, note: 'Evening weigh-in.' },
    };

    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[bodyConflict]}
          noteConflicts={[]}
          choices={{}}
          onChoose={onChoose}
        />
      );
    });

    const fieldset = container.querySelector('fieldset')!;
    expect(fieldset).toBeDefined();
    expect(fieldset.textContent).toContain('Body conflict');
    expect(fieldset.textContent).toContain('80.5\u00a0kg');
    expect(fieldset.textContent).toContain('81.2\u00a0kg');

    const radios = fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0].name).toBe('body/b1');
    expect(radios[1].name).toBe('body/b1');
    expect(radios[0].value).toBe('device');
    expect(radios[1].value).toBe('cloud');
    expect(radios[0].checked).toBe(false);
    expect(radios[1].checked).toBe(false);

    await act(async () => {
      radios[0].click();
    });
    expect(onChoose).toHaveBeenCalledWith('body/b1', 'device');

    await act(async () => {
      radios[1].click();
    });
    expect(onChoose).toHaveBeenCalledWith('body/b1', 'cloud');
  });

  it('titles two conflicts from one day by the values that tell them apart', async () => {
    const morning: BodyEntry = { id: 'b1', date: sampleBodyEntry.date, weight: 80, unit: 'kg' };
    const evening: BodyEntry = { id: 'b2', date: sampleBodyEntry.date, weight: 81, unit: 'kg', note: 'After dinner' };
    const nextDay: BodyEntry = { id: 'b3', date: sampleBodyEntry.date + 86_400_000, weight: 80, unit: 'kg' };
    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[
            { key: 'body/b1', date: morning.date, device: morning, cloud: { ...morning, weight: 79 } },
            // Deleted on this phone, so the cloud's version names it.
            { key: 'body/b2', date: evening.date, device: null, cloud: evening },
            { key: 'body/b3', date: nextDay.date, device: nextDay, cloud: { ...nextDay, weight: 82 } },
          ]}
          noteConflicts={[]}
          choices={{}}
          onChoose={vi.fn()}
        />
      );
    });
    const legends = [...container.querySelectorAll('legend')].map(legend => legend.textContent);
    expect(legends).toEqual([`Body conflict · ${bodyDay(morning.date)} · 80 kg`, `Body conflict · ${bodyDay(morning.date)} · 81 kg`,
      `Body conflict · ${bodyDay(nextDay.date)}`]);
  });

  it('titles same-day conflicts by tiny measurements in ordinary decimal notation', async () => {
    const first: BodyEntry = { id: 'b1', date: sampleBodyEntry.date, measurements: { waist: 1e-8 }, lengthUnit: 'cm' };
    const second: BodyEntry = { id: 'b2', date: sampleBodyEntry.date, measurements: { waist: 2e-8 }, lengthUnit: 'cm' };
    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[
            { key: 'body/b1', date: first.date, device: first, cloud: null },
            { key: 'body/b2', date: second.date, device: second, cloud: null },
          ]}
          noteConflicts={[]}
          choices={{}}
          onChoose={vi.fn()}
        />
      );
    });
    expect([...container.querySelectorAll('legend')].map(legend => legend.textContent)).toEqual([
      `Body conflict · ${bodyDay(first.date)} · Waist: 0.00000001 cm`, `Body conflict · ${bodyDay(first.date)} · Waist: 0.00000002 cm`]);
  });

  it('keeps the titles through a choice that lists the same entries again', async () => {
    const morning: BodyEntry = { id: 'b1', date: sampleBodyEntry.date, weight: 80, unit: 'kg' };
    const evening: BodyEntry = { id: 'b2', date: sampleBodyEntry.date, weight: 81, unit: 'kg' };
    const cloudMorning = { ...morning, weight: 79 }, cloudEvening = { ...evening, weight: 82 };
    // Each choice re-runs the sync merge, which lists the same entries in new conflict objects.
    const listed = () => [{ key: 'body/b1', date: morning.date, device: morning, cloud: cloudMorning },
      { key: 'body/b2', date: evening.date, device: evening, cloud: cloudEvening }];
    const show = (choices: Record<string, 'device' | 'cloud'>) => act(async () => {
      root.render(<BodyNoteConflicts bodyConflicts={listed()} noteConflicts={[]} choices={choices} onChoose={vi.fn()} />);
    });
    await show({});
    const built = vi.mocked(distinctTitles).mock.calls.length;
    await show({ 'body/b1': 'cloud' });
    expect(container.querySelector<HTMLInputElement>('input[name="body/b1"][value="cloud"]')!.checked).toBe(true);
    expect(vi.mocked(distinctTitles).mock.calls.length).toBe(built);
    expect([...container.querySelectorAll('legend')].map(legend => legend.textContent))
      .toEqual([`Body conflict · ${bodyDay(morning.date)} · 80 kg`, `Body conflict · ${bodyDay(morning.date)} · 81 kg`]);
  });

  it('renders exercise note conflict with choices and handles deleted side', async () => {
    const onChoose = vi.fn();
    const noteConflict: ExerciseNoteSyncConflict = {
      key: 'note/Overhead Press',
      name: 'Overhead Press',
      device: 'Squeeze glutes at lockout.',
      cloud: null,
    };

    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[]}
          noteConflicts={[noteConflict]}
          choices={{ 'note/Overhead Press': 'cloud' }}
          onChoose={onChoose}
        />
      );
    });

    const fieldset = container.querySelector('fieldset')!;
    expect(fieldset.textContent).toContain('Exercise note conflict · Overhead Press');
    expect(fieldset.textContent).toContain('Squeeze glutes at lockout.');
    expect(fieldset.textContent).toContain('Deleted');

    const cloudRadio = fieldset.querySelector<HTMLInputElement>('input[value="cloud"]')!;
    expect(cloudRadio.checked).toBe(true);

    const deviceRadio = fieldset.querySelector<HTMLInputElement>('input[value="device"]')!;
    expect(deviceRadio.checked).toBe(false);

    await act(async () => {
      deviceRadio.click();
    });
    expect(onChoose).toHaveBeenCalledWith('note/Overhead Press', 'device');
  });

  it('displays updated timestamp on note conflict when present', async () => {
    const onChoose = vi.fn();
    const noteConflict: ExerciseNoteSyncConflict & { updatedAt: number } = {
      key: 'note/Row',
      name: 'Row',
      device: 'Keep elbows tucked.',
      cloud: 'Pull to sternum.',
      updatedAt: 1_700_000_000_000,
    };

    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[]}
          noteConflicts={[noteConflict]}
          choices={{}}
          onChoose={onChoose}
        />
      );
    });

    expect(container.textContent).toContain(
      `Updated ${new Date(1_700_000_000_000).toLocaleDateString()}`
    );
  });

  it('handles 80-character long names and notes without breaking', async () => {
    const longName = 'A'.repeat(80);
    const longNote = 'B'.repeat(80);
    const noteConflict: ExerciseNoteSyncConflict = {
      key: `note/${longName}`,
      name: longName,
      device: longNote,
      cloud: 'Short note',
    };

    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[]}
          noteConflicts={[noteConflict]}
          choices={{}}
          onChoose={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain(longName);
    expect(container.textContent).toContain(longNote);
  });

  it('renders null when there are no conflicts', async () => {
    await act(async () => {
      root.render(
        <BodyNoteConflicts
          bodyConflicts={[]}
          noteConflicts={[]}
          choices={{}}
          onChoose={vi.fn()}
        />
      );
    });
    expect(container.innerHTML).toBe('');
  });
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
      duplicates: 0,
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
      duplicates: 0,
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
      duplicates: 0,
    };

    await act(async () => {
      root.render(<BackupBodyNoteCounts merge={merge} />);
    });

    expect(container.innerHTML).toBe('');
  });
});

it('uses unique whitespace-free IDs and version references for quoted conflict keys', async () => {
  const name = 'Bench "wide grip" press';
  const key = `note/${name}`;
  const onChoose = vi.fn();
  const props = { bodyConflicts: [{ key: 'body/quoted "id"', date: sampleBodyEntry.date, device: sampleBodyEntry, cloud: null }],
    noteConflicts: [{ key, name, device: 'Device cue', cloud: 'Cloud cue' }], choices: {}, onChoose };
  await act(async () => root.render(<><BodyNoteConflicts {...props} /><BodyNoteConflicts {...props} /></>));
  const ids = [...container.querySelectorAll('[id]')].map(element => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const radio of container.querySelectorAll<HTMLInputElement>('input')) {
    expect(radio.id).not.toMatch(/\s/);
    expect([...container.querySelectorAll('label')].find(label => label.htmlFor === radio.id)).toBeTruthy();
    const description = radio.getAttribute('aria-describedby')!;
    expect(description).toBeTruthy();
    expect(description.split(/\s+/)).toHaveLength(1);
    expect(document.getElementById(description)?.textContent).toBeTruthy();
  }
  const noteRadio = [...container.querySelectorAll<HTMLInputElement>('input')].find(input => input.name === key && input.value === 'cloud')!;
  await act(async () => noteRadio.click());
  expect(onChoose).toHaveBeenCalledWith(key, 'cloud');
});
