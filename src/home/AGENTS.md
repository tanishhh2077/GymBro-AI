# Home

Inherit [source guidance](../AGENTS.md). This is the phone Home of D-075 and D-086:
the body, one line about what is next, Lift and a small Check form.

- Black with ivory light in both appearances, like the lifting screens. Shared
  pieces come from `lift/lift.css`; `home.css` holds only what Home adds.
- The body is the way to progress. Every muscle also has a button, because the
  figure is hidden from screen readers and may not be drawn at all.
- The line and its reasons are plain rules in `core/nextUp.ts` and
  `core/muscleProgress.ts`, with what the person told Mitra applied in
  `core/mitraPlan.ts`. Only the [Ask Mitra](../mitra/AGENTS.md) sheet speaks as Mitra.
- A wide window shows [desk](../desk/AGENTS.md) instead.
- Nothing shows for the heart or the brain until there is real data for them. Their
  sheets are in [health](../health/AGENTS.md).
- "Meet the future you" opens [the two futures](../future/AGENTS.md) once a workout is
  logged, and steps aside during a workout.
- `HomeStat` sits in the app's top bar, beside Settings.
