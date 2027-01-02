import { describe, expect, it } from 'vitest';
import type { Workout } from '@/types/workout';
import { openSpots, physioText, soreRecords, spotsFor, withSore, type SoreMark } from './soreSpots';

const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
const workout = (day: number, name: string, weight: number): Workout => ({ id: `w${day}`, name: 'Leg Day', unit: 'kg', startedAt: at(day, 9), finishedAt: at(day, 10),
  exercises: [{ id: `e${day}`, name, sets: [{ id: `a${day}`, reps: 5, weight: 40, kind: 'warmup' }, { id: `b${day}`, reps: 5, weight }, { id: `c${day}`, reps: 5, weight: weight - 10 }] }] });
const mark = (spot: string, day: number, level?: SoreMark['level']): SoreMark => ({ spot, at: at(day), ...(level === undefined ? {} : { level }) });

describe('sore spots', () => {
  it('keeps the last word of a day and the days before it', () => {
    const marks = withSore([mark('left-knee', 3, 1), { spot: 'left-knee', at: at(5, 8), level: 1 }], ['left-knee'], 3, at(5, 20));
    expect(marks).toEqual([mark('left-knee', 3, 1), { spot: 'left-knee', at: at(5, 20), level: 3 }]);
  });
  it('is over once the last mark says better, and can come back', () => {
    expect(openSpots([mark('left-knee', 3, 2), mark('left-knee', 4, 0), mark('right-hip', 4, 1)]).map(spot => spot.id)).toEqual(['right-hip']);
    expect(openSpots([mark('left-knee', 4, 0), mark('left-knee', 9)]).map(spot => spot.id)).toEqual(['left-knee']);
  });
  it('means both sides only when none is named', () => {
    expect(spotsFor(['Knees'], 'left').map(spot => spot.id)).toEqual(['left-knee']);
    expect(spotsFor(['Knees', 'Lower back']).map(spot => spot.id)).toEqual(['knee', 'lower-back']);
  });
  it('puts the lifts of the three days before beside a mark, without warm-ups or other areas', () => {
    const history = [workout(1, 'Back squat', 90), workout(3, 'Leg press', 120), workout(4, 'Back squat', 100), workout(5, 'Barbell curl', 30), workout(8, 'Back squat', 110)];
    const [record] = soreRecords([mark('left-knee', 6, 2), mark('left-knee', 20, 1)], history);
    expect(record.entries.map(entry => entry.before?.map(item => item.lifts))).toEqual([undefined, [['Back squat, 2 sets up to 100 kg'], ['Leg press, 2 sets up to 120 kg']]]);
  });
  it('writes a history a physio can read, oldest first, and claims nothing', () => {
    const text = physioText(soreRecords([mark('left-knee', 6, 2), mark('left-knee', 9, 0)], [workout(5, 'Back squat', 100)]), at(10), 'Sorma');
    expect(text).toContain('Left knee (better now)\n- January 6, 2027: Medium. Leg Day the day before: Back squat, 2 sets up to 100 kg\n- January 9, 2027: Better');
    expect(text).toContain('Nothing here was measured or diagnosed.');
  });
});
