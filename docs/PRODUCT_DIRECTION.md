# Product direction and user priorities

## Website and phone app — 2026-12-24

The user corrected the earlier phone-only direction: GymBro AI "should be both a
mobile and a website thing", with different strengths. On a phone in the gym,
people track weights and other things that are convenient there (the user also
named eating; the app has no food log yet). On a computer, the big screen suits
video analysis. A landing page replaces the pop-up tutorial. Recorded as
[D-072](DECISIONS.md#d-072-website-and-phone-app-with-a-landing-page).

## Product and design philosophy — 2026-12-01

This section records the user's direction from the current design discussion,
including repeated feedback that earlier interfaces felt plain, generic and
recognizably AI-generated. These are product goals, not claims that the current
app has achieved them. The original [product brief](PRODUCT_BRIEF.md) remains
unchanged; earlier Q&A below is retained as historical context.

- **Build a product that creates value.** GymBro AI should deliver useful,
  dependable benefits that make people want to use it. Attractive presentation
  and working features must support that value, with the care expected of a
  production product.
- **Make human-computer interaction central.** UI and UX should minimize the
  user's effort, stress and fatigue while maximizing useful output and benefit.
  Evaluate the whole task a person performs, including the steps, information
  and decisions required to complete it.
- **Give the interface a deliberate visual identity.** The user wants stronger
  graphics, layout, typography, depth and animation, and has rejected excessive
  flatness and familiar generated templates. The prominent tagline beside a
  dumbbell logo was a specific rejected treatment. Decorative branding and AI
  marketing copy do not establish a useful or distinctive product experience.
- **Treat appearance and function together.** Screens should look good and work
  smoothly. Interaction states, transitions and mobile layouts deserve the same
  attention as static screenshots. Visual polish must support completing real
  tasks reliably.
- **Learn from established professional practice.** Independently research how
  web and mobile developers use AI, design systems, components and layouts to
  produce strong interfaces. Use suitable maintained components and concrete
  references instead of repeatedly inventing a generic structure. Base44 and
  the open-source shadcn/ui repository were examples to investigate, not required
  platforms or an exclusive list; other suitable resources are welcome.
- **Use AI as a development aid with a high quality bar.** The user welcomes
  effective AI-assisted development, but expects the resulting product to show
  intentional design, coherent interactions and professional judgment.
- **Research and execute independently within the approved scope.** The user
  expects the developer to investigate alternatives, make justified choices and
  improve the product without requiring them to supply a perfect design prompt.

Apply this direction by reviewing actual user journeys and rendered web/mobile
interfaces, including touch and keyboard interaction, readable text, feedback,
failures and motion. These are practical evaluation criteria derived from the
goals above. A screenshot or passing software test alone does not demonstrate
reduced fatigue, real-phone performance or user adoption; record those outcomes
only when supported by appropriate evidence.

This clarification does not select a new business model, change the formal
product identity, authorize a public web release, or expand analysis claims,
media handling or account access. The existing [accepted decisions](DECISIONS.md)
and privacy and validation boundaries still apply. Implementation and verification
status belong in the existing status/handoff documents, rather than this section.

## Earlier product Q&A

Current clarification (2026-11-08): D-061 broadens the earlier Q6 bench-only answer
to six exercises for planning; it does not implement or approve their analyzers.
The [feasibility safeguard](engineering/FEASIBILITY_AND_RISKS.md) records the
proposed learned-model investigation and evidence-first ordering. Original Q&A
answers below remain historical user choices; TCN, model serving, new media flows
and numerical acceptance criteria still need their own scoped decisions.

2026-11-04. This records the user's answers, not a claim that these features
exist. Original PRODUCT_BRIEF remains unchanged; D-030 authorizes the next slice.
Hevy is a reference for familiar workout flows, with GymBro's own visual design
(Q10). Third-party integration remains unspecified. MCQs include a recommendation
and brief reason.

| Question | User choice |
| --- | --- |
| 1. Primary purpose | C: workout tracking and AI equally central |
| 2. Audience | D: mixed experience levels, simple defaults/optional advanced controls |
| 3. Analysis connection | D: set-linked and standalone analysis |
| 4. Home | B+C: equal Start Workout/Analyze Video actions above a compact dashboard; detailed charts belong in Progress |
| 5. Tracking scope | B: exercises/sets/reps/weights/routines/history plus timers, charts, personal bests and custom exercises; community deferred |
| 6. First public AI exercise coverage | A only: bench press; logging may cover other exercises |
| 7. Analysis timing | Post-video for now; live plus post-video is a future goal |
| 8. Accounts and sync | A: guest logging with optional accounts for backup and syncing; sign-up must not block a first workout |
| 9. Sync contents | A: workout records only; no video uploads |
| 10. Hevy resemblance | A: familiar workout flow with GymBro's own design |
| 11. Appearance | A: follow the phone's light/dark setting, with a manual override |
| 12. Exercise entry | A: searchable built-in exercise list plus custom exercises |
| 13. Next development priority | A: previous-set values, faster set entry and optional automatic rest timers |
| 14. After finishing a workout | A: summary of duration, exercises, sets and logged volume |
| 15. Set types | A: Regular and Warm-up |
| 16. Rest defaults | A: remember a duration for each exercise |
| 17. Finding past workouts | A: workout/exercise-name search and completion-date filters |
| 18. Progress periods | A: one/three/six months and All time |
| 19. Barbell loading | A: optional calculator with editable bar weight and plate inventory |
| 20. Finished workout corrections | A: name and existing logged set values with Save/Cancel |
| 21. Routine organization | A: search and name/creation-order sorting |
| 22. Rest completion | A: optional in-app sound/vibration where supported |
| 23. Training summary | A: seven-day workouts, sets, duration and unit-separated volume |
| 24. History browsing | A: optional calendar with day filtering |
| 25. Spreadsheet export | A: completed actual sets as CSV with units and types |
| 26. Workout notes | A: one optional workout note, editable during and after training |
| 27. Active exercise order | A: Move Up/Down while preserving logged sets |
| 28. Repeat completed workout | A: copy exercises into a fresh workout with previous values and zero logged sets |
| 29. Exercise detail | A: existing history, records and progress for exact name/unit |
| 30. Leaving changed forms | A: confirm before discarding changed inputs |
| 31. Routine target weights | A: optional target weight per exercise, separate from actual results |
| 32. Training consistency | A: weekly completed-workout counts for the last 12 weeks |
| 33. Workout names | A: suggest previous names while allowing custom names |
| 34. Effort per set | A: optional RPE 1–10 per set |
| 35. Supersets | A: group adjacent exercises as a superset |
| 36. Bodyweight exercises | A: optional weight; added or assisted load |
| 37. Progress goals | A: optional goal per exercise, progress from actual sets |
| 38. Rep counting from video | A: not yet; validate on the user's own videos first |
| 39. First-run onboarding | A: short skippable three-screen intro |
| 40. Unit display | A: converted unit shown beside weights, display only |
| 41. Health app export | A: not now; revisit after the phone session |
| 42. Calculator equipment | A: named device-local bar/plate profiles |
| 43. Running rest adjustment | A: minus/plus 15 seconds |
| 44. Custom rest | A: custom minutes/seconds alongside presets |
| 45. Favorite exercises | A: device-local starred exercises first |
| 46. Equipment filtering | A: built-in equipment filters, custom names searchable |
| 47. Permanent help | A: searchable logging/routines/backup/video reference |
| 48. Backup reminders | A: optional weekly in-app reminder with backup/snooze/dismiss |

Q42–Q48 are implemented under D-060, separately from D-058 training detail.

Q20–Q25 were accepted together with an explicit instruction to build all
recommended options. Tasks32–37 implement them under D-051–D-056.
Q26–Q33 are implemented as Tasks38–45 under D-057.
Q34–Q41 were accepted with "start with recommended" (D-058); Q34–Q37, Q39 and
Q40 are implemented as Tasks46–51. Q38 and Q41 are deferred. Q42–Q48 use
D-060; Q49–Q56 phase 1 uses D-059. New questions resume at Q57.

Q17–Q19 were accepted together. Tasks27–29 integrate their three separate agent
branches under D-046–D-048. Questions can resume at Q20.

Q14–Q16 were accepted together on 2026-11-06 with "start with all the recommended".
Task26 implements them under D-045. Rest defaults are device-local and scoped to
guest/account use. Summary volume includes warm-ups and personal records use
Regular sets. Continue questions at Q17.

Q10–Q13 were answered together on 2026-11-05. They are accepted product choices.
The next feature priority is everyday workout convenience from Q13. Theme
controls and the exercise catalog are accepted follow-on work. These answers
describe intended behavior, with implementation status recorded in HANDOFF.

After Q7 the user explicitly said to start building while they are busy, then
resume questions in an hour. A one-time thread follow-up
`resume-gymbro-ai-design-q-a` is scheduled for about 23:28 America/Chicago.
Resume at Q8, one MCQ at a time. More design/product choices remain open.
At the user's subsequent Codex-limit handoff to Claude, this automation was
paused so it consumes no further Codex usage. Claude resumes questions when the
user is available; no automatic Claude reminder has been created.
The user then cancelled that handoff ("False alarm, continue working where you
left off"). Codex resumed the unchanged task and restored the original one-time
Q&A follow-up; the seven accepted answers and remaining scope are unchanged.

## Bounded next implementation

Task 14 delivers manual, rep-based local workout logging and history, with Home
actions and the existing standalone video screen. It does not claim the whole
tracking wish list, set-linked analysis, live analysis, or validated bench findings.
Task 19 (D-039) later added session-only set-linked analysis for bench-press sets.
Builder defaults: existing visual tokens/system font; provisional three-view
navigation; visible lb/kg selection for each new workout, initially lb (US-first
direction), no conversion; local IndexedDB only. Q8 now selects guest use with
optional accounts and sync as the future direction. D-044/Task25 now supplies
the Supabase email-code client, manual sync and backend SQL. Cloud setup and
real service/device verification are pending. Q9 limits sync to workout records.
Guest-data
migration, unit preference, local video acquisition/retention,
routines, metrics and final styling remain Q&A topics.

Keep workout records separate from AI/media data. No videos, frames, landmarks,
object URLs, form scores, server transfer or third-party integration is persisted.

Q&A resumed around23:29 Chicago after Codex resumed. The user answered Q8 "A",
then confirmed "Clear" after the explanation. D-031 records that accepted
direction. The user then answered Q9 "A", confirmed "Clear bro now work", and
asked to resume development. Continue at Q10 when Q&A next resumes; do not stop
routine development for further MCQs. Recommendations are not decisions.
The one-time Codex follow-up is fulfilled and paused to avoid duplicate prompts.

Task15 adds a bounded manual rest timer from Q5's accepted tracking wishlist.
Builder defaults: 90 seconds initially; 30/60/90/120/180/300-second choices; manual
start/pause/resume/reset; retained between screens for the active workout only.
No automatic start, reload persistence, sound or background notifications in this
slice. The limit is visible in the UI. Remaining preferences stay open.

After Task15 completion, the user explicitly approved the proposed saved-routine
features with "Yes create all of that" (D-034): create/edit/delete, ordered
exercises, optional set/rep targets and a fresh workout with zero completed sets.
Task16 implements that local slice, keeping targets separate from actual logged
work. Q&A still resumes at Q10 when requested, without blocking approved work.

The user then said "ok keep building the next things". D-037 selects Task17
progress/records from Q5's roadmap. Builder-defined metrics are heaviest actual
set, most reps in an actual set, best reps at each entered load and a chart of
the heaviest set per completed workout. Exact saved name/unit groups and
ordinal workout spacing are explicit first-version choices. Task17 now implements
this local slice. It adds no persisted derived metrics or media data.
