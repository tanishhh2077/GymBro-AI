# The laptop Home

Inherit [source guidance](../AGENTS.md). In a window of 1024 by 560 or more, this takes the place of the
phone's [Home](../home/AGENTS.md): the body on the left, progress on the right, and one slider through
the weeks that moves both (D-075). It loads only there.

- One number, the week, drives the red muscles, every figure and every chart. Do not add a part that ignores it.
- The numbers come from `core/trainingYear.ts`, and follow the same lift for each muscle as the phone.
- A week without a lift repeats the one before; the time before its first set is empty, never zero.
- Apple Health and the body log do not sync, so no heart, sleep or body shape shows here until there is real data.
- The lines about a week are plain facts from the log. Do not sign them as Mitra's.
- What is next comes from `core/mitraPlan.ts`, as on the phone; only the Ask Mitra sheet speaks as Mitra.
- Everything fits a 1024 by 600 window without page scrolling; the panel scrolls by itself when text is large.

## The laptop pages

- `pages.css` lays out the pages that have a tab bar on a phone (D-102). App adds `app-desk-page` only in a laptop
  window, so a rule there never reaches a phone. `DeskBar` takes the place of the tab bar.
- History passes `wide` to the phone's component; Progress has `DeskProgress.tsx`, which shows the phone's `ExerciseDetail`.
- Choosing a row keeps focus on it. The list has the page's `h1`, so what shows beside it starts at `h2`.
- Look at a change in WebKit too: an empty date field there shows today's date.
