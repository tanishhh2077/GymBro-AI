# In-app rep counting: gated design

> **Proposal — not accepted; requires the user's decision (D-next).**
> Written 2026-11-26 so that pilot results can be turned into a decision
> quickly. It authorizes nothing. Today the app shows no rep count, score or
> technique finding ([AGENTS.md](../../../AGENTS.md), D-063, D-065, D-068 in
> [DECISIONS.md](../../DECISIONS.md)), and every gate in
> [Feasibility and risks](../../engineering/FEASIBILITY_AND_RISKS.md) is NOT RUN.

## Why decide this before the data exists

The pilot ([ml/PILOT_GUIDE.md](../../../ml/PILOT_GUIDE.md)) will produce, per
exercise, how often a detector counts a set correctly, with a 95% range. That
number only means something if the bar it must clear was set beforehand.
Choosing the bar after seeing the result invites moving it to fit (the
feasibility document forbids setting thresholds after looking at the test
data). This proposal lays out the choices so the bar can be fixed first.

Words used here:

- **Detector:** the code that turns a pose trace (the per-frame body landmark
  positions the app already computes) into a list of repetitions.
- **Abstain:** the detector deliberately answers "not counted" instead of a
  number, with a reason.
- **95% range (Wilson interval):** the span the true accuracy probably lies in,
  given how few videos were checked. Its lower end is the honest claim.

## 1. What the user would see

For one analysed set (one video, one catalog exercise):

- **A count with its evidence.** "8 reps counted" followed by a list: rep 1,
  rep 2, and so on, each with its start, turnaround and end times. Tapping a
  rep seeks the video there, and the existing angle chart marks the same
  moments. The user can check every counted rep against the video.
- **Or an explicit "not counted" state with the reason**, never a guess:
  - "The main joint (knee) was hidden for most of the set."
  - "The camera view does not match this exercise's recommended view" (only
    when it can be measured; the app cannot verify camera angle today).
  - "The movement was too small to separate reps."
  - "Too many uncertain stretches to count reliably."
- **A partial state** when only part of the set is countable: "6 reps counted
  between 0:04 and 0:31; 0:31–0:40 could not be judged." No total is implied
  for the uncounted stretch.
- **Nothing else.** No score, grade, depth verdict, "good rep" label, tempo
  advice or comparison with other people.

The count appears only for exercises that passed the gate in section 2. Other
exercises keep today's skeleton overlay and angle chart.

## 2. Release gate per exercise (user chooses the numbers)

Each exercise is judged on its own pilot videos. A pooled average across
exercises would let a strong squat hide a weak bench press.

The table shows the honest claim (lower end of the 95% range) that a given
number of videos can support:

| Videos of one exercise | All counted right | 1 wrong | 10% wrong |
|---:|---:|---:|---:|
| 10 | 72% | 60% | 60% |
| 20 | 84% | 76% | 70% |
| 30 | 89% | 83% | 74% |
| 50 | 93% | 90% | 79% |
| 100 | 96% | 95% | 83% |
| 200 | 98% | 97% | 85% |
| 381 | 99% | 99% | 86% |

Options:

- **(a) Exact gate.** Show counts for an exercise only when the lower end of
  the exact-count accuracy range is at least **X%** on at least **N** videos.
- **(b) Beta gate.** Show counts labelled "Beta" when the lower end of the
  *within-one* accuracy range is at least **Y%** on at least **N** videos, and
  the exact-count accuracy is reported next to it in the app's About text.
- **(c) Evidence-only.** Never show a total; show detected rep boundaries as
  chart markers the user can inspect. Lowest claim, still useful for review.

Every option also requires: annotator agreement on that exercise at least as
good as the claimed accuracy (two people who disagree on 1 video in 10 cannot
support a 95% claim), and the abstention reporting in section 3.

**Recommendation: (a) with N ≥ 30 per exercise and X chosen by the user,
falling back to (c) for exercises that miss it.** Reasons: exact count is what
a lifter notices; 30 videos is round two of the pilot, so it is reachable;
"within one" hides the error lifters care about most (a missed last rep); and
(c) keeps value for the rest without overclaiming. The numbers X, Y and N are
the user's choice.

## 3. Abstention: when to say "not counted"

Signals already computed or cheaply computable from the pose trace:

| Signal | Meaning | Already exists? |
|---|---|---|
| Main-joint observation share | Share of frames where the main joint's angle is available | Yes (body-angles-2d unavailable reasons) |
| Observed angle range | Range of the main joint over the set | Yes (rule's 25-degree gate) |
| Unobserved stretches inside reps | Gaps that reset or split a cycle | Yes (rule state machine) |
| Threshold crossings never completed | Reps that reach the turnaround but never return | Measurable (undercount study) |

How thresholds are set: on the pilot's development share only, per exercise,
fixed before the held-out share is scored. The undercount study (STATUS
2026-11-22) shows why this matters: on the research videos, 19% of missed
reps had the main joint hidden and 17% had too little movement. Those are
exactly the cases to turn into "not counted" instead of a wrong number.

How abstention is reported, always as a pair:

- **Accuracy among answered sets** ("exact on 27 of 28 sets it counted"), and
- **Answered share** ("counted 28 of 30 sets").

A detector that abstains on everything is accurate and useless; reporting
only accuracy would hide that. The user should also choose a minimum answered
share (for example 80%) as part of the gate.

## 4. Which detector would ship

| | Rule detector (relative state machine) | Learned network (cycle-phase TCN) |
|---|---|---|
| What it is | Fixed thresholds on the main joint's angle, versioned config | Small sequence model trained on labelled traces |
| Port to the app | Rewrite in TypeScript; prove identical output with shared synthetic goldens, as the angle code already does | Needs an on-device inference runtime (a new dependency) and model file |
| Training data rights | None needed | **Models trained on the unlicensed research data cannot ship** (D-068). A shipped model needs licensed data or the pilot's consented recordings, plus a training decision |
| Explainability | Each rep traceable to threshold crossings | Needs extra work to show why a rep was counted |
| Current evidence | About half of dev sets within one rep on research videos | Similar; no clear win (STATUS) |

**Recommendation:** ship the rule detector first, per exercise, if it passes
the gate; treat a learned model as a later decision that also settles training
data rights. The undercount study suggests per-exercise thresholds may be
needed; those would be versioned config tuned on pilot development data only.

## 5. Privacy and storage options

Counts and evidence are computed on the phone from the pose trace; nothing is
uploaded. What happens afterwards is the user's choice:

1. **Session only** (like today's set links, D-039/D-066): the count lives
   while the clip is open and disappears on reload. No schema change.
2. **Save the count with a logged set:** store the number, abstention reason
   and rep timestamps (no pose trace, no video) in the workout record. Needs a
   schema version, backup/sync handling and an independent review.
3. **Fill the logged set's reps from the count:** only after explicit
   confirmation, never silently; the logged number stays the user's.

Recommendation: start with 1, add 2 only after counts prove useful.

## 6. Wording rules and failure cases

The app must never say or imply:

- that a count is certain ("exactly", "perfect", "verified");
- anything about form quality, safety, injury or effort;
- a confidence percentage for a single set (no calibrated per-set probability
  exists; the gate's accuracy is a population figure);
- that the camera view was checked, unless it was measured.

Concrete failure scenarios the design must handle:

- **Missed last rep:** a grinding final squat never returns fully to standing.
  The rule never sees the rest threshold, so it counts 7 of 8. Mitigation: the
  partial state shows "7 counted, 0:31–0:40 not judged" rather than "7 reps".
- **Bystander tracked:** another lifter walks through the frame and the pose
  model follows them. The angle trace jumps; abstain on the jump rather than
  count it.
- **Bench press from a low angle:** plates hide the far arm, observation drops
  below the threshold; the app says the elbow was hidden.
- **Touch-and-go push-ups:** reps never reach the rest threshold (47% of
  push-up misses in the research study). Expect this exercise to fail the gate
  until per-exercise thresholds are validated.
- **Setup movements:** unracking or walking out looks like a half rep. Labels
  exclude them; the detector must too, and the pilot measures it.

## 7. Verification before enabling any exercise

1. Synthetic tests: TypeScript detector equals the Python reference on shared
   goldens (bit-identical rep boundaries), including abstention cases.
2. Pilot evaluation per exercise with the predeclared gate: development share
   for thresholds, held-out share scored once; report exact, within one,
   answered share, rep-end F1 and annotator agreement with 95% ranges.
3. iPhone 12 Pro Max check (gate G5): processing time added by the detector,
   memory, and no change to battery or heat that the user notices on a
   3-minute video. One iPhone does not establish Android support.
4. Independent review of the detector port and the UI wording (analysis
   algorithm and user-facing claims).
5. STATUS entry with the measured numbers; the app's About text quotes them.

## 8. Open questions for the user

1. Which gate: (a) exact, (b) beta within-one, or (c) evidence-only?
2. The numbers: minimum videos N per exercise, accuracy bar X (or Y), and the
   minimum answered share.
3. Which exercises go first (round two of the pilot decides candidates)?
4. Storage: session only, save with the logged set, or offer to fill reps?
5. Is a later learned model worth collecting consented training data for, or
   should the product stay with rule detectors?
6. Who besides you labels pilot videos, so annotator agreement can be measured?
