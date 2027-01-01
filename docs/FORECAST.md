# How "Meet the future you" is worked out

`src/core/forecast.ts` turns the workout log into a range for each lift on a date.
Everything happens on the device and nothing it says is stored. It is arithmetic
with fixed assumptions, not a trained model, and it has not been tested on real
people's logs. The screen therefore says "estimate" and shows its past misses.

| Assumption | Value | Where it comes from |
| --- | --- | --- |
| A set of several reps as a single | Epley's formula, up to 20 reps | Converted back to the same usual reps, so most of its error cancels |
| One day against another with nothing changed | 4% at first, then the person's own | Median 4.2% between repeated one-rep tests in a [systematic review](https://pubmed.ncbi.nlm.nih.gov/32681399/) |
| Gains slow down over time | Logarithmic | [14,690 people over up to 6.8 years](https://pure.solent.ac.uk/en/publications/long-term-time-course-of-strength-adaptation-to-minimal-dose-resi/): about 30 to 50% in the first year, 50 to 60% after six |
| Gain when the log says little | 0.3% a week, give or take 0.4% | Our judgment, below that first-year figure because most people do not start the app untrained |
| More days help, each less than the last | Square root of days a week | A [meta-regression](https://sportrxiv.org/index.php/server/preprint/view/460) finds diminishing returns; the exact curve is our judgment |
| Time off | Holds for 4 weeks, then 0.5% a week, at most 20% | A [summary of a meta-analysis](https://www.strongerbyscience.com/detraining/) says strength is mostly unaffected up to 4 weeks; the rate after that is our judgment |
| Width of the range | 8 in 10, if all of the above holds | Made-up lifters in `forecast.test.ts`; not real ones |

Rules:

- A lift needs three workouts over two weeks, the last within 120 days. Exercises
  done with body weight, with or without added load, are left out.
- "How close it gets" reruns the same arithmetic with only what was logged four
  weeks before a workout. It is worked out afterwards, and the screen says so.
- The trend belongs to the days a week trained while it was made, so a lapse never
  makes the plan look better.
- Body weight goes twelve weeks ahead at most. It needs a birth year and a height,
  and is not shown to anyone 18 or younger, or where those weeks reach underweight.
- Sleep, food and heart data do not change the numbers. Adding one needs evidence
  for its size, not only its direction.
