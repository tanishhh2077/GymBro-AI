# Build your body

Inherit [source guidance](../AGENTS.md). This is the screen behind Settings where
the 3D figure takes on someone's own measurements ([D-098](../../docs/DECISIONS.md)).

- For people 18 and over. Someone whose birth year makes them younger sees only
  the note, and everyone else says they are 18 or over before any number shows.
- Measurements live in the body log and personal details, which never leave the
  device. `localStorage` holds only the three choices in `shapeMemory.ts`.
- Save only numbers the person typed. An estimate is gray and is never saved.
- No score, ideal or target body, and no good or bad. Body fat is off until asked
  for and is always a range.
- Keep "Beta" beside the title, and keep the way back to the standard figure.
- The figure stops at about 17 kg/m². Never draw it thinner.
- The shape itself is `src/body3d/reshape/`. After changing it or a figure, look at
  both hands and the clothing edges up close, from very slim to very heavy, on the
  man and the woman. The tests cover the fingers, not the edges.
