# App opening and first-time setup

Inherit [source guidance](../AGENTS.md). These are the screens of D-075: the body
wakes up, setup asks its questions once, a greeting leads Home. `Details.tsx`
opens the same questions one at a time from Settings.

- They share the lifting screens' look (`lift/lift.css`) and figure (`BodyRoom`,
  which `App.tsx` holds for all of them).
- Every question can be skipped, and nothing here may hold someone up: no WebGL, a
  slow load, no connection and a failed save all lead on.
- `training` syncs. `about`, including areas to work around, stays on the device.
- Save only what was answered, over the latest saved record.
- The figure fills the screen for the opening and greeting. Beside a lot of text
  it shows head and shoulders only.
