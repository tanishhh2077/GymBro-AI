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

## The two bodies

`src/core/futureBody.ts` says how much more a tape round each trained part would
read, and the 3D figure is moved until it does. It is true to scale, so a year of
one or two more days a week is a centimetre or two and hard to see. The line in
words uses the person's own tape, or an average man's or woman's.

| Assumption | Value | Where it comes from |
| --- | --- | --- |
| Ten weeks at three days, for a beginner | Chest and thigh 2%, upper arm 3.5%, less elsewhere | [Ten weeks at two days](https://pmc.ncbi.nlm.nih.gov/articles/PMC7662789/) in beginners: chest +2.0 cm, thigh +1.1 cm, relaxed arm +1.2 cm. Parts it did not tape are our judgment |
| Women grow as much as men, as a share | Same numbers | [16 weeks](https://www.researchgate.net/publication/19983337_Muscle_hypertrophy_in_men_and_women): upper arms +7.9% in both |
| Gains slow down | Logarithmic, counting at least 16 weeks behind everyone | Our judgment; same idea as for strength |
| More days help, each less than the last | Square root of days a week | Size follows weekly sets with [diminishing returns](https://sportrxiv.org/index.php/server/preprint/view/460). Days alone hardly matter, so this assumes each day brings its own sets |
| Time off | Holds for 4 weeks, then goes at a quarter of the pace it came | Ten weeks off [shrinks muscle and it returns fast](https://pubmed.ncbi.nlm.nih.gov/39364857/); the numbers are our judgment |
| How far people differ | 0.3 to 1.5 times the average | Our judgment, a little inside how far short studies spread: the lowest and highest tenth of study averages were under 0.44 and over 3 kg of lean mass against a mean of 1.5 kg ([review](https://waltersport.com/wp-content/uploads/2026/07/Fat-Free-Mass-Accretion-Limits-Targets-and-Best-Practices-Trexler-et-al.-2026.pdf)) |

- A switch, off at first, draws the difference between the bodies up to five times
  larger, fewer when a tape would then differ by more than 15%. The picture says so and the numbers stay.
- Only muscles trained in the last six weeks of the log change. Waist and body fat stay.
- People 18 and over only. Their own shape is used if they use it in Build your body.

## Goals up to the end of the year

`src/core/goalPath.ts` sets goals for what someone trains for: strength, all-round
athlete, running, swimming, yoga, training others or a desk job. There is one easy
step this week, then the month's end, the season's and the year's. They are worked
out from the log as it was two weeks before a month's end and stay for a month, so a
goal that is reached shows as done instead of moving away. Someone with a newer log
gets lift goals at the first workout that says enough, and those stay as well.

| Goal | How it is set | Where it comes from |
| --- | --- | --- |
| A lift in the log | The middle of the forecast, then the top of it for the year; this week 85% of a recent best | The forecast above |
| How far a lift goal goes | At most 40% above a recent best, 20% under 18 | Our judgment, within the first-year gains above |
| A lift that is new | Four workouts, then a share of body weight for five reps, for adults who gave a birth year and a weight | Our judgment. Weight counts only up to a BMI of 25, so the target follows height |
| A run | Half the longest run this week, then steps; from nothing to 5 km in a season | [NHS Couch to 5K](https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/) takes nine weeks. A run over 10% longer than any in 30 days went with more injuries in [5,205 runners](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110), so the first step stays small; the tables are our judgment |
| A swim, pull-ups, push-ups, plank, handstand | The tables in the code | Our judgment |

- Runs and swims are read from Apple Health when it is on, and never saved. Until
  something is recorded, the person can say how far they go now.
- People under 18 by birth year get no run goal past 10 km and no weight from body weight.
- Exercises that load a sore area, or that someone does not want, are left out, and the
  screen says so for sore ones. While life is in the way, this week has no goal.
- Nobody has tested whether people reach these goals.

`src/core/futureVoice.ts` puts the same numbers into words, as the person on that date.
