import { describe, expect, it } from 'vitest';
import { parseWorkoutImport } from './workoutImport';
import { emptyWorkoutData } from './workouts';
import { mergeWorkoutBackup } from './workoutBackup';
import { createWorkoutCsv } from './workoutCsv';
const options = { unit: 'kg' as const, utcOffsetMinutes: 0 };
const strong = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n2025-01-02 18:00:00,Upper,45m,Bench Press,1,60,8,0,0,,,8';
const hevy = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe\nUpper,"25 Aug 2025, 09:38","25 Aug 2025, 10:54",,Bench Press,,,0,warmup,45,8,,0,6';
const fitnotes = 'Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time\n2025-01-02,Bench Press,Chest,60,kgs,8,,,';
describe('clean-room workout exports', () => {
  it('requires explicit Strong units and parses weighted sets', () => {
    expect(() => parseWorkoutImport(strong, { utcOffsetMinutes: 0 })).toThrow(/unit/i);
    const result = parseWorkoutImport(strong, options);
    expect(result.format).toBe('Strong');
    expect(result.backup.data.history[0]).toMatchObject({ unit: 'kg', finishedAt: Date.UTC(2025, 0, 2, 18, 45) });
    expect(result.backup.data.history[0].exercises[0].sets[0]).toMatchObject({ weight: 60, reps: 8, rpe: 8 });
  });
  it('reads Hevy explicit pounds and warmups', () => {
    const result = parseWorkoutImport(hevy, options);
    expect(result.backup.data.history[0]).toMatchObject({ unit: 'lb' });
    expect(result.backup.data.history[0].exercises[0].sets[0].kind).toBe('warmup');
  });
  it('reads observed FitNotes Android weighted rows with date-only warning', () => {
    const result = parseWorkoutImport(fitnotes, options);
    expect(result.format).toBe('FitNotes Android'); expect(result.warnings.join(' ')).toMatch(/duration/i);
  });
  it('handles quoted commas, doubled quotes and embedded newlines', () => {
    const result = parseWorkoutImport(strong.replace('Upper,45m', '"Upper, ""A""",45m').replace(',,,8', ',"note\nline",,8'), options);
    expect(result.backup.data.history[0].name).toBe('Upper, "A"');
    expect(result.backup.data.history[0].exercises[0].name).toBe('Bench Press');
  });
  it('keeps stable IDs across repeated and expanded exports and rejects changed saved sessions', () => {
    const first = parseWorkoutImport(strong, options).backup;
    const saved = mergeWorkoutBackup(emptyWorkoutData(), first).data;
    expect(mergeWorkoutBackup(saved, parseWorkoutImport(strong, options).backup).addedWorkouts).toBe(0);
    expect(() => mergeWorkoutBackup(saved, parseWorkoutImport(strong.replace(',60,8,', ',70,8,'), options).backup, 'csv')).toThrow(/different version/);
  });
  it.each([
    ['broken quoting', strong + '"'], ['date rollover', strong.replace('2025-01-02', '2025-02-30')],
    ['bodyweight', strong.replace(',60,8,', ',0,8,')], ['assisted', strong.replace('Bench Press', 'Pull Up (Assisted)')],
    ['timed', strong.replace(',0,0,,,8', ',0,30,,,8')], ['invalid reps', strong.replace(',60,8,', ',60,1.5,')],
    ['unknown kind', hevy.replace(',warmup,', ',dropset,')], ['invalid units', fitnotes.replace(',kgs,', ',stones,')],
    ['unrecognized headers', 'foo,bar\n1,2'], ['row shape', strong + ',oops'],
  ])('rejects %s without producing partial records', (_name, text) => { expect(() => parseWorkoutImport(text, options)).toThrow(); });
  it('warns about omitted notes and category metadata', () => {
    const result = parseWorkoutImport(strong.replace(',,,8', ',my note,,8'), options);
    expect(result.warnings.join(' ')).toMatch(/notes/i);
  });
  it('rejects size and row bounds', () => {
    expect(() => parseWorkoutImport('x'.repeat(4 * 1024 * 1024 + 1), options)).toThrow(/MiB/);
    expect(() => parseWorkoutImport('a\n'.repeat(10002), options)).toThrow(/rows/i);
  });
});
it('imports the observed FitNotes Android 25.1 explicit-unit export', () => {
  const csv = 'Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time\n2025-01-02,Bench Press,Chest,60,kgs,8,,,';
  const result = parseWorkoutImport(csv, options);
  expect(result.format).toBe('FitNotes Android'); expect(result.backup.data.history[0].unit).toBe('kg');
});
it.each(['Synthetic\u0000 upper', 'Synthetic\u202E upper', 'Synthetic\u2066 upper'])('rejects invisible name controls %s', name => {
  expect(() => parseWorkoutImport(strong.replace('Upper', name), options)).toThrow(/name/i);
  expect(() => parseWorkoutImport(strong.replace('Bench Press', name), options)).toThrow(/name/i);
});

it('rejects unverified metric Hevy header variants', () => {
  expect(() => parseWorkoutImport(hevy.replace('weight_lbs', 'weight_kg'), options)).toThrow(/variant/i);
});
it('rejects missing Strong duration rather than inventing zero elapsed time', () => {
  expect(() => parseWorkoutImport(strong.replace(',45m,', ',,'), options)).toThrow(/duration/i);
});
it('says the file itself is over the workout limit rather than that the log is full', () => {
  const rows = Array.from({ length: 1001 }, (_, i) => {
    const date = new Date(Date.UTC(2020, 0, 1) + i * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
    return `${date},Upper,45m,Bench Press,1,60,8,0,0,,,`;
  });
  const text = [strong.split('\n')[0], ...rows].join('\n');
  expect(() => parseWorkoutImport(text, options)).toThrow(
    'This file has more than 1000 finished workouts, the most a workout log holds. Nothing was changed.');
});
it('names the row and the reason when a weight or rep count is not a plain number', () => {
  // A Hevy push-up or plank row has no weight_lbs; the whole file is still refused.
  const pushUp = hevy + '\nUpper,"25 Aug 2025, 09:38","25 Aug 2025, 10:54",,Push Up,,,0,normal,,12,,0,';
  expect(() => parseWorkoutImport(pushUp, options)).toThrow(
    'Row 3: the weight is empty. Log bodyweight sets by hand; timed and distance sets are not supported. Nothing was imported.');
  const decimalComma = 'Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps\n2025-01-02 18:00:00;Upper;45m;Bench Press;1;62,5;8';
  expect(() => parseWorkoutImport(decimalComma, options)).toThrow(
    'Row 2: the weight is not a plain number. Use the original export; decimal commas such as 62,5 are not supported.');
  expect(() => parseWorkoutImport(hevy.replace(',45,8,', ',45,,'), options)).toThrow(
    'Row 2: the rep count is empty. Log bodyweight sets by hand; timed and distance sets are not supported. Nothing was imported.');
  expect(() => parseWorkoutImport(strong.replace(',,,8', ',,,high'), options)).toThrow(
    'Row 2: the RPE is not a plain number. Use the original export; decimal commas such as 62,5 are not supported.');
});
it.each([
  ['zero reps', strong.replace(',60,8,', ',60,0,'), 'Row 2: reps must be a whole number from 1 to 1000. Correct it in the source app and export again.'],
  ['fractional reps', strong.replace(',60,8,', ',60,1.5,'), 'Row 2: reps must be a whole number from 1 to 1000. Correct it in the source app and export again.'],
  ['a weight over 10000', strong.replace(',60,8,', ',10001,8,'), 'Row 2: the weight must be at most 10000. Correct it in the source app and export again.'],
  ['an RPE off the half steps', strong.replace(',,,8', ',,,7.3'), 'Row 2: the RPE must be from 1 to 10 in steps of 0.5. Correct it in the source app and export again.'],
  ['an empty workout name', strong.replace('Upper', ''), 'Row 2: workout and exercise names need 1 to 80 characters. Correct it in the source app and export again.'],
  ['a long exercise name', strong.replace('Bench Press', 'B'.repeat(81)), 'Row 2: workout and exercise names need 1 to 80 characters. Correct it in the source app and export again.'],
  ['an end before the start', hevy.replace('"25 Aug 2025, 10:54"', '"25 Aug 2025, 09:00"'), 'Row 2: the workout ends before it starts. Correct it in the source app and export again.'],
])('names the row of %s that the workout log would refuse', (_name, text, message) => {
  expect(() => parseWorkoutImport(text, options)).toThrow(message);
});
it('points a Sorma CSV export to backup and restore instead of calling it unsupported', () => {
  // Export workout CSV sits beside Import workout CSV, so moving phones with it is a natural mistake.
  const own = createWorkoutCsv(mergeWorkoutBackup(emptyWorkoutData(), parseWorkoutImport(strong, options).backup).data);
  expect(() => parseWorkoutImport(own, options)).toThrow('This is a Sorma workout CSV, made for spreadsheets, and it cannot be ' +
    'imported. To move or recover your records, use Export backup and Restore from a file.');
});
it.each([
  ['a Strong distance row', strong.replace(',60,8,0,0,', ',40,0,50,0,')],
  ['a Strong timed row', strong.replace(',60,8,0,0,', ',20,0,0,60,')],
  ['a Hevy timed row', hevy.replace(',45,8,,0,', ',20,0,,60,')],
])('calls %s with no reps timed or distance rather than asking for reps', (_name, text) => {
  // Reps of 0 are expected on these rows, so asking the person to correct them would invent a value.
  expect(() => parseWorkoutImport(text, options)).toThrow('Row 2: timed or distance sets are unsupported; no rows have been saved.');
});
describe('a CSV whose rows pass but whose workout the log cannot hold', () => {
  const header = strong.split('\n')[0];
  const sets = (count: number) => [header, ...Array.from({ length: count }, (_, i) => `2025-01-02 18:00:00,Upper,45m,Bench Press,${i + 1},60,8,0,0,,,`)].join('\n');
  const refusal = 'This CSV has a workout the workout log cannot hold, for example more than 100 sets of one exercise, more than 100 ' +
    'exercises, or a start before 1970 in UTC. Nothing was saved. Correct it in the source app and export again, or check the UTC offset.';
  it('names the CSV, not a backup, and still accepts the same files', () => {
    expect(parseWorkoutImport(sets(100), options).sets).toBe(100);
    expect(() => parseWorkoutImport(sets(101), options)).toThrow(refusal);
    // Midnight on 1 January 1970 at a positive offset is still 1969 in UTC.
    const epoch = strong.replace('2025-01-02 18:00:00', '1970-01-01 00:00');
    expect(parseWorkoutImport(epoch, options).backup.data.history[0].startedAt).toBe(0);
    expect(() => parseWorkoutImport(epoch, { ...options, utcOffsetMinutes: 60 })).toThrow(refusal);
  });
  it('names the CSV when one workout has more than 100 exercises', () => {
    const exercises = (count: number) => [header, ...Array.from({ length: count }, (_, i) => `2025-01-02 18:00:00,Upper,45m,Lift ${i + 1},1,60,8,0,0,,,`)].join('\n');
    expect(parseWorkoutImport(exercises(100), options).backup.data.history[0].exercises).toHaveLength(100);
    expect(() => parseWorkoutImport(exercises(101), options)).toThrow(refusal);
  });
  it('names the CSV when a Strong duration puts the finish past the largest supported date', () => {
    // 8.64e15 ms is the largest time a JavaScript date holds; the duration column is whole seconds.
    const start = Date.UTC(2025, 0, 2, 18), latest = (8.64e15 - start) / 1000;
    const lasting = (seconds: number) => strong.replace(',45m,', `,${seconds},`);
    expect(parseWorkoutImport(lasting(latest), options).backup.data.history[0].finishedAt).toBe(8.64e15);
    expect(() => parseWorkoutImport(lasting(latest + 1), options)).toThrow(refusal);
    expect(() => parseWorkoutImport(lasting(9_000_000_000_000), options)).toThrow(refusal);
  });
  it('keeps that wording when the import preview checks the parsed records again', () => {
    const parsed = parseWorkoutImport(strong, options).backup;
    const workout = parsed.data.history[0], exercise = workout.exercises[0];
    const oversized = { ...parsed, data: { ...parsed.data, history: [{ ...workout, exercises: [{ ...exercise,
      sets: Array.from({ length: 101 }, (_, i) => ({ ...exercise.sets[0], id: `s${i}` })) }] }] } };
    expect(() => mergeWorkoutBackup(emptyWorkoutData(), oversized, 'csv')).toThrow(refusal);
  });
});
