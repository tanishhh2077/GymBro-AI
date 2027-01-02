# Lifting flow

Inherit [source guidance](../AGENTS.md). These are the screens of D-076: choose a
workout, arrange its list, log one set at a time, rest, summary.

- Black with ivory light in both appearances (D-078). Colors live in `lift.css`,
  not in the app's tokens.
- Every saved change goes through the workout store. A workout being arranged is
  a draft in memory; Start workout saves it whole.
- The rest clock is `WorkoutRestTimer`'s, kept mounted out of sight. Never add a
  second clock.
- `App.tsx` holds the one `BodyRoom`; a screen leaves room for the figure with
  `BodySlot` and never opens a second one.
- The screens must work without the 3D figure: no WebGL, a failed load, jsdom.
- Rules that suggest weights, days or exercises are plain arithmetic in
  `core/liftPlan.ts`. Do not sign them as Mitra's. What the person told Mitra
  changes a suggestion only through `core/mitraPlan.ts`.
