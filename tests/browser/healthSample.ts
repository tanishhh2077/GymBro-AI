import type { Page } from '@playwright/test';

/** Stands in for Apple Health with made-up records: two weeks of nights, heart figures, a run and a day's food. */
export async function withHealth(page: Page, { on = true, empty = false, refused = '' } = {}) {
  await page.addInitScript(({ on, empty, refused }) => {
    if (on && !sessionStorage.getItem('health-sample')) { localStorage.setItem('gymbro-ai:apple-health:guest', 'on'); sessionStorage.setItem('health-sample', 'yes'); }
    const HOUR = 3_600_000, MINUTE = 60_000;
    const day = (ago: number, hour = 0) => { const at = new Date(); at.setHours(0, 0, 0, 0); at.setDate(at.getDate() - ago); return at.getTime() + hour * HOUR; };
    const daily = (days: number, value: (ago: number) => number) => Array.from({ length: days }, (_, i) => ({ at: day(days - 1 - i), value: value(days - 1 - i) }));
    const watch = { source: 'Apple Watch', app: 'com.apple.health' };
    const night = (ago: number) => {
      const start = day(ago) - HOUR + (ago * 17 % 50) * MINUTE, spans: [string, number][] = [['light', 55], ['deep', 48], ['light', 70], ['rem', 35], ['awake', 9], ['light', 85], ['rem', 50 + ago * 13 % 40], ['light', 42 + ago * 7 % 30]];
      let at = start;
      return spans.map(([stage, minutes]) => ({ ...watch, stage, start: at, end: at += minutes * MINUTE }));
    };
    const sample = () => ({
      from: day(90), readAt: Math.max(Date.now(), day(0, 9)), failed: [],
      daily: empty ? {} : {
        restingHeartRate: daily(40, ago => 54 + Math.round(ago / 10) + ago * 7 % 3), heartRateVariability: daily(40, ago => 62 + ago * 11 % 17), vo2Max: daily(80, ago => 46.5 - ago / 40).filter((_, i) => i % 6 === 0),
        heartRateRecovery: [{ at: day(2), value: 34 }], walkingHeartRate: daily(5, ago => 92 + ago), bloodOxygen: daily(5, () => .97),
        breathingRate: daily(14, ago => 14.2 + ago % 4 / 5), wristTemperature: daily(14, ago => 35.1 + ago % 3 / 10), daylight: daily(3, () => 48),
        steps: daily(7, ago => 8342 + ago * 311), walkRunDistance: daily(7, ago => 6400 + ago * 250), exerciseMinutes: daily(7, () => 42), activeEnergy: daily(7, () => 510),
        energyEaten: daily(3, () => 2240), protein: daily(3, () => 148), carbohydrate: daily(3, () => 251), fat: daily(3, () => 71), water: daily(3, () => 2100),
        weight: daily(3, () => 78.4), bodyFat: daily(3, () => .163),
      },
      sleep: empty ? [] : [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13].flatMap(night),
      mindful: [], workouts: empty ? [] : [{ source: 'Strava', app: 'com.strava.stravaride', id: 'run', kind: 'run', start: day(2, 7), end: day(2, 7.6), seconds: 2160, metres: 6420, energy: 480, heartRate: 151 }],
    });
    const fail = async () => { if (refused) throw Object.assign(new Error('refused'), { code: refused }); };
    (window as { sormaTestHealth?: unknown }).sormaTestHealth = { state: async () => ({ available: true, asked: on }), ask: fail, read: async () => { await fail(); return sample(); } };
  }, { on, empty, refused });
}
