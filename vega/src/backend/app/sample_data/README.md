# Sample athletes (synthetic)

Three fictional athletes, 12 weeks each (Mon 7 Sep to Sun 29 Nov 2026), written by
[`scripts/synth/generate.py`](../../../../scripts/synth/generate.py) with seed 639.
No real person, route or recording is in here: the names are invented, the routes are
circles around made-up points, and the heart rates come from a simple model. Re-run the
generator to rebuild these files byte for byte:

```
python scripts/synth/generate.py
```

| Folder | Athlete | Goal | Files | Planted patterns |
|---|---|---|---|---|
| `a` | Sam Rivera, runner | City 10K, 14 Mar 2027 | 60: `.gpx` easy and long runs, `.tcx` intervals and tempo | Heart-rate drift on the long runs of weeks 5-8; fast starts on the long runs of weeks 9-12 |
| `b` | Priya Nair, triathlete | Sprint triathlon, 13 Jun 2027 | 73: `.fit` pool swims, `.gpx` and `.tcx` rides, `.gpx` runs | Load spike in week 10 (about 50% more training); the 1,500 m swim fades from week 6 |
| `c` | Jordan Kim, cyclist and strength | 100 km ride, 16 May 2027 | 60: `.gpx` and `.tcx` rides, `.fit` strength sessions | Z2 efficiency plateau in weeks 8-12; poor recovery (HRV down, resting HR up) in weeks 11-12 |

Each folder also has:

- `profile.json`: display name, a fake `@example.com` email, sex, birth year, max heart
  rate (C has none, so the app uses 220 - age) and the goal.
- `recovery.json`: one row per day with sleep hours, resting heart rate and HRV. Load it
  into `daily_metrics` before importing the files, so training load can use resting HR.
- `truth.json`: for every file, what it should import as (sport, name, duration,
  distance, average heart rate, laps), and each planted pattern with the values the
  generator measured on its own output. `tests/test_sample_data.py` checks both.

When loading an athlete, start their history on Mon 7 Sep (a day with load 0), so week 1
counts as a full week for the weekly load cap.
