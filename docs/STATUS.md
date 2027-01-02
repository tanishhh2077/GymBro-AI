# Current project status

Updated: 2027-01-01 (America/Chicago).

For a new session in either Claude Code or Codex, start with [HANDOFF.md](HANDOFF.md).
This file retains detailed evidence/history; the compact handoff avoids loading
the full record on every task. Work runs in whichever provider has more remaining
usage, and these documents are the only handoff; see D-016 in
[accepted decisions](DECISIONS.md).

## Current stage

### 2027-01-02 - Deadlift and bench press in Check your form (D-106)

Claude Code (Opus 5.6). A deadlift or bench press is counted, played on the 3D body and
gets a plain takeaway, or is refused with a reason.

- **Evidence, from 78 internet clips with reps marked by eye by Claude.** The rule was
  set on 22 of them. Of 12 deadlift clips, 4 got the right total, 4 got one fewer with a
  note that one more stand may be a rep, and 4 were refused. Of 10 bench clips, 6 were
  right and 4 were refused. On the other 56 clips two deadlifts got an answer, both right,
  and nothing else was counted as either lift.
- **Limits.** No bench press outside the 22 got an answer, so the bench count has no fair
  test yet. The bench rule was loosened once more afterwards, for a camera at an angle;
  that changed no answer on the 78 clips. No real video had a slower or shorter rep that
  was named: of 36 reps slowed down in the data, 16 were named and none wrongly. No
  iPhone video was tried. One clip filmed from the feet is still named a squat.
- From straight beside the bench, big plates hide the near arm and the app refuses.
- **Wrong totals without a note can happen**, though no clip showed one. Standing up
  without the bar before the last deadlift adds a rep. A bench rep about a quarter as
  deep as the others is missed; a half-deep one makes the app refuse. "How this works"
  says both.
- A fresh Claude session reviewed the pull request on 2027-01-02 and found those two
  limits. Both are now written down and held in tests, not fixed.
- Checks in a cloud session on Node 22: see the pull request. Screens looked at at
  390 x 844 and 1280 x 800, with a made-up video.

### 2027-01-02 - Goals by what you train for, and the future you speaks (D-105)

Claude Code (Opus 5.6). Ask Mitra has "Goals that change with your body" for seven
paths, and "Meet the future you" speaks and shows the same goals.

- Checks in a cloud session on Node 22: see the pull request.
- Limits: made-up logs only, not seen on a phone. Nobody has tested whether people
  reach the goals. Runs and swims need Apple Health to be ticked off.

### 2027-01-02 - One look and simpler phone screens (D-104)

Claude Code (Opus 5.6). The whole phone app was walked through as a new user and with
twenty weeks of workouts. Every screen now has the black and ivory look, long
explanations open on a tap, dates read like a person wrote them, and pages opened from
Settings share one way back.

- Checks in a cloud session on Node 22: see the pull request. Looked at in Chromium at
  390 x 844 and 320 x 568.
- Limits: not tried on a real phone. The Android suite's system bar case was rewritten
  and has not been run. Android's own code for the old Light/Dark choice is still there,
  unused.

### 2027-01-02 - Muscles with depth and smooth fibers, app and landing page

Claude Code (Opus 5.6). The red fibers ran in zigzags, worst on the back. They are now
looked up at every pixel from one chart that the app and the landing page share, the
squat shows them too, and pale tendon patches are gone. Lit muscles also have real
depth now: bellies, grooves and bundles that catch the light. A second pass then fixed
what still looked torn or unfinished: the edges between muscles, tendon ends, the middle
of the body and the ribs. A third made the strands uneven and separate, with a soft shine
and tan tendons, gave the top and shorts a real knit with hems, and stopped the arm's red
from spilling onto the ribs. How it works:
[BODY_FIGURE.md](BODY_FIGURE.md#the-fibers-on-lit-muscles).

- Checks in a cloud session on Node 22: 4,101 unit tests, lint, both builds, and the 17
  browser tests of the screens with a figure. Every muscle looked at up close, standing
  and in the squat, on the man and the woman, and the bench press and deadlift looked at.
- Limits: the lit muscles cost the graphics chip more than before, and speed and look
  were not tried on a real phone or in Safari.

### 2027-01-02 - The landing page (D-102)

Claude Code (Opus 5.6). `site/` holds the landing page as a site of its own, with the
app's muscle areas and approved hands. It is not public.

- Checks in a cloud session on Node 22: 4,090 unit tests, lint, the app build and the
  site build. Looked at in Chromium at phone and laptop sizes, and both hands up close
  in every lift, on the man and the woman.
- Limits: not tried on a real phone or in Safari. The app's browser suite was not run,
  since no app code changed.

### 2027-01-01 - Clearer health, privacy and estimate wording

Claude Code (Opus 5.6). Help has a health and safety topic and every package
notice. Mitra sends more warning signs to a doctor or emergency number, and no
longer says a sore area works normally again. Screens say what isn't uploaded
instead of that it stays on the device, because a phone's own backup can hold it.

- Checks in a cloud session on Node 22: unit tests, lint, build and the browser
  suite pass.
- Limits: no doctor or lawyer has read the words, and nothing was run on a phone.

### 2027-01-02 - Muscle areas drawn for Sorma (D-101)

Claude Code (Opus 5.6). `male.body` and `female.body` hold new muscle areas and swells.

- Checks in a cloud session on Node 22: 4,049 unit tests, lint, build and the browser
  tests of every screen with a figure, then the figure tests again with D-100. Both
  hands were looked at up close in every lift, on the man and the woman.
- Limits: not seen on a phone. The baked shading was worked out on the earlier,
  almost equal shape.

### 2027-01-02 - The two futures have their own shapes (D-100)

Claude Code (Opus 5.6). On "Meet the future you" each body now has the size its
training is likely to give, drawn to scale, on the standard figure or the person's
own shape. `Reshaper.fit` takes a growth, and the stage can hold two shapes.

- Checks in a cloud session on Node 22: see the pull request.
- Limits: averages from studies of mostly young beginners, never checked against a
  real person's tapes, and not tried on a phone.

### 2027-01-01 - Sore spots, life, desk and past self (D-099)

Claude Code (Opus 5.6). People can mark a sore spot and share its history, tell
Sorma about exams, travel, fasting or a period, follow a two-minute routine after
sitting, and play a filmed squat beside one they kept earlier.

- Checks in a cloud session on Node 22.24.0: unit tests, lint, build and the
  browser suite pass. A fresh independent review found nine problems; all are
  fixed, with tests for the rules and the stored data.
- The screens were looked at in Chromium in Dark and Light, on small, normal and
  sideways phones.
- Limits: the squat pair was only tried with made-up joint positions, not a real
  video, and nothing was run on a phone. Nothing measures sitting. Squats deeper
  than the figure's lowest pose look alike.

### 2027-01-01 - Build your body (D-098)

Claude Code (Opus 5.6). The 3D figure takes on someone's own height, weight and
tape measurements, for people 18 and over. Nothing new is stored or sent.

- Checks in a cloud session on Node 22.24.0: `npm test` 3986 passed, 2 skipped;
  lint; build, after merging D-093 to D-097; GitHub's browser and mobile checks on the
  branch. Self-reviewed.
- Both hands were looked at up close on the man and the woman, from very slim to
  very heavy, and the screens at 390 x 844 and 320 x 568 with larger text.
- Limits: on very heavy or unusual bodies the shoulders can miss their number by 1 to
  4%. One change takes 0.06 to 0.2 seconds on the cloud machine; nothing was run on a
  phone. In landscape the figure is hidden, as on the lifting screens.

### 2027-01-01 - Squat replay on the 3D body (D-097)

Claude Code (Opus 5.6). Analyze names a squat, deadlift or bench press, replays a
counted squat set on the 3D figure beside the video, and says which rep was
clearly higher or deeper, marked as a test. Independently reviewed; its five
findings (lunges named as squats, depth after the lifter moves nearer, reps not
compared, the guess showing while labeling, triceps extensions) are fixed with tests.

- Real footage: one whole-body barbell squat clip was named right. Its first 14
  seconds were counted and replayed in step; the whole 20 seconds were refused.
  Eight clips without whole legs in view were left unnamed.
- Limits: naming deadlifts and bench presses has only synthetic tests. No iPhone
  video or phone was tested.

### 2027-01-02 - Laptop pages, and a first look in WebKit (D-103)

Claude Code (Opus 5.6). History, Progress and Check form have a laptop layout, with the
same top line as Home.

- Checks in a cloud session on Node 22.24.0: `npm test` 4093 passed, 2 skipped;
  lint; build; 126 browser tests in Chromium, and the four laptop tests in WebKit too.
  Self-reviewed.
- Looked at with made-up workouts in Chromium and in Playwright's WebKit 27.2 on Linux,
  from 1024 x 600 to 1920 x 1080 and with larger text. Check form was tried with the
  fixed test clip and a made-up squat.
- Limits: that WebKit shares Safari's engine but is not Safari on a Mac, which draws
  fonts, date pickers and 3D with Apple's own parts. Not run on a real laptop or with
  a real account.

### 2027-01-01 - The laptop Home (D-096)

Claude Code (Opus 5.6). In a wide window, Home shows the body beside each muscle's
main lift, and a slider through up to a year of weeks moves both.

- Checks in a cloud session on Node 22.24.0: `npm test`
  3933 passed, 2 skipped; lint; build; 119 browser tests. Self-reviewed.
- Looked at in Chromium with a software renderer and made-up workouts, on the man and
  the woman, at 1440 x 900, 1280 x 720, 1024 x 768 and 1920 x 1000.
- Limits: not run in Safari or Firefox or on a real laptop, and never with a real
  account's synced workouts. History, Progress and Analyze keep the phone's layout.

### 2027-01-01 - Meet the future you (D-095)

Claude Code (Opus 5.6). Home opens two likely versions of the person side by side,
with a range for a lift under each, choices to try, goals and a look back at what
earlier estimates would have said. Rules in [FORECAST.md](FORECAST.md).

- Checks in a cloud session on Node 22.24.0: see the pull request. Looked at in
  Chromium at 390 x 844, 320 x 568 with larger text, and landscape. One fresh
  review by a separate Claude session; its findings are fixed.
- Limits: tried on made-up logs only, never on a real person's or on a phone.

### 2027-01-01 - Sleep debt and the day's energy (D-094)

Claude Code (Opus 5.6). The Sleep sheet on Home opens on Today: sleep debt, the
day's energy line, the best time to lift and when to be asleep. The light on the
body follows the line. After short sleep the next workout is offered with fewer sets.

- Checks in a cloud session on Node 22.24.0: `npm test` 3896 passed,
  2 skipped; lint; build; the health, Home and Mitra browser tests, all after
  combining it with Mitra.
- One fresh read-only review. Fixed: a lighter day became the next plan, the line
  jumped at midnight, nights in two parts and long naps set the wrong waking time, an
  early morning read as past bedtime, and six hours counted as short for someone who
  needs little. Left: a check at 3 AM takes the sleep so far for the whole night.
- The screens were looked at in Chromium with made-up nights at 390 x 844 and
  320 x 568 with larger text.
- Limits: the energy line is a published model of an average person, not checked
  against anyone's real alertness. Nothing was run on a phone or on real Health records.
### 2027-01-01 - Mitra, the first version (D-093)

Claude Code (Opus 5.6). Ask Mitra answers from plain rules, moves and eases
workouts, works around sore areas and remembers, with an undo. The iPhone's AI or a
pasted OpenAI or Anthropic key covers the rest. Setup asks how Mitra should talk.

- Checks in a cloud session on Node 22.24.0: `npm test` 3866 passed, 2 skipped;
  lint; build; 108 browser tests. After that browser run, the safety wording and
  key removal changed; the Mitra browser test was run again at 320 x 568 with
  larger text. Self-reviewed.
- The screens were looked at in Chromium in Dark and Light at 390 x 844.
- Limits: no real AI has answered yet. The cloud blocks OpenAI and Anthropic, and
  Apple's AI needs an iPhone 15 Pro or newer. Nothing was run on a phone.

### 2026-12-31 - Apple Health on the phone (D-092)

Claude Code (Opus 5.6). A small native reader brings sleep, heart, movement, food
and body records into memory. Home names sleep and the heart beside the figure and
opens a sheet for each; Settings has a page with the latest of everything.

- Checks in a cloud session on Node 22.24.0: `npm test`
  3825 passed, 2 skipped; lint; build; 110 browser tests, after merging D-088 to D-091.
  Self-reviewed.
- The screens were looked at in Chromium with made-up records at 390 x 844,
  320 x 568 with larger text, and landscape.
- Limits: the Swift compiles on GitHub's Mac but has never read a real Health
  library. Whether a free Apple ID and a sideloading tool give the app the Health
  permission is unknown. Nothing was run on a phone.

### 2027-01-01 - Corrected mistakes stay corrected (D-091)

Claude Code (Opus 5.6). `AGENTS.md` now opens with a list of what the user has
already corrected, and tests catch the parts they can. No app code changed.

- Checks in a cloud session on Node 22.24.0: `npm test` 3783 passed, 2 skipped;
  lint; build. Tried on the landing page branch while it had the older hands,
  where the checks failed as intended. Self-reviewed.
- Limits: how hair, metal, shadows and hands look still needs a person's eyes.

### 2026-12-31 - Exercises not to suggest (D-090)

Claude Code (Opus 5.6). "Don't suggest this" on an exercise swaps it for another one
for the same muscle and keeps it out of the workouts Lift builds or offers next.
Settings, You and your plan lists the marked exercises. Saved data is now schema 8,
which needs a new Supabase migration.

- Checks in a cloud session on Node 22.24.0: `npm test` 3772 passed, 2 skipped;
  lint; build; 105 browser tests. The migrations and `supabase/tests/sync.sql` passed
  on a local PostgreSQL 16; `npm run test:sync-db` itself needs Docker and was not run.
  The screens were looked at in Chromium at 390 x 844 and 320 x 568 with 125% text.
- A fresh independent review found no data loss or sync defect. Fixed from it:
  other spellings of a marked exercise, marks in a plan day, an edit made while a
  mark is saving, and a browser test's schema number.
- Limits: not run on a phone or in the native apps. Account sync needs the new
  migration in the user's Supabase project.

### 2026-12-31 - History, Progress and Analyze in the new look (D-089)

Claude Code (Opus 5.6). These screens, the workout summary and the correction form
now share Home's black and ivory. No saved format, count or analysis changed.

- Checks in a cloud session on Node 22.24.0: `npm test`, lint, build and the
  browser suite. Screens were looked at in Chromium with synthetic workouts and a
  synthetic pose at 390 x 844 in Dark and Light, 320 x 568 with Larger text, and
  1280 x 800. Self-reviewed.
- Limits: not run on a phone, in WebKit, in the native apps, with a screen reader
  or over a real lifting video.

### 2026-12-31 - Sign-up, Settings and account in the new look (D-088)

Claude Code (Opus 5.6). These screens now share the black and ivory look and the
3D figure of setup and Home. No saved format or account behavior changed.

- Checks in a cloud session on Node 22.24.0: `npm test` 3743 passed, 2 skipped;
  lint; build; 103 browser tests. The screens were looked at in Chromium against
  a stand-in account service at 390 x 844 in Dark and Light, 320 x 568 with 125%
  text and landscape. Self-reviewed.
- Limits: not run on a phone, in WebKit, in the native apps, with a screen reader
  or with the real account service.

### 2026-12-31 - The app is named Sorma (D-087)

Claude Code (Sonnet 5.6). Every place that showed Narova now shows Sorma, and
exported files start with `sorma-`. Identifiers for saved data did not change.

- Checks in a cloud session on Node 22.24.0, after merging the new Home: `npm test`
  3742 passed, 2 skipped; lint; build; 103 browser tests. Self-reviewed.
- Limits: native apps not built here and nothing run on a phone.

### 2026-12-31 - The phone Home (D-086)

Claude Code (Opus 5.6). Home is now the 3D body with one line about what is next,
Lift and Check form. A tap on a muscle shows how its main lift is going. One figure
is shared by the opening, Home and Lift. No saved format changed.

- Checks in a cloud session on Node 22.24.0: `npm test` 3742 passed; lint;
  build; 103 browser tests. The screens were looked at in Chromium at 390 x 844 in
  Dark and Light, 320 x 568, landscape and 1280 x 800, and without the figure.
  Self-reviewed.
- Limits: not run on a phone, in WebKit or in the native apps, so how smoothly the
  figure moves between Home and Lift on an iPhone is unknown. The Android smoke
  script was updated for the new Home but not run.

### 2026-12-31 - The app opening and first-time setup (D-085)

Claude Code (Opus 5.6). The app opens on the 3D body waking up, asks its setup
questions once, greets by name and goes Home. Lift follows the chosen plan and
goes easy on named areas. No saved format changed: the answers use schema 7's
`training` and `about`.

- Checks in a cloud session on Node 22.24.0: `npm test` 3684 passed; lint;
  build; 99 browser tests. The screens were looked at in Chromium at 390 x 844,
  320 x 568 with 125% text and landscape. Self-reviewed.
- Limits: not run on a phone, in WebKit or in the native apps, so how smoothly
  the opening plays on an iPhone is unknown. The Android smoke script was updated
  for the new route but not run. The wait for the first sync was tested with a
  stand-in, not the real service. The list of lifts per sore area was not reviewed
  by a professional.

### 2026-12-28 - The lifting flow (D-084)

Claude Code (Opus 5.6). Lift now opens the approved flow: choose, arrange by
dragging, one set at a time, automatic rest, summary. The older one-page form
stays behind "Full form". No saved format changed.

- Checks in a cloud session on Node 22.24.0: `npm test` 3665 passed; lint;
  build; 93 browser tests. The screens were looked at in Chromium at 390 x 844,
  320 x 568 with 125% text, landscape and desktop width. Self-reviewed.
- Limits: not run on a phone, in WebKit or in the native apps. The Android smoke
  script was updated for the new route but not run. A rest gives no alert while
  the phone is locked. The start-up script is 521 kB, over Vite's 500 kB notice.

### 2026-12-27 - Storage, sign-up and automatic sync (D-083)

Claude Code (Opus 5.6). Schema 7 adds timed sets, more measurements, personal
details and training answers. The app opens on sign-up when a service is
configured, merges two devices without asking and syncs by itself, and can
delete the account. The guest-copy, sync-preview and conflict screens are gone.

- A fresh Claude session reviewed the branch: no critical finding, three
  important ones (a set lost when one device timed an exercise, a discarded
  workout returning after a lost answer, records left after deletion) and three
  small ones. All six are fixed with tests; the fixes were self-reviewed.
- Checks in a cloud session: 252 test files, 3611 passed, 2 skipped; lint;
  build; 84 of 84 browser tests; SQL checks on local PostgreSQL 16. The screens
  were used in Chromium against a synthetic service, in Dark and Light.
- Hosted database: the final structure is in the user's Supabase project, its
  function bodies match the repository, and nine access, write and deletion
  checks passed with synthetic identities in a rolled-back transaction. Its
  linter warns that signed-in users can call the write and deletion functions,
  which is intended.
- Limits: no real email, hosted sign-in, phone, screen reader or Android
  emulator run. Sign-up there waits for an email sender.

### 2026-12-27 - The 3D body in the app (D-082, first step)

Claude Code (Opus 5.6). Settings has a new "3D body" screen: a sculpted man or
woman wakes up, turns with a drag or the arrow keys, lights one of six muscle
groups by tap or button, and does back squats. `src/body3d/` draws it; sources,
licences and the file format are in [BODY_FIGURE.md](BODY_FIGURE.md), and the
credits are in Help. Reduced motion shows the figure without waking or repeating.

- The user ran a test page three times in Safari on their iPhone. The third run:
  about 60 frames a second waking and turning, about 55 squatting, lighting
  muscles and up close, no freeze. They approved the hands.
- Since that run: simpler shadows, fewer triangles in close views, a quicker step
  down when pictures come late, and smaller files (about 2 MB a figure).
- Checks: `npm run test:browser` 86 passed; lint; build; `npm test` 256 files, 3642 passed, 3 skipped.
  The new browser tests also pass in WebKit on Windows. The screen was looked at
  in Dark and Light at 390 x 844.
- Another Claude session read the code for pull request 8. Its three findings were
  fixed: a phone held to 30 frames a second (Low Power Mode) keeps full quality, a
  mouse press let go outside the figure ends, and a device that refuses to start
  drawing is told so without a useless retry.
- Limits: the changes since the third run are not timed on a
  phone, and the body has not run inside the installed app on any phone. A
  five-minute heat run was never done. Bench and deadlift figures exist outside
  the repository; the deadlift bar passes through the legs and must be fixed
  before it ships.

### 2026-12-27 - First clean-up and the name Narova (D-082)

Claude Code (Opus 5.6). Removed the development-only Endurance and coach demo
screens with their Vega client, dev proxy and request plumbing (about 8,000
lines, half of them tests). "Label reps" is in development builds only. The names
Narova and Mitra live in `src/core/names.ts`, and `names.test.ts` holds the page,
manifest and native projects to it. Exported files now start with `narova-`; old
backups and routine files open as before because their formats are unchanged.

- Checks on GitHub's runners at `d036c5e`, after merging master at `5653df2`: 253
  test files, 3619 passed, 3 skipped; lint; build; 84 browser tests; Android
  debug APK, unsigned iOS package and iPhone simulator start-up, which showed
  "Welcome to Narova". Later commits change documents only.
- Limits: self-reviewed. The changed screens were not looked at as rendered
  pictures, because this session could not install the app's packages. The
  Android emulator suite was edited (cases 3 and 5) but not run, and it no longer
  covers sharing several files at once.

### 2026-12-27 - Dropped-character guard checks composed and dragged text

Claude Code (Opus 5.5) ran one Opus 5.5 agent on two gaps the input
guard review found; the same independent reviewer checked it twice.

- `useDroppedInput` now checks text dropped into a number field as a
  paste, and checks IME-composed text at compositionend (both engines
  commit before compositionend; WebKit order read from
  `Editor::setComposition`). "22,5" composed or dragged in Chromium
  saved 225 unflagged before; it is now flagged and the save refused.
  Compositions that add no digit count as kept only for "-+.eE" text.
- Review: no path to a wrong saved number; one Low (the comment and
  WebKit replays assumed the opposite event order) fixed in bba49f4,
  re-reviewed clean. New false flags are the safe kind (a blur during
  a composition, a cancel that leaves "2,5").
- Android smoke case 7 now composes "22,5" (refused) and "22.5" (saved)
  through CDP in the WebView.
- Checks on the branch tip, Node 22.23.2: `npm test` 267 files, 3994
  passed, 3 skipped; lint and build pass; `npm run test:browser` 89
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 3
  skipped; Android smoke `--only-input` on emulator-5556: cases 1 and 7
  pass. Not checked: a real IME (Gboard or iOS); WebKit composition is
  replayed from source order only.

### 2026-12-27 - Defect hunts: Progress and body log, plates and library, Settings and Help, start-up and storage, input guard

Claude Code (Opus 5.5) ran four Opus 5.5 defect-hunting agents and one
on small backlog fixes, resumed after a usage-limit stop and rebased on
the December decision commits. Each fix was reproduced first and has a
test that failed before it. Start-up and storage and the shared input
guard had fresh independent reviews and re-reviews; no branch changes
the saved data format, schema, migrations or revision rules. Home and
the intro were not hunted further, since D-075 and D-078 replace them.

- Progress and body log: focus no longer falls to the page after the
  last Show more, Back from an exercise with no rows left, or Show all
  time; same-date body entries get distinct names; the body trend says
  its points are evenly spaced.
- Plates, warm-ups and library: a typed exercise note is no longer
  refused (and lost) after another exercise's note is saved; library
  search matches accents stored either way; focus stays in the plate
  calculator, warm-up ramp and library list when their controls go.
- Settings and Help: a text size the device refused to store survives
  reopening Settings; Help search matches either apostrophe; a tap
  beside the intro keeps focus in it, and an intro taller than the
  screen scrolls.
- Start-up and storage: a full device says it is out of space instead
  of "reload and retry" (review Medium: WebKit reports quota on the
  put request, so the request's own error is now read; fixed before
  integration); rescue, safety copy and crash screens keep focus; the
  safety copy says its outcome and offers no Restore when nothing would
  be added.
- Input guard (`useDroppedInput`): a model start-up failure leads with
  a plain sentence, raw detail under Details; "1 matching exercise"; a
  comma Chromium drops over a selection is now flagged; a "-" or "."
  retype clears the flag only once the field holds exactly what was
  typed since (review Low: the first version let a dropped comma save
  after an overtyped "-"); arrow-key stepping no longer clears a flag
  (review Low, present since 2026-12-23).
- Checks on the stack tip, Node 22.23.2: `npm test` 267 files, 3960
  passed, 3 skipped; lint and build pass; `npm run test:browser` 89
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 3 skipped.
  Android smoke `--only-input` on emulator-5556: cases 1 and 7 pass, 2-6
  not run. Not checked: phones, phone keyboards beyond the emulator, a
  real full disk, screen readers.

### 2026-12-26 - Squat count in development builds (D-081, PR 5)

Claude Code (Opus 5.6). `src/core/repFindings.ts` counts back squats from knee
angle, hip height and shoulder height, and refuses when they disagree.
`SetFindings` shows the count under the replay in development builds only.

- Held-out check, rule frozen and reps marked by eye first, scored once: 18 new
  Pexels clips and 36 edits of them with one very shallow rep. It counted 24:
  22 right and 2 one short, both with the note. It refused 30, 25 of them edits.
  The version before gave 10 silent wrong totals on the same edits.
- Clips used while building: 126 of 126 counts right, out of 206.
- A fresh independent review found silent misses at the ends of a set. They now
  refuse or show the note, and the reviewer rechecked that. Known gaps are in
  D-081.
- Limits: one labeler, few weighted sets, no iPhone video, edits rather than
  naturally shallow reps, back squat only.
- Checks: see PR 5.

### 2026-12-26 - Defect hunts: backup and import, History, timer and routines, reps fields, Analyze, accounts

Claude Code (Opus 5.5) ran five Opus 5.5 defect-hunting agents, one per
area, and a sixth on number fields one hunt found unwatched. Each fix
was reproduced first and has a test that failed before it. Backup and
import, Analyze and accounts had fresh independent reviews; no branch
changes the saved data format, backup, sync, revision rules, the model
or the analysis code.

- Backup and CSV import: the restore preview says records are "to add"
  (it said "added" before saving), no longer calls differing goals and
  notes "already on this device", says when a backup has no records,
  and labels an imported workout's time as its local start (it showed
  UTC, so the next day). A ready preview takes focus only if focus was
  still on the file field; a preview closed by a save refocuses the
  section heading. Review: no High or Medium; its Low and two focus
  concerns were fixed.
- History: a saved correction no longer flashes a false "Saved workouts
  changed" alert; search matches names that read the same on screen
  (double spaces, decomposed accents, invisible characters).
- Rest timer and routines: focus stays in the timer after Reset or a
  rest that ends; routine sharing scrolls into view when it opens; the
  100th exercise takes focus; routine set and rep targets flag a dropped
  character ("8,12" saved 812).
- Reps fields: Log set, warm-up rows, the correction editor and goal
  reps flag a dropped character and refuse the save, and so does the
  CSV import's UTC offset (each saved 812 or a wrong offset before).
- Analyze: a processing failure message grows the player and paints
  above the video (the first fix hid it under the frame; review High,
  fixed in 3c159cf and checked with elementFromPoint on three fixtures);
  chart dots stay round; "1 matching exercise"; the video is "Selected
  video", not "Uploaded video"; mark keys are ignored while any modal
  is open.
- Accounts (stubbed network only): focus returns to the pressed button
  after each request; a sign-in or sign-out says which library opened,
  or that it could not be opened; an offline or 5xx code check says to
  verify the same code again instead of requesting a new one; Sign out
  lines up at 320 px; a successful sync no longer flashes a false stale
  warning. Review: no High or Medium; two Lows fixed.
- Checks on the stack tip, Node 22.23.2: `npm test` 267 files, 3903
  passed, 3 skipped; lint and build pass; `npm run test:browser`
  89 passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 3
  skipped. Android smoke not run (the drop watch itself is unchanged).
  Not checked: phones, real Supabase or email, screen readers, iOS
  WKWebView.

### 2026-12-25 - Retried sets, exercises and routines saved once, stale reload refusals cleared

Claude Code (Opus 5.5) ran one Opus 5.5 agent on the retry pattern from
the body log fix; a fresh independent reviewer checked it twice. No
saved data format, backup, sync or revision rule changed.

- Log set, Add exercise, warm-up rows and new routines keep one ID per
  pending save (`commitAdd`, `AddResult.id` in the store). A save that
  landed after the 10 s timeout is settled when the reload succeeds:
  the form says "Set N was saved" or "Squat was added" and takes a
  fresh ID, so the next identical set is a new set. A save that never
  landed is added once under the kept ID; a changed retry that also
  landed is settled at its own reload. Body log and routine forms close
  on a confirmed save, so an identical retry from them writes nothing.
- After a successful reload, forms drop their stale "Reload saved
  workouts before editing" line and keep typed values
  (`useClearRefusalOnReload`); a routine file error stays, since it is
  still true.
- Review: the first pass found one High. The form kept its pending ID
  until its next confirmed save, so after a landed save and Reload the
  next identical set (straight sets) was skipped with "Set 1 saved"
  and lost. Settling on reload and renewing the ID after every
  confirmed set write fixed it (04a8f1f); a Low (a file error cleared
  by the reload) was fixed in cfc91b7. The re-review found no defects
  across failed-then-successful reloads, two open exercises and changed
  retries.
- Real Chromium (complete events held 11 s): a landed Log set reads
  "Set 1 was saved" after Reload and the next identical set is set 2.
- Checks on the stack tip, Node 22.23.2: `npm test` 264 files, 3846
  passed, 3 skipped; lint and build pass; `npm run test:browser`
  89 passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 3
  skipped. Not checked: real phones, how often a commit outlasts 10 s.

### 2026-12-25 - Retried body log saves, live region contents, sheet and Reload focus, 320 px tables, measured blur helper

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and integrated one linear stack on the batch above. Each
behaviour change has a test that failed first. The body log retry fix
changes storage behaviour, so it had a fresh independent review and a
re-review; no branch changes the saved data format, backup, sync or
revision rules.

- Retried body log saves: the repository gives each IndexedDB operation
  10 s. If the transaction is already committing when that fires, the
  write lands while the app reports it unconfirmed; after Reload the
  open add form kept its values and Save added a second entry
  (reproduced with fake-indexeddb and in Chromium). The add form now
  keeps one ID from when it opens: an identical retry writes nothing, a
  changed retry is added under a fresh ID, and a stored entry is never
  replaced. Review: no defects; its first Low (a changed retry replaced
  the landed entry, losing it if the form was reused for another day)
  and an untested full-field case were fixed before integration.
  Logging a set, adding an exercise and creating a routine have the
  same retry pattern (follow-up branch). Existing duplicates are not
  detected.
- Live region contents: 12 alerts and status regions held their action
  buttons or a heading, so a screen reader read button names and titles
  as part of the message. Each region now holds only its text, with the
  button beside it and no visible change; `liveRegionContents()` in
  `src/testStructure.ts` fails any screen check that nests them again.
  The crash screen's h1 stays inside its alert (decision 18).
- Focus: the Settings sheet's Close button shows the app's 2 px outline
  only for keyboard focus (no ring after a tap). After Progress's own
  Reload succeeds, focus returns to the refused Save goal or the
  Progress heading instead of the page body.
- 320 px with Larger text: the rep records table no longer scrolls
  sideways (narrower column gaps, "Body-weight" and "assist" may break,
  278 of 280 px in the widest synthetic case), and Set type and RPE
  stack when they do not fit side by side.
- Disabled-blur test helper: measured in Chromium 156 and Playwright's
  WebKit 27.2. A control that disables itself, or a hidden parent,
  loses focus one frame and a task later with one blur and one
  focusout; a disabled fieldset drops focus at once in Chromium. The
  helper now matches, with `runFocusFixup`/`nextFocusFixup` and a WebKit
  mode. It exposed one app defect: after a quick routine file read,
  focus stayed on the file input instead of moving to the preview
  (fixed in RoutineShare).
- Checks on the stack tip, Node 22.23.2: `npm test` 257 files, 3798
  passed, 3 skipped; lint and build pass; `npm run test:browser` 89
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 3 skipped.
  Android smoke not run (no back-key or number-input change). Not
  checked: real phones, screen readers, iOS WKWebView focus timing.

### 2026-12-25 - Focus ring consistency, headings and live regions, Larger text reflow, storage refusal states, browser cold start

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and integrated one linear stack on the 2026-12-23 work. Each
behaviour change has a test that failed first. The storage refusal
branch changes what screens do when the store refuses a save, so it had
a fresh independent review; no branch changes saved data, import or
network behaviour.

- Focus rings: `ui-button` buttons now draw the app's 2 px accent
  outline instead of a 1 px ring, the Progress chart's ring shows only
  for keyboard focus, and closing an intro reopened from Settings
  returns focus to the Settings gear (Android smoke case 7 now expects
  the gear).
- Headings and live regions: the CSV import screen has an h1 and the
  records list a heading. Live regions now announce only what the
  person asked about: the storage line stays silent while the app opens
  and still reports saves, Progress announces only the period line, not
  every record, and History's match count keeps its own status region
  apart from the date error. New `src/screenStructure.test.tsx` checks
  heading order and region names on each screen.
- Larger text reflow (320 px, Larger text): Add exercise wraps below a
  narrow exercise name field, a plate row's Remove button wraps before
  its fields shrink, the body weight unit moves under the weight (the
  menu no longer cuts "Pounds (lb)"), and the Analyze clip file name
  wraps instead of truncating.
- Storage refusals: a refused save that leaves a form disabled moves
  focus to Reload (or the screen heading), also when the button loses
  focus late; a failed reload refocuses Reload, never a text field. A
  typed Progress goal survives a save that needs a reload, and goal and
  body log actions are disabled while the store would refuse them.
  `src/App.store-refusals.test.tsx` sweeps 82 save paths. Review: no
  lost or doubled data; one Medium (the "opening" group waited out a
  10 s timeout and tested the wrong state) and three Lows, fixed in
  b316414 and d65f3d2.
- Browser cold start: a second global setup requests each app module
  once before the first spec (159 modules, six at a time, 180 s limit,
  `/node_modules/.vite/` left to the browser), and the webServer start
  limit is 120 s. Under Vitest plus 14 busy loops with an empty Vite
  cache, the first spec failed 5 of 5 cold runs before and passed 5 of
  5 after. No test timeout, retry or skip changed.
- Checks on the stack tip, Node 22.23.2: `npm test` 253 files,
  3759 passed, 3 skipped (a first run that spanned a PC sleep failed
  24 tests; the rerun with the PC awake passed); lint and build pass;
  `npm run test:browser` 89 passed, 2 skipped;
  `npm run test:browser:webkit` 77 passed, 3 skipped. Android smoke
  `--only-input` on emulator-5556: cases 1 and 7 pass, 2-6 not run.
  Not checked: real phones, screen readers, Linux CI for the warm-up.

### 2026-12-23 - Whole-text insertion guard, focus fixes, contrast, keyboard focus, field alignment

Claude Code (Opus 5.5) coordinated six Opus 5.5 agents in separate
worktrees and integrated one linear stack. Each behaviour change has a
test that failed first. The insertion guard changes the reviewed input
guard, so it had a fresh independent review; the other branches change
no saved data, import or network behaviour.

- Whole-text insertion: an `insertText` longer than one character is
  now checked as a paste is (the text must land intact, a comma may
  show as a point), so "22,5" inserted in one event no longer saves
  225 in Chromium or the Android WebView; single keystrokes are
  unchanged. Recorded Chromium/WebKit events and real Log set runs back
  this. WebKit strips the dropped character from the event's data, so
  there the loss cannot be seen (a recorded test). Review: no behaviour
  defects; one Medium (comments claimed Gboard put 225 into the number
  field; only DevTools did) and two Lows, all fixed in e58202c.
  Android smoke case 7 now sends DevTools `Input.insertText` "22,5" and
  "22.5" on emulator-5556: passes with the new guard, fails at that step
  with the old one. No real keyboard path into a number field is known.
- Focus: back pressed within about 150 ms of "Show intro again" kept
  focus on the Workout heading (the sheet now remembers that the intro
  took focus); measured in Chromium at 0, 50, 150 and 300 ms. Headings
  and set rows the app focuses by script without their own outline get
  one 2 px accent ring instead of Chromium's doubled "auto" ring. The
  integration visual check found the set table's scroll box clipped a
  focused set row's ring to two divider-like lines; set rows now draw
  it 2 px inside (8928666, screenshots in Dark and Light).
- Contrast: 70 screens (35 per theme) at 390 x 844 measured; text area
  placeholders now use the subtle token (Light was 2.54:1) and the video
  scrubber track the field outline colour (was 1.29-1.35:1). No token
  value changed. Disabled controls are faded and exempt.
- Keyboard: Tab scrolled controls under the tab bar or docked rest timer
  on every long screen (1-17 per screen); the page's scroll padding now
  reserves both (the timer reports its docked height), and the page end
  clears open timer controls. The goal form's Bodyweight checkbox row is
  the 44 px target; Cancel edit returns focus to that set's Edit button;
  the Play press no longer moves under reduced motion. New browser spec
  `keyboard-focus.spec.ts` (Chromium only; Windows WebKit does not scroll
  a Tab-focused control into view).
- Alignment: correction-form reps and weight inputs, goal weight and
  reps, and body weight and unit stay level when one label wraps (320-
  390 px, Normal to Larger text); dev-only Endurance and Coach loading
  lines use the muted style.
- Checks on the stack tip, Node 22.23.2: `npm test` 249 files, 3630
  passed, 3 skipped; lint and build pass. On f881415, before the
  one-rule set-row fix: `npm run test:browser` 89 passed, 2 skipped;
  `npm run test:browser:webkit` 77 passed, 3 skipped (the new keyboard
  spec is Chromium-only). Android smoke `--only-input`: cases 1 and 7
  pass. Not checked: real phones, iOS keyboards, signed-in
  Account screens by keyboard.

### 2026-12-23 - Goal and body names, set table fit, empty states, Help accuracy, Android emulator input checks

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and integrated one linear stack. Each behaviour change has a
test that failed first. No branch changed saved data, import or
network behaviour, so no independent review was required.

- Names and values: the goal card's View workout and the body log's
  Reopen / Reload entry are named by their visible words (sweep
  exemption removed); goal, best, "to go" and Planned target values stay
  with their units at 320-360 px. `plannedTarget()` output is unchanged
  (shared routine text). The integration run caught a browser spec
  whose regex expected a plain space; it now accepts any space.
- Phone set table: rows wrap with rem-based column minimums, so
  "Warm-up", 1000 reps and the RPE heading fit; at 320 px with Larger
  text RPE moves under the set number. The History correction weight
  field fits "9999.75", "-999.5" and "0.0000001" at 320-390 px.
- Empty and unloaded states: empty History shows one sentence and Start
  workout instead of idle filters; empty Routines keeps one primary
  button; Progress status messages sit in the page, unboxed; Body log
  no longer claims to be empty before saved data opens and disables
  Add entry while the store would refuse a save.
- Help: each claim checked against the code; added bodyweight loads,
  corrections, rest options, CSV import and export, current restore and
  guest-copy refusals, and a "Why a number was refused" topic; a test
  ties the stated clip limits and catalog size to the code.
- Android emulator (GymBro_Codex, emulator-5556 only; WebView 133,
  Android 16, Gboard): back closes the intro, Settings, the appearance
  picker, the native confirm box and the keyboard one at a time with
  sensible focus, and does nothing with nothing open. Gboard's comma
  key, `adb input text "22,5"` and long-press paste are flagged and the
  save refused. New smoke case 7 (`--only-input`) checks back and the
  comma. Found: a multi-character insertText "22,5" (the event Gboard's
  clipboard chip sends in text fields) is not compared with the value,
  so 225 saves; no real keyboard path into the weight field was found
  on this emulator. Back within about 150 ms of reopening the intro
  sends focus to the Settings gear.
- Checks on the stack tip, Node 22.23.2: `npm test` 248 files, 3571
  passed, 3 skipped; lint and build pass; `npm run test:browser` 88
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 2
  skipped. Android smoke: cases 1-4, 6 and 7 pass, case 5 partial as
  before. An emulator is not a phone; iOS untested.

### 2026-12-23 - Conflict names, plain edit-field numbers, label-in-name sweep, paste guard, narrow-screen values

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and fresh Opus 5.5 reviewers for the conflict-name and paste
branches (paste: two rounds), then integrated one linear stack on top
of the `.mov` change. Agents stopped once at the usage limit and
resumed. Each behaviour change has a test that failed first. The
batch 8 stack was replayed on GitHub's newer master before its push.

- Conflict refusals name the version open here; when the incoming
  version was renamed or redated they name it too ("named ... in the
  backup"; CSV and safety-copy messages lead with the incoming
  version). The CSV restore passes its source. Old and new code
  compared on 28 scenarios for every source (283 checks, store
  included): same acceptance, error kind, merged data and saves.
  Review: no defects; its two wording Lows and a missing `break-words`
  on two alerts are fixed.
- Edit fields (body entry, routine target, goal, History correction,
  Edit set, Use values, warm-up, mark time) fill saved numbers in plain
  decimals ("0.0000001", not "1e-7"); an unchanged save keeps the exact
  number. A goal gap is subtracted exactly from the written decimals
  (`decimalDifference.ts`), so 100.1 - 100 reads 0.1 and a real gap
  never reads 0.
- Label in name: RoutineShare's import button, the angle chart's step
  and jump buttons, each mark's Edit time button, and Analyze's search
  and exercise picker are named by their visible words. A new
  `src/testNames.ts` sweep drives every screen and fails on any control
  whose name lacks its visible words (listed exemptions with reasons).
- Paste guard (`useDroppedInput`): a paste counts as kept when the field
  holds the number it unambiguously means ("+5", "5."), and only when
  the pasted text landed intact, so "2,5" or "2.5" pasted at the start
  or end of 22.5 (saved 22.525 or 2522.5) is now refused. Recorded in
  real Chromium and WebKit. Review, two rounds: no defects; strictly
  stronger than before. Known limit: a pasted point dropped next to the
  existing point (".5" at the end of 22.5 gives 22.55) is not flagged,
  since neither engine reports the caret in a number field.
- Narrow screens: durations, weights, "≈" values, AM/PM times and record
  card values stay on one line on Summary and Progress; the phone set
  table's weight column is wider. Chromium sweep at 320 and 360 px,
  both text sizes and themes: no split values, no overflow.
- Checks on the stack tip, Node 22.23.2: `npm test` 248 files, 3560
  passed, 3 skipped; lint and build pass; `npm run test:browser` 88
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 2
  skipped. Not phone-checked; no screen reader or voice control used.

### 2026-12-23 - Accept .mov videos

Claude Code (Opus 5.6). iPhones normally record `.mov`; the picker and
`validateSelection` allowed `.mp4` only. Both now take either extension.
Size, duration, dimension and decode checks are unchanged.

- Checks: `npm test` 242 files, 3453 passed, 3 skipped; lint and build pass;
  help, input-validation and no-person browser specs pass in Chromium. A
  throwaway spec ran the no-person fixture remuxed as a QuickTime MOV (H.264)
  through real pose processing: 120 samples, no pose, as expected.
- Not checked: any iPhone, HEVC, the full browser suite, WebKit or Android.
  What the iPhone Photo Library hands over (name and format) is unknown.
- The pilot guide's iPhone processing check now asks for a clip under the
  app's 60-second limit instead of about 2 minutes.

### 2026-12-17 - Restore conflict wording, label-in-name, exact weights, History at 320 px, sync title tests

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and a fresh Opus 5.5 reviewer for the restore wording branch,
then integrated one linear stack. Agents stopped once at the usage
limit and resumed with their saved work. Each behaviour change has a
test that failed first.

- Restore conflicts name their source: a guest copy or safety-copy
  conflict over a workout, routine, goal or body entry (routines, goals
  and body entries had always said "Backup conflict") now names the
  guest records or the safety copy and gives workable advice (discard
  an active workout on the Workout tab, delete a finished one in
  History; signing out opens the guest library). `restoreBackup` takes
  the source, so a stale preview is also worded per source. Old and new
  code compared on 101 merge, parse and export cases: same acceptance,
  error kind and merged data. Review: no High/Medium; its four Lows and
  the stale-preview wording are fixed in a separate commit. New tests
  pin the schema 7, 101-exercise and largest-date CSV refusals.
- Accessible names contain the visible words: previous-set buttons are
  "Use values from previous set N for <exercise>", and the picker's
  custom choice is named by its text. Two browser specs updated.
- Exact weights: the CSV preview writes weights as History does, and
  Workout Progress shares the Body chart's exact axis formatter
  (`axisNumber.ts`), so a tiny assisted load is labelled as logged;
  routine targets in the sync conflict view use the shared weight text.
- History at 320 px with Larger text: "Analyze video" moves under each
  set number (the table had needed 300 of 280 px), long unspaced names
  wrap in the correction form, and set table columns keep a gap. 40
  Chromium measurements (list, calendar, detail, editor, Summary at 320
  and 360 px, both text sizes and themes) show no overflow.
- Integration tests drive the real conflict screens through choices
  and new previews (workouts, goals, body entries); titles stay stable
  and a new preview recomputes them. No defect found.
- Checks on the stack tip, Node 22.23.2: `npm test` 243 files, 3479
  passed, 3 skipped; lint and build pass; `npm run test:browser` 88
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 2
  skipped. Not phone-checked; no screen reader or voice control used;
  the guest copy and safety-copy offer were checked in jsdom only.

### 2026-12-16 - Import refusal wording, body number format, Workout editor status, Analyze motion, layout polish

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees and a fresh Opus 5.5 reviewer for the import wording branch,
then integrated one linear stack. Each behaviour change has a test that
failed first.

- Import and backup refusals name their source: a CSV the workout log
  refuses (101 sets of one exercise, 101 exercises, a start before 1970
  in UTC) gets CSV wording, and export, safety copy and guest copy name
  this device's workouts, the safety copy or the guest records instead
  of "This file". Which data is accepted or refused is unchanged (old
  and new code compared on boundary inputs). Review: no defects; Lows
  kept as backlog: guest-copy and safety-copy conflicts still say
  "Choose another backup", the safety-copy parse messages never reach
  the screen (the keeper shows its own text), and schema 7, 101
  exercises and absurd-duration CSV wording paths have no test.
- Body numbers: a new `plainNumber` writes logged weights (every screen
  using `formatWeight`) and body measurements, sync conflict text and
  the trend chart's hidden table without exponent notation; the chart
  labels values below 1e-19 instead of rounding to 0, writes up to 20
  decimals in full and "1E-25" style beyond, and wraps its dates beside
  a wide axis. Display only; nothing saved or parsed changes.
- Workout editor: "Set N saved" goes through a mounted `LiveStatus`
  (a repeat save is announced again); the Log set button's name is its
  visible text, including "Saving..."; warm-up rows edited in the panel
  survive closing and reopening it (memory only).
- Analyze: no tinted disc behind the failure icon, the pending-set
  notice sits between hairlines instead of an accent box, and the title
  no longer animates on its own. Unused `.text-gradient`, looping
  shimmer and pulse animations and a grid backdrop are removed; an
  app-wide search found nothing else that moves without an action.
- Layout: wrapped preview Cancel buttons line up (backup and CSV), empty
  notices on those screens add no space, Settings spaces "Show intro
  again" and centres its close icon, Home's routines region is named by
  its heading and its section links align with the page edges.
- Checks on the stack tip, Node 22.23.2: `npm test` 242 files, 3453
  passed, 3 skipped; lint and build pass; `npm run test:browser` 88
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 2
  skipped. Screens were rendered at 390 and 360 px (Larger text) in
  Dark and Light. Not phone-checked; no screen reader was used.

### 2026-12-16 - Dropped-comma guard on every typed value, status regions on every screen

Claude Code (Opus 5.5) coordinated four Opus 5.5 agents in separate
worktrees and integrated one linear stack; each reused the reviewed
`useDroppedInput` hook unchanged. Each behaviour change has a test that
failed first.

- A comma the browser drops from a number field is now flagged and the
  save refused, with typed values kept, on History corrections, routine
  target weights, goal weights, Body log weight and measurements, the
  rep-labeling "Mark time (seconds)" field (in real Chromium "0,3" had
  silently moved a mark from 2.00 s to 3.00 s; blind labeling still
  hides model output) and the rest timer's custom minutes and seconds
  ("1,5" minutes had started a 15-minute timer). Real Chromium and
  WebKit: "22,5" refused, a select-all retype saves, ordinary typing
  never flags. RPE stays unguarded: only "1,0" becomes an in-range 10.
- Status messages on 13 more screens (favourites, plate calculator,
  weekly target, timer sound and vibration, Routines, rescue file,
  safety copy, sync preview warnings, coach and Endurance progress,
  Analyze search count, CSV import, exercise notes) stay mounted
  (`LiveStatus`, `useRepeatGap`), so they are announced; a repeated
  message empties for 150 ms and returns. A MutationObserver in real
  Chromium saw no status region inserted and no visible element moved.
  Screen readers were not used. The CSV import browser spec now picks
  the import result by its text (two status regions on that screen).
- Checks on the stack tip, Node 22.23.2: `npm test` 239 files, 3421
  passed, 3 skipped; lint and build pass; `npm run test:browser` 88
  passed, 2 skipped; `npm run test:browser:webkit` 77 passed, 2
  skipped. Not phone-checked.

### 2026-12-16 - Dropped-comma guard, Workout, Routines, Home, Settings, import messages, Analyze design, status regions

Claude Code (Opus 5.5) coordinated eleven Opus 5.5 agents in separate
worktrees and fresh Opus 5.5 reviewers for the comma guard (three
rounds) and the backup/import branch, then integrated one linear stack.
Each behaviour change has a test that failed first. Agents stopped
twice at the usage limit and resumed with their saved work.

- Workout weight entry: in a number field Chromium and WebKit with a
  point-decimal locale drop a typed comma, so "22,5" saved as 225. The
  Workout set weight and warm-up fields now flag a dropped or unkept
  character (`useDroppedInput`), refuse Log set, Build and Add until the
  person selects and retypes or deletes the weight, and keep every typed
  value. The check reads the flag synchronously, so an instant Enter is
  refused too. Commas are not read as decimals (open decision). Review,
  third round: ready; checked against what IndexedDB stored in real
  Chromium. Over-flagging of pastes such as "22.5 kg" is left as is.
  Cancel edit no longer leaves the discarded values in the form, and
  warm-up fields keep their width at Larger text.
- Routines: focus after grouping a superset and after routine file
  reads, imports and cancel; the editor no longer repeats a reload
  request after the reload; the superset hint wraps.
- Home and Settings: a refused reminder action stays visible with its
  session-only notice; Home's date updates after midnight and shows the
  year on the last workout; Android back closes Settings and the intro
  (jsdom only; no emulator run); "1 help topic"; the intro has a real
  title instead of an all-caps label and blur; Back up now is secondary.
- Backup and CSV import: refusals name the row and reason, date a
  conflicting workout by the day History lists it, explain a changed
  CSV re-export, and point GymBro CSV, routine and rescue files to the
  right screen. Review: acceptance unchanged on 440 boundary cases
  (old and new parser side by side); its one Medium is fixed.
- Goals and charts: "less assist to go" for assisted goals, converted
  weight on achieved goals, an explanation when sets are in the other
  unit; both chart label columns size to their widest exact label.
- App: a refused action's page alert clears on a screen change; a
  reload-needed alert stays until reload or a later save.
- Accessibility: Appearance and Text size are separate groups;
  decorative icons are hidden; App, Settings, intro and reminder
  status messages stay mounted (`LiveStatus`) so they are announced.
  Screen readers were not used.
- Analyze design: no blur, glow, chips, step circles or nested boxes;
  Choose video uses the primary style; the position slider keeps its
  width at Larger text. Behaviour and blind labeling are unchanged.
- Endurance: the dev-only double setup cannot drop a person's action
  (controls stay disabled); a StrictMode test now pins that.
- Checks on the stack tip (d28c5dc), Node 22.23.2: `npm test` 232
  files, 3370 passed, 3 skipped; lint and build pass;
  `npm run test:browser` 88 passed, 2 skipped;
  `npm run test:browser:webkit` 77 passed, 2 skipped. Not
  phone-checked; phone keypads and Android back need a device.

### 2026-12-15 - History, Progress and sync preview fixes, model start timeout advice, time-zone test helper

Claude Code (Opus 5.5) coordinated six Opus 5.5 agents in separate
worktrees and fresh Opus 5.5 reviewers for the sync preview and model
start branches (both: ready to merge), then integrated one linear stack.
Each behaviour change has a test that failed first. Four agents stopped
once at the usage limit and resumed with their saved work.

- History: Clear search and the last Show more keep focus (search box,
  first new row); workouts that share a day show their finish time; set
  tables keep a weight with its unit and "Warm-up" on one line at 360 px
  with Larger text (also the active Workout ledger, which shares the
  component); a refused workout correction scrolls to its message and
  focuses the editor heading, keeping the typed edits.
- Progress: chart axis labels use the logged precision (102.5, not 103);
  an all-assisted chart ends at bodyweight (0, not +1); the body trend
  chart falls back to the unit that has entries in a shorter period
  instead of showing an empty chart with no unit buttons; exact names
  that render alike ("Bench  press", a decomposed accent) get a
  "spelling N" marker and a note, without merging anything; an empty
  goal held back by the bodyweight setting says so.
- Sync preview (display only): conflict titles are reused while a
  choice is made (title building at 1101 conflicts fell from 110-410 ms
  to 9-23 ms per preview, none per tap); "bodyweight" is lower case
  inside set lines; an overnight workout names its start day; each body
  measurement has its own line. Review: ready; the reuse rebuilds on any
  change of list length, order, key or record object.
- Analyze: a timeout while the pose model starts says "The pose model did
  not start in time" and advises choosing the same video again (each
  clip gets a fresh engine). Review: ready; its one test gap is closed.
- Set lines in Summary and exercise history read "× bodyweight"; a failed
  Body log delete uses the warning colour.
- Tests: `src/testTimeZone.ts` simulates the device time zone, so four
  test files that changed `process.env.TZ` now also pass when Vitest
  shares one process between files (`--pool=threads`); it is checked
  against real Node processes in six zones. Codex's
  `tests/coach/report.test.ts` still sets TZ at runtime.
- Checks on the stack tip (6152675), Node 22.23.2: `npm test` 225 files,
  3282 passed, 3 skipped; lint and build pass; `npm run test:browser` 85
  passed, 2 skipped; `npm run test:browser:webkit` 74 passed, 2 skipped.
  Not phone-checked.
- Found and left open: in Chromium a weight typed as "72,5" in a number
  field becomes 725 and saves silently (every weight field; a batch 5
  agent is checking the Workout editor); the iPhone decimal keypad may
  lack a minus key for assisted loads; App's page alert keeps an old
  store error on later screens; History detail overflows 16 px at
  320 px with Larger text; saving unchanged corrections writes a new
  revision.

### 2026-12-15 - Stuck file reads, workout start flash, goal focus, sync titles, Analyze announcements, opt-in WebKit run

Claude Code (Opus 5.5) coordinated six Opus 5.5 agents in separate
worktrees and fresh Opus 5.5 reviewers for the read, sync-title and
Analyze branches (all: ready to merge), then integrated one linear
stack. Each behaviour change has a test that failed first.

- Backup, CSV import and routine import: the screen's effect cleanup
  aborted a pending file read and cleared it, so the screen stayed on
  "Reading backup..." (or CSV/routine file) with no error; the routine
  screen also disabled its file input. A read stopped this way now
  reads the same file again when the store is unchanged, or asks the
  person to choose it again when the store changed. Checks on accepted
  data are unchanged. The review found the reachable trigger is React's
  development-only effect replay, so this matters for development
  builds and the dev-server browser suite.
- Starting a routine, repeating the last workout from Home, or repeating
  one from History painted the old screen with an undocked rest timer
  for a frame; App now switches view in the same task as the save
  (`flushSync`). Seen in WebKit and Chromium; gone in a frame-by-frame
  probe.
- Goals: Save and Cancel return focus to the goal's Edit button, a delete
  to the next goal, the previous one or the Goals heading. The Body log
  status region stays mounted so "entry saved" is announced.
- Sync preview: same-name workout and routine conflicts get the fewest
  details that tell them apart (date, start time, exercise count, first
  exercise); body conflict values keep their units on one line. Display
  only.
- Analyze: the processing announcement speaks at start, 25/50/75% and
  end (5 changes for a 120-update clip, was 122), with the same words
  whether or not poses were found; a model start failure advises choosing
  the same video again; a removed clip's marks leave the unsaved-changes
  guard at once instead of after its 0.3 s exit animation.
- Browser tests: nine test-only commits fix WebKit timing and focus
  assumptions and add `npm run test:browser:webkit`, an opt-in WebKit
  project that skips `@h264` tests (this WebKit build cannot decode
  H.264). `npm run test:browser` is unchanged.
- Checks on the stack tip (8b7621f), Node 22.23.2: `npm test` 221 files,
  3245 passed, 3 skipped; lint and build pass;
  `npm run test:browser:webkit` 74 passed, 2 skipped. `npm run
  test:browser` 84 passed, 2 skipped, 1 failed: the accounts spec, which
  runs first and pays the dev server's first compile, timed out at 33 s
  while three agents loaded the PC; batch 3 does not touch it or its
  helpers, and it then passed 3 of 3 alone. Not phone-checked.

### 2026-12-15 - Focus on Body log and Backup, sync preview names, Analyze fixes, timer label, WebKit run

Claude Code (Opus 5.5) coordinated five Opus 5.5 agents in separate
worktrees (four implementing, one WebKit investigation) and two fresh
Opus 5.5 reviewers, then integrated one linear stack. Each behaviour
change has a test that failed first. All five agents stopped once at the
usage limit and resumed with their saved work.

- Focus: 15 actions on Body log (add, save, edit, cancel, delete) and
  Backup (restore and import previews, confirms and cancels, reminder
  Mark as done/Snooze/Dismiss, also on Home) left focus on the page body
  because they remove the pressed button; each now focuses the next
  sensible element (form heading, entry's Edit button, neighbouring
  entry, result message, "Next reminder" line). History, Progress, the
  reminder checkbox and Settings already kept focus. Real-Chromium
  probes before and after.
- Sync preview ([AccountPanel](../src/components/AccountPanel.tsx),
  [distinctTitles](../src/components/distinctTitles.ts)): same-day body
  conflicts and goal conflicts left in one group get the fewest values
  needed to tell them apart; a new "Will be replaced with the cloud's
  version" list names this phone's records that Confirm overwrites
  (`syncReplacementList`; the existing count is its length); body dates
  use the Body log format. Display only. Independent review: ready; the
  old and new replacement counts matched in 38,844 random merges, and
  choices stay attached by unchanged keys.
- Analyze ([VideoStage](../src/components/VideoStage.tsx)): arrow keys on
  the position slider step from the video's own time (they could seek
  backwards while playing, because the shown time lags up to 250 ms);
  blind labeling (D-063) now also hides the model's "No pose detected"
  notice. The bug hunt found no leak: object URLs balanced on every
  cancel, error and completion path; corrupt and over-limit files show an
  actionable error. Independent review: ready; it hardened one browser
  check to wait for the finished clip.
- Rest timer button label reads "Pause timer" with a normal space (the
  word and its detail were separate flex items); the dev-only Endurance
  watch file picker matches the other pickers.
- WebKit (Playwright `webkit-2370`, Windows): 69 passed, 16 failed, 2
  skipped; no failure is an app defect that plausibly affects iPhones.
  This build cannot decode H.264 and has no Web Audio (the app shows its
  error states); five failures are test timing or Chromium focus
  assumptions; one is React's development-only double setup aborting a
  backup file read and leaving "Reading backup..." stuck (the cleanup
  does not reset the reading state). Follow-up tasks are running.

Checks on Node 22.23.2 on the stacked tip: `npm test` 217 files, 3218
passed, 3 skipped; lint and build pass (startup chunk 424.00 kB);
`npm run test:browser` 85 passed, 2 skipped (opt-in Vega). Not checked
with a screen reader or on a phone.

User decisions: the top bar's rule (name the current tab for all four
tabs, keep section names such as "Training"/"Library", or drop the
label); whether the app remembers a clip's blind-labeling choice when
the annotator leaves Analyze and returns (now results show and the
annotator's own answer decides whether labels are model-assisted);
whether pose-data save controls always show during blind labeling (now
their absence hints that no pose was found); whether the sync preview's
replaced list also shows the cloud's new name, and whether every preview
date uses one style; after Mark as done on Home, focus goes to the
Workout heading (the alternative is the button above the reminder).

Backlog: two goals identical in every shown value still share a conflict
title; a body-conflict title uses one side's values only.

### 2026-12-15 - Focus kept through saves, back-button and restore wording, coach runner edges, capacity note, steady tests

Claude Code (Opus 5.5) coordinated five Opus 5.5 implementation agents in
separate worktrees and two fresh Opus 5.5 reviewers, then integrated one
linear stack. Each behaviour change has a test that failed first.

- Focus ([hook](../src/components/useKeepFocusThroughSave.ts), App,
  Routines, routine editor, workout editor, warm-up suggestion): Chromium
  moves focus to the page body when a focused control or its fieldset is
  disabled, and the app disables its forms during every save, so Log set,
  Repeat last set, Add exercise, Save set, Remove set, the bodyweight
  checkbox, Save note and Duplicate all lost focus. An App-level hook
  returns focus to that control when the save ends, if focus is still on
  the body and the control is still there and enabled (text fields are
  skipped: the set form closes the phone keyboard on purpose). Where the
  control disappears, the screen places focus: the copy's Edit button
  after Duplicate, the neighbouring row or heading after Remove, the
  first exercise after Ungroup, the new workout's heading after Start
  workout. `src/testFocus.ts` emulates Chromium's drop in jsdom; every
  case was probed in real Chromium before and after. Routine editor
  open/save/cancel and Discard workout were already correct.
- Wording: the six back buttons say "Back to Workout", the tab they
  return to (no screen is called Home); goal sentences say "×
  bodyweight"; Backup's restore card states the actual rules (additive
  only; identical records skipped; a backup goal for an exercise that
  already has one, or a different exercise note, is skipped and the saved
  one kept; a different version of a saved record or a different active
  workout stops the restore and saves nothing); the routine share preview
  names "Superset A" like the list.
- Coach runners: a reader that throws before returning a promise stops the
  run and no later reader is called; `readTimeoutMs` must be a whole
  number of milliseconds. `runBoundCoachRequest` stays separate: as a
  wrapper it would change an error message, the check order for a missing
  reader, the timeout error's source object and microtask timing. The
  two-account timeout message is unchanged, because a source carries only
  `{kind, provider, accountId}` and no screen lists sources (decision
  below). Independent review: ready, no defects (15 probes, 4 mutations);
  its one test gap, a falsy thrown value, is now pinned.
- Capacity note: the Workout screen's 90% note reuses the size a save
  recorded for a checked document instead of serializing the log on each
  Home render (about 19 ms to under 1 µs at 1000 workouts, Node on this
  PC). Without recorded bytes it is hidden only when the character and
  workout shares are both under 90%; otherwise it measures. Independent
  review: ready; every recorded size is measured from the same
  deep-frozen object it is keyed on; the exact-90% boundary is now pinned.
- Tests: the `vegaDevProxy` stall was Vite loading `postcss.config.js`
  in the background on every config resolve (tailwind, autoprefixer,
  caniuse-lite), blocking the event loop for 356-483 ms during the first
  request tests. The tests pass an inline PostCSS config, the
  config-resolving tests have a 20 s limit (worst measured 7.0 s), and
  open proxy connections are dropped before close: 0 failures in 100
  loaded runs, against 2 of 40 before. Fixed sleeps in five test files
  became named condition waits (`src/testWait.ts`); three no-write checks
  keep a 10 ms pause with the reason.

Checks on Node 22.23.2 on the stacked tip: `npm test` 213 files, 3195
passed, 3 skipped; lint and build pass (startup chunk 423.58 kB, was
421.09); `npm run test:browser` 85 passed, 2 skipped (opt-in Vega). Not
checked in WebKit, with a screen reader or on a phone.

User decisions: how the read-timeout message names two accounts at one
provider (an athlete label on the source confirmation, ordinals matching
a future source picker, or a screen naming them from `error.sources`);
whether Enter in the Reps, RPE or exercise name field should move focus
(it closes the phone keyboard and focus falls to the page); whether
Progress, itself a tab, keeps a "Back to Workout" link.

Backlog: CoachCheckIn's time-zone test fails under `--pool=threads`
(worker threads ignore `process.env.TZ`; the suite uses forks); the
workout summary and exercise history lists still start a line with "×
Bodyweight"; jsdom only emulates Chromium's focus drop.

### 2026-12-15 - Cheaper saves, coach multi-source runner and read limit, coach evidence branches, first-load focus, wording fixes

Claude Code (Opus 5.5) coordinated four Opus 5.5 implementation agents in
separate worktrees and two fresh Opus 5.5 reviewers, merged coach
branches 2-5 when the user started that task, then integrated one linear
stack.
Each behaviour change has a test that failed first. Two agents swapped
uncommitted edits through `git stash`, whose list every worktree shares;
both were restored byte for byte and agent briefs now forbid stash.

- Saves ([workouts](../src/core/workouts.ts), [library size](../src/core/librarySize.ts),
  [repository](../src/store/workoutRepository.ts)): a save no longer
  validates the library a second time for its next revision. A checked
  document keeps its measured size, and `nextRevisionSnapshot` shifts the
  character and byte counts by the added revision digits, falling back to
  the full check for unchecked or legacy documents, past the largest safe
  revision, or when the old 1,000,000-character rule is crossed without
  measured bytes. Stored format, write path and errors are unchanged.
  Log set median in Chromium, paired old/new runs on a shared machine:
  1000 workouts about 60 -> 42 ms, 200 about 10 -> 8.6 ms (the earlier
  92 ms was a different run). The rest is the IndexedDB put and read-back
  copy, one full check and `sameData`. Independent review: ready; the
  accept/refuse decision matched the old code at every boundary probed
  (digit gains, both byte measures, the character rule, near the largest
  safe revision); 15 of 18 mutations caught, and the one useful survivor
  (the returned copy not being recorded) is now pinned.
- Coach multi-source runner ([runner](../src/core/runMultiSourceCoachRequest.ts)):
  one request over one or more confirmed sources (user decision; zero is
  refused), reads kept open through the model call, first stop cancels
  all, all-or-nothing delivery. Review fixes: athlete-confirmed duplicate
  links are applied through `buildCoachTrainingInput`, so one run from
  Apple Health and Vega reaches the model once, with merges and
  disagreeing measurements reported; malformed or unconfirmed links and a
  caller signal without `aborted`/`addEventListener`/`removeEventListener`
  are refused before any read (both runners).
- Coach read time limit: both runners take `readTimeoutMs` (default 30 s,
  matching the model call's default; not a measured phone latency). When
  it passes first, every read is cancelled, nothing is sent to the model
  and `SourceReadTimeoutError` names the sources that did not answer. The
  single-source runner now stops waiting when its read stops even if the
  reader ignores its signal. Independent review: ready; timeout/sign-out
  races, late answers and account switches during the model call probed
  without a leak; 35 of 42 mutations caught, and the one real-path gap
  (a reader that disconnects its own source and never answers) is pinned.
- Coach evidence branches (synthetic, new files only): partial, denied and
  stale sleep feeds through the model input ([test](../tests/coach/feedStates.test.ts));
  [walking](../src/core/walkingEvidence.ts) daily steps and distance;
  [wearable vitals](../src/core/wearableVitalsEvidence.ts) heart rate,
  resting heart rate (an instant or a day), estimated VO2 max and oxygen
  saturation; `node tests/coach/compareCandidates.mjs <a.json> <b.json>`
  compares two saved reply files case by case without a score.
- First-load focus ([App](../src/App.tsx)): Progress, Analyze, Backup,
  Body log, Help, Endurance and Coach check-in focus their heading once
  their code arrives. A defect already on master is fixed: opening a
  Settings destination a second time left focus on the page, because the
  closing sheet pulled focus back; [AppSettings](../src/components/AppSettings.tsx)
  now reports the navigation after the sheet lets go (seen only in a
  production build). The reported Escape that did not close Settings did
  not reproduce (45 jsdom cases, 242 real key presses in Chromium).
- Wording and wrapping: "bodyweight" in lower case inside Progress record
  sentences; Body log placeholders name "inches"/"centimeters"; weights,
  counts and "≈ 109 kg" stay with their units in the Progress table and
  Routines list (found by a 360/390 px Larger-text survey); Coach values
  and every UTC label stay on their line; each goal conflict is titled by
  its exact exercise group; the guest-copy summary names body entries and
  exercise notes as well.

Checks on Node 22.23.2 on the stacked tip: `npm test` 209 files, 3147
passed, 3 skipped; lint and build pass (startup chunk 421.09 kB);
`npm run test:browser` 84 passed, 1 failed, 2 skipped (opt-in Vega). The
failure was real: the unbroken weight and its unbroken "≈ 316 lb"
conversion had no space between them, so the rep-record table scrolled
sideways at 360 px with Larger text. The conversion now starts with
`<wbr>` (folded into that commit); the 13 affected browser specs then
passed (26 tests), and `npm test`, lint and build passed again with the
same counts. Not checked in WebKit, with a screen reader or on a phone.

User decisions from the coach review: a saved duplicate link naming a
record no source returned in this window fails the whole request
(`unknown-record`; safe, but one stale link blocks that period; the
reviewer suggests ignoring links with no returned record and dropping
and reporting links with one); two accounts at one provider in one
request cannot say which account a record came from (tag records by
source, or refuse that pairing). Nothing saves links yet.

Backlog: `runBoundCoachRequest` overlaps the multi-source runner with one
source; a reader that throws at once still lets the next reader start
once; a fractional `readTimeoutMs` is accepted and two same-provider
accounts read "the vega account and the vega account"; the Goals card
still says "× Bodyweight" mid-sentence; the rest timer button shows a
wide gap; `LibraryCapacityNote` stringifies the library again on every
change; a goal deleted on one side and another moved into its group on
the other can still share a conflict title.

### 2026-12-14 - Startup bundle, accessibility audit, Vega proxy limit, Coach check-in spec, stale docs

Claude Code (Opus 5.5) coordinated five Opus 5.5 implementation agents in
separate worktrees and one fresh Opus 5.5 reviewer, then integrated one
linear stack. Each behaviour fix has a test that failed first, apart from
one layout fix verified by browser measurement.

- Startup bundle: [App](../src/App.tsx) loads History, Routines and the
  Account panel on demand, inside the existing error boundary with an
  "Opening…" message; a `ScreenReady` marker focuses the screen's heading
  once it appears, only if focus is still on the page. Startup chunk 471.57
  to 420.16 kB (gzip 148.05 to 135.06). Cold load in Chromium: Workout
  heading in about 73 ms instead of 85 (397 ms instead of 619 with the CPU
  slowed 4x; one machine, not a phone result). The service worker precaches
  every new chunk.
- Accessibility audit (axe-core 4.14.1 run from a scratch folder, not a
  dependency; 32 states x Dark/Light x Normal/Larger at 390 x 844): no
  missing names, list or contrast errors except disabled buttons (exempt).
  Fixed: the Start/Resume slab and Progress exercise rows announce their
  detail line; Progress workout links and the workout and routine Move
  buttons start their names with the visible words (WCAG 2.5.3); completed
  workouts use real list items; the Body log length unit row wraps instead
  of widening the page at Larger text.
- [Vega dev proxy](../vite.vegaProxyTarget.ts): `VEGA_API_TARGET` must be
  an http(s) URL on `localhost`, `127.0.0.1` or `[::1]` with no credentials,
  path, query or fragment, else `npm run dev` and `npm test` stop with an
  error that never echoes the value; `VEGA_API_ALLOW_REMOTE=1` relaxes only
  the host rule and warns (using it is outside D-071, so it is the user's
  call). The athlete check no longer follows redirects, and a late request
  no longer fails the next proxy test. Production builds are unaffected.
  Independent review: ready; 11 of 13 mutations caught, and its two missed
  wiring mutations plus two README gaps are fixed. Low, backlog: the app's
  Vega client follows 3xx (`redirect: 'error'` suggested) and the opt-in
  browser spec reads the raw target.
- Coach check-in (dev demo): a [browser spec](../tests/browser/coach-check-in.spec.ts)
  covers both scenarios, separate record and inference headings, missing
  data, discarding the earlier result, and layout in Dark/Light at Normal
  and Larger text; clock times use no-break spaces so "6:00 AM" no longer
  splits at Larger text. Codex's `feat/coach-check-in-citations` and
  `feat/coach-lifting-sleep-demo` rewrite the same lines and will conflict.
- Docs: AGENTS "Existing commands" replaces months-old per-task test
  counts with what each suite covers and a dated count; the Android suite
  guide now says the emulator runs with 4 virtual CPUs.

Checks on Node 22.23.2 on the stacked tip: `npm test` 203 files, 2892
passed, 3 skipped; lint and build pass (startup chunk 420.16 kB);
`npm run test:browser` 85 passed, 2 skipped (opt-in Vega). Not checked in
WebKit, with a screen reader or on a phone.

Backlog: History calendar days are 37-43 px at Larger text or 360 px wide
(needs a layout decision); Progress, Backup and Body log probably leave
focus on the page when they first load (the new `ScreenReady` marker would
fix it); "14 h" and "AM UTC" can still wrap on the Coach screen; the Body
log placeholder "in in"; one unconfirmed Escape that did not close
Settings; `PoseEngine` code stays in the startup chunk through the session
store. AGENTS still has stale lines: no static SVGs exist in `public/`,
D-030 mentions the bench workflow, D-022/D-025 predate phone-only, and the
first milestone says no saved workouts.

### 2026-12-14 - Progress empty states, sync screen clarity, bodyweight and rep wording

Claude Code (Opus 5.5) coordinated three Opus 5.5 implementation agents in
separate worktrees and integrated one linear stack. Each fix has a test that
failed first. All changes are display or accessibility only: no stored data,
sync, merge or analysis behaviour changed, so no independent review was
required.

- [Progress](../src/components/WorkoutProgress.tsx) says each empty state
  once. With no workouts the screen had said so four times (card title, two
  body sentences, twelve zero weeks and seven-day zeros); now one card, and
  Last seven days and the week table stay hidden until a workout exists.
  The weekly target dropdown stays, so a target can be set or cleared before
  the first workout. A period with no regular sets offers "Show all time";
  only warm-ups offers Start workout; a deleted exercise says so once. An
  unreachable all-time empty branch and two unused props were removed.
- [Sync preview](../src/components/AccountPanel.tsx): removed body entries
  show their weight, measurements and a short note, and removed goals their
  target, so same-day entries differ; a goal conflict revealed by an earlier
  choice is titled "Two goals for one exercise"; the body log and exercise
  note conflict group has a screen-reader legend and is omitted when empty;
  the guest-copy summary counts in the singular. Conflict lists, keys,
  choices and `src/core/` are unchanged.
- Wording: the set-saved message says "8 reps at bodyweight." (a new
  `inSentence` option of `formatWeight`; other callers unchanged); the
  linked-set text in Analyze says "1 rep" and words bodyweight loads
  ("× bodyweight", "× −20 lb assist", "× +10 lb") instead of "× 0 lb" or
  "× -20 lb". Ordinary sets read byte for byte as before.

Checks on Node 22.23.2 on the stacked tip: `npm test` 201 files, 2828
passed, 3 skipped; lint and build pass (startup chunk 471.57 kB);
`npm run test:browser` 80 passed, 2 skipped (opt-in Vega). Not checked in
WebKit, with a screen reader or on a phone.

Backlog: Progress record cards and their screen-reader labels put
"Bodyweight" mid-sentence (`weightParts` would need to pass `inSentence`);
the exercise detail shows Last seven days for all workouts, not that
exercise; at Larger text a line can break between "1" and "rep"; two goal
conflicts for one name in different units share a title; the guest-copy
text names only workouts and routines though goals, body log and notes are
copied; the body measurement labels are still copied in `BodyLog.tsx`,
`BodyEntryForm.tsx` and `BodyTrendChart.tsx`.

### 2026-12-14 - Help routes, routine share preview and picker, timing-sensitive tests

Claude Code (Opus 5.5) coordinated three Opus 5.5 implementation agents in
separate worktrees and integrated one linear stack. Each behaviour fix has a
test that failed first. Nothing touches stored data, file formats or
analysis, so no independent review was required.

- [Help](../src/components/HelpCenter.tsx) names the real routes (the Workout
  and Analyze tabs; Settings, the gear, then Backup and restore) and the
  actual button names. It now says volume leaves out bodyweight exercises, a
  backup also holds goals, the body log and notes, and a different goal or
  note in a backup is skipped rather than blocking; bench-only filming
  advice was removed. A new test follows each named route in the app and
  fails if Help mentions "Home" or a development-only screen.
- [Routine share](../src/components/RoutineShare.tsx): the import preview
  words each exercise with `plannedTarget`, as the Routines list will show
  it ("1 set · 1 rep per set · 405 lb"; "3 sets · 8 reps per set ·
  Bodyweight" instead of "@ 0 lb · Bodyweight"). The file format and what
  is imported are unchanged. The routine file picker uses the Backup and CSV
  pickers' classes: 44 px (55 px at Larger text), dimmed when disabled.
- Timing-sensitive tests, measured alone, beside a 20-thread CPU burner and
  with 30 workers beside it: under realistic load none came near 5 s, before
  or after. The superset removal test waited a fixed 50 ms for a save and
  failed under extreme load; it now waits for the store's `busy` flag. The
  Progress and Backup accessibility audits ran on the "Opening…" placeholder
  and checked only the navigation bar; they now wait for the screen (15 and
  11 controls, no new violation). Four inherently heavy tests (maximum-size
  library rollover and storage limit, the 100-row routine editor, the source
  encoding scan) have measured 10 s or 15 s limits with their timings in a
  comment; the global 5 s default is unchanged.

Checks on Node 22.23.2 on the stacked tip: `npm test` 201 files, 2818
passed, 3 skipped; lint and build pass;
`npm run test:browser` 80 passed, 2 skipped (opt-in Vega). Not checked in
WebKit, with a screen reader or on a phone.

Backlog: five screens say "Back to Home" though no screen is called Home
(the Workout tab's internal view id is still `home`), and some test titles
still say "from Home"; the top bar says "Training" on the Workout screen;
Backup's restore text omits that a different goal or note is skipped and
calls restore "the import"; the routine preview says "Superset" where the
list says "Superset A". Under heavy load the serialized-size test in
`modelInput.test.ts` (Codex-owned; open coach branches change it) reaches
87% of its limit and timed out in both extreme runs (a measured per-test
limit is recommended), and a `vegaDevProxy.test.ts` request sometimes
stalls (cause unknown), which then fails the next test as well. Short fixed
waits remain in the App analysis-link, repeat-last and workouts tests and
in the CoachCheckIn and SafetyCopyOffer tests.

### 2026-12-14 - Focus, store errors, backup/import and body log fixes; coach request review

Claude Code (Opus 5.5) coordinated four Opus 5.5 implementation agents and
two fresh Opus 5.5 reviewers in separate worktrees, then integrated one
linear stack. Each fix has a test that failed first.

- Focus: opening the [routine editor](../src/components/WorkoutRoutines.tsx)
  focuses its heading; Cancel and Save return focus to the control that
  opened it (a new routine's Edit button); Delete focuses "Routines";
  closing routine sharing returns to its opener; Discard workout focuses
  "Start a workout". Checked by keyboard in Chromium, Dark and Light.
- Store errors once: the completed-workout correction editor and the
  exercise note no longer repeat a store failure the page banner shows.
  Each decides when the save fails, so a reload that clears the banner does
  not bring the copy back. An unused `useConfirmLeave()` call that
  registered nothing was removed.
- Backup and import: backup, CSV and rescue filenames use the local
  calendar date (tests in Chicago and Auckland that first assert the zone
  took effect); the CSV preview counts in the singular; a failed CSV save
  shows once; both file pickers are 44 px (55 px at Larger text), dim when
  disabled and tint on hover. Exported, imported and restored content is
  unchanged. Review: ready; its Low comment correction is applied; 10 of 11
  mutations were caught, and removing the disabled and hover classes passed
  every unit test because jsdom cannot see styles.
- [Body log](../src/components/BodyLog.tsx): a single or flat series sits
  on the middle line with one exact label; a varied series labels the
  lowest, middle and highest value without rounding a logged value away;
  the chart description and caption count in the singular; the title is
  "Body log", entries are hairline rows, the outline no longer jumps from
  h1 to h3, and the empty chart is hidden until an entry exists. An App test
  that still expected "Body Log" was updated in the same commit.
- Coach branch review (`feat/coach-multi-source-request`): ready after small
  fixes. No lifecycle defect in 11 probes; 19 of 22 mutations caught and the
  other 3 change no behaviour. Medium: the runner cannot apply
  athlete-confirmed duplicate links, so one run read from both Apple Health
  and Vega reaches the model twice (a probe sent two 8.2 km runs). Low: a
  caller signal without `removeEventListener` leaves reads pending
  (inherited from `runBoundCoachRequest`), and no test covers one source.
  The reviewer recommends allowing one or more sources. Not fixed; it waits
  for the user.

Checks on Node 22.23.2 on the stacked tip: `npm test` 200 files, 2813
passed, 3 skipped; lint and build pass (startup chunk 470.53 kB);
`npm run test:browser` 80 passed, 2 skipped (opt-in Vega). Not checked in
WebKit, with a screen reader or on a phone.

Backlog: Duplicate on Routines loses focus in Chromium because its button is
disabled during the save (jsdom cannot show this; other buttons disabled
while saving may do the same); Start workout and the routine editor's
Remove and Ungroup superset probably drop focus (from reading the code);
the Finish panel compares its message at render time, so it might return
after a reload (unverified); a failed exercise note save shows only in the
banner far above the field (a tradeoff for the user); the routine import
picker (`RoutineShare.tsx`) is still 36 px and the Endurance picker is
unstyled; the touch-target browser spec skips file inputs and never opens
Backup; `BodyEntryForm.tsx` shows the placeholder "in in" for inches; three
older tests restore `TZ` by deleting it, which on Windows keeps the last
zone set.

### 2026-12-14 - Workout log fixes, iOS list roles, sync removal preview, coach branches for review

Claude Code (Opus 5.5) coordinated parallel Opus 5.5 agents in their own
worktrees and one fresh Opus 5.5 reviewer (a usage limit paused it once; it
resumed from saved state), then integrated one linear stack.

- iOS list roles: 21 rendered `<ul>`/`<ol>` lists gained `role="list"`,
  because WebKit stops announcing a list once the style reset hides its
  markers. [listSemantics.test.ts](../src/listSemantics.test.ts) parses every
  app `.tsx` file with the TypeScript parser and fails on a list without the
  role; its pending table is empty. Not checked in WebKit or on a device.
- Workout log bug hunt: an agent used the log in its own headless Chromium
  with synthetic data, found 19 problems and fixed six, each with a test that
  failed first. The Finish warning about an empty exercise now disappears
  once the workout changes (it described an old revision, and its button
  could only fail). A failed finish is announced once, by the page banner.
  Counts of one read in the singular (`countOf`: "1 set", "1 exercise") on
  the workout, summary, History, Home, Routines, exercise history, Progress
  and the sync preview. Routines no longer show "Bodyweight · Bodyweight"
  for a zero added-load target. The routine editor keeps focus on an
  exercise moved to either end, and History moves focus to the new view's
  heading or back to the opened workout's row.
- [Sync preview](../src/components/AccountPanel.tsx): it names the records
  Confirm sync deletes from this phone (by ID within each kind; five named,
  then "Plus N more"), and [syncReplacements](../src/core/workoutSync.ts)
  counts records Confirm replaces with the cloud's version. Backup advice
  shows when either happens. Display only: merge rules, stored formats and
  the cloud protocol are unchanged. This makes a cloud replaced at a higher
  revision, which sync still cannot detect, visible before Confirm.
  Review: ready. Its Medium finding was that "deletes nothing" was false
  when Confirm replaced content (a 4-set workout became the cloud's 1-set
  copy); the replacement count fixes it. Low findings fixed: the live summary
  was re-created after a merge error and not announced (it now stays
  mounted), a past-tense heading and "these" for one record, and formatting
  of rows never shown. Re-review: 2395 random three-way scenarios with the
  real store, IndexedDB and a fake cloud (every kind, `__proto__` note names,
  five cloud modes): the list equalled the records deleted and the count
  equalled the records changed in every one. Its Low performance point
  (serializing every kept record per render) is fixed with a reference check.
- The conflict panel's exercise list got its role, and the preview totals
  use `countOf`, after the branches were stacked.

Checks on Node 22.23.2 on the stacked tip: `npm test` 199 files, 2782
passed, 3 skipped; lint and build pass (startup chunk 469.19 kB).
`npm run test:browser`: 79 passed, 2 skipped (opt-in Vega), 1 failed: the
finish spec still clicked the stale cleanup button that the first fix
withdraws. It now expects the warning and button to disappear after the set
is saved (folded into that fix's commit); its 2 tests pass, and lint and the
browser type check pass. The other browser tests ran on identical source.

Left from the bug hunt (Low unless marked): the Routines editor's open,
save and cancel, and Discard workout, leave focus on the page body
(Low-Medium); "Choose backup JSON file" (36 px) and the CSV picker (26 px)
are under 44 px; the backup filename uses the UTC date
(`workoutBackupExport.ts`); the CSV preview says "1 completed workouts" and
"1 sets" (asserted in `tests/browser/workout-import.spec.ts`); the routine
share preview prints "@ 0 lb" or "@ -20 lb" for bodyweight; "at
Bodyweight." mid-sentence, "No Body weight entries" and repeated Progress
empty states; the body chart with one entry or equal values labels every
tick alike and draws on the bottom line; `CompletedWorkoutEditor`,
`ExerciseNoteField` and the CSV import repeat the store error below the
banner (`ExerciseNoteField` also has an unused `useConfirmLeave()`); the
body log's "Body Log" title case, h1-to-h3 jump and boxed entries depart from
DESIGN.md. Product questions: Remove set deletes in one tap without
confirmation or undo, and RPE stays in the form after Log set. Sync preview
backlog (review L3): two body entries from one day look alike, a dropped
goal shows only its exercise and unit, and replaced records are counted,
not named.

Coach branches, local, unmerged and unpushed, synthetic only, for the
user's review. Each agent ran its focused tests, lint and build; I reran
the focused tests and checked each branch is clean, based on `11ecdd8`,
with only new files:

- `feat/coach-multi-source-request` (`c79e459`): one coach request over
  several confirmed sources keeps every read open through the model call;
  the first stop cancels all reads and late results are dropped; delivery
  is all or nothing. 42 tests; nine deliberate breaks were each caught.
  It controls account-bound reads, so it needs an independent review before
  merging; whether one source is allowed (or two are required) is open.
- `test/coach-feed-states` (`c8dac4c`): partial, denied and stale sleep
  feeds through `buildModelInput` and `requestCoachResponse`. 16 tests. It
  notes contract limits: the sleep adapter marks only a whole window as
  partial, a record may overlap its domain's gap, and a gap has no read time.
- `feat/coach-walking-evidence` (`612b2e9`): daily steps and distance
  (m or km, unconverted) per local day; a reported zero stays, an absent
  metric is noted, and overlapping sources stay separate and flagged. 15 tests.
- `feat/coach-wearable-vitals` (`c56247c`): heart rate, resting heart rate,
  estimated VO2 max and oxygen saturation as separate observations with one
  unit each; a null value becomes a `not-recorded` gap and zero is refused.
  89 tests. Resting heart rate also accepts an instant, as Health Connect
  stores it.
- `feat/coach-candidate-comparison` (`d4c5b2b`, `59b471a`):
  `node tests/coach/compareCandidates.mjs <a.json> <b.json>` compares two
  saved reply files case by case (missing replies, rejected citations,
  wording a person must judge) without a score. 21 tests.

### 2026-12-12 - Sync reset fixes, Endurance session expiry, ML health check, branch cleanup

Claude Code (Opus 5.5) ported three never-merged fixes found by the branch
audit, with two fresh Opus 5.5 reviewers, then integrated one linear stack.

- [Sync preview](../src/store/useWorkoutStore.ts): from
  `fix/workout-library-integrity` (`459fb0a`, 2026-11-17), a cloud revision
  below the saved baseline means the cloud library was reset or replaced, so
  preview uses an empty base (adds both sides, deletes nothing). The review
  (Medium) showed a replacement at the same revision was still missed and
  deleted local workouts; the same revision with different contents
  (`sameSyncData`) now counts as replaced too, with a failing-first test and a
  guard that an unchanged cloud still receives this device's deletions.
  The reviewer re-ran its probes: fixed, no false positive (key order, number
  format, -0, schema-5 rows checked).
- [Sync screen](../src/components/AccountPanel.tsx): from `34bf938`,
  `mergeWorkoutSync` returns every conflict the choices lead to (`listed`),
  so a goal conflict revealed by an earlier choice is shown and Confirm no
  longer sticks disabled; choosers stay after a merge error.
- [Endurance](../src/components/EnduranceScreen.tsx): from Codex's
  `a184381`, the first "session expired" reply clears private athlete data
  and aborts the sibling request. Review: ready; two Low test gaps closed
  with tests that fail on guard-removed copies.
- `supabase/README.md` "Use the app" now describes reset handling and says
  never to edit a row's data without raising its revision; it opens from
  Settings, not Home.
- ML health check (no commits): a fresh Python 3.12.10 venv with
  `ml/requirements.txt` passes `pytest` 787 passed, 15 skipped (PyTorch and
  MediaPipe tests not installed by design; one symlink test needs Windows
  Developer Mode); the synthetic pipeline repeats byte-identically.
- Branch cleanup (user-approved): 37 branches already in master and 31
  worktrees deleted after rechecking each with `git cherry` and a clean
  status; an orphaned 2026-12-12 02:18 Vite server on port 5251 was stopped.

Checks on Node 22.23.2 on the stacked tip: `npm test` 196 files, 2754
passed, 3 skipped; lint and build pass. Limits: a cloud replaced at a higher revision is still undetectable
without a server-side library id (needs a migration); after a detected reset,
this device's deletions since its last sync return and two active workouts
block sync until one is finished. Backlog (Low): a revealed goal conflict
has the same title as the one that revealed it.

### 2026-12-12 - Batch 3: help on demand, coach time reasons, check-in screen reader fixes, browser and Android checks

Claude Code (Opus 5.5) coordinated five parallel Opus 5.5 agents, one fresh
Opus 5.5 reviewer and three read-only report agents (a usage limit paused
four; they resumed from saved state), then integrated one linear stack.

- [App](../src/App.tsx) loads Help on demand inside the existing error
  boundary ("Opening help..."). Startup chunk 500.83 kB -> 463.98 kB
  (145.68 kB gzip); the build no longer warns about a chunk over 500 kB.
  Two App.lazy tests failed first.
- [Meal timing](../src/core/coachMealTiming.ts) reads only the exact
  `toISOString` spelling and returns `time-unreadable` apart from
  `time-imprecise`; the [demo](../src/core/coachCheckInDemo.ts) switch ends
  in a `never` check; [run comparison](../src/core/coachRunComparison.ts)
  reports a zero difference as 0, never -0. Independent review: ready;
  2,000,000 random builder times round-trip; every mutant tried was caught.
- [Check-in screen](../src/components/CoachCheckIn.tsx): model inferences get
  their own heading ("What the model infers"), the four lists carry
  `role="list"` (WebKit drops list semantics without markers; not tested on
  WebKit or a device), and each demo radio is named by its short label with
  the sentence as its description. Contrast, Larger text, 44 px targets and
  reduced motion checked in Chromium, Light and Dark.
- [Browser suite](../tests/browser/no-person.spec.ts): on master 80 passed
  / 2 opt-in Vega skips in one run and one cancel-click timeout in another.
  The click waits for model start on the main thread (one 2.6-3.8 s task;
  click 4.8-7.0 s), so that click alone gets the 70 s budget the next line
  already uses. Two full runs after the change: 80 passed, 2 skipped.
  `ci/browser-check-reliability` (`c75cbb1`) patches the old top navigation;
  its wide-font scenario passes on master at 360 and 320 px.
- Android emulator (emulator-5556, WebView 133): smoke cases 1-4 and 6
  passed, case 5 partial as expected. Checked radios and checkboxes draw in
  the accent colour: resting 6.92:1 Light, 7.75:1 Dark against the gap and
  at least 6.9:1 against the panel; the desktop 13.19/9.15 figures were the
  hover shade. No commits.
- HANDOFF corrected from an audit against the code: Settings > Endurance,
  callers of the coach modules, D-060/D-069/D-070, the built-in SHA-256,
  appearance timeouts, muscle-asset licences, finished open decisions
  removed. A branch audit found two never-merged fixes, now listed in
  HANDOFF: `fix/workout-library-integrity` (sync after a cloud reset
  deletes unchanged local workouts; a revealed goal conflict is not
  listed) and Codex's `chore/vega-ci-followups` (Endurance session expiry).

Checks on Node 22.23.2 on the stacked tip: `npm test` 195 files, 2740
passed, 3 skipped; lint and build pass. Browser suite run on the branch
before stacking (above); Android suite on master.
Backlog (Low): an unrecognised time precision is `time-imprecise` on the
meal side but `time-unreadable` on the exercise side (unreachable through
`buildModelInput`); other unstyled lists app-wide share the iOS list issue
(one `index.css` rule could cover them); AccountPanel's wrapper fieldset
around body-note conflicts has no legend; at Larger text a "Records not
sent" time can wrap between "12:34" and "PM"; no browser spec opens the
coach check-in; `tests/android/README.md` line 119 still says one virtual
CPU (the suite uses four).

### 2026-12-12 - Backlog batch: accent radios, bound-request checks, run labels, notes, numeric guards

Claude Code (Opus 5.5) coordinated five parallel Opus 5.5 agents and two
fresh Opus 5.5 reviewers (a usage limit paused four of them; they resumed
from saved state), then integrated one linear stack.

- [index.css](../src/index.css): `body` sets `accent-color` to the
  `--accent-rgb` token, so checked radios and checkboxes app-wide are ochre
  in Light and straw in Dark instead of browser blue (closes the backlog
  item). Contrast measured from 390 x 844 screenshots: at least 6:1 against
  page, card and gap. Chromium only; account and body-note conflict radios
  not rendered (need accounts or conflicting backups); not seen on a phone.
- [Bound request](../src/core/runBoundCoachRequest.ts): question, request id
  and timeout are checked before the source read, reusing
  `checkCoachRequestOptions` (now exported from
  [modelResponse](../src/core/modelResponse.ts)) and `buildModelInput` with
  empty lists; an invalid request throws even when cancelled or unconfirmed.
  Adds the model-stage return-to-same-library test. Independent review: no
  blocking defect; three Low items fixed (test commit message corrected
  before push, question-first order restored, unconfirmed-source test).
- [Run comparison](../src/core/coachRunComparison.ts): each side carries a
  copy of its label and time (Run vs Ride visible); comparability stays the
  caller's decision.
- [Check-in screen](../src/components/CoachCheckIn.tsx) and
  [demo](../src/core/coachCheckInDemo.ts): a listed record's note shows
  under its values; the fake model quotes hours and cites intervals from the
  request it receives. Default demo output byte-identical; Light/Dark
  screenshots checked.
- [Meal timing](../src/core/coachMealTiming.ts) returns `time-imprecise`
  instead of `available` with `NaN` for an unreadable time;
  [Vega evidence](../src/core/vegaActivityEvidence.ts) stores -0 as 0.
  Independent review: ready; one wrong comment (JSON can carry -0) fixed.

Checks on Node 22.23.2 on the stacked tip: `npm test` 195 files, 2723
passed, 3 skipped; lint and build pass. Browser and device suites not run.
Backlog (Low): `time-imprecise` also covers an unreadable time (a distinct
reason needs an exhaustive switch in the demo); `Date.parse` still accepts
offset-less or impossible dates in hand-built inputs; the early question
check relies on `buildModelInput` accepting empty lists; -0 from non-Vega
sources can still reach run comparison.

### 2026-12-12 - Coach batch: real demo preparation, bound request, replay, run comparison, coverage

Claude Code (Opus 5.5) coordinated five parallel Opus 5.5 agents in separate
worktrees and two fresh Opus 5.5 reviewers, then integrated the branches in
one linear stack. Synthetic data only; nothing pushed.

- [Demo](../src/core/coachCheckInDemo.ts): the request is built through
  `buildCoachTrainingInput` (meals through the nutrition adapter) and each
  explicit meal-run pair is measured by `measureLoggedMealTiming`; a date-only
  meal withholds the interval and the run's note says why. Default output is
  unchanged (deep-equal check). Carries copies of Codex's `efba611` and
  `9818760` from `feat/coach-training-input`, so that branch's two commits
  are now on master; rebasing it drops them.
- [Bound request](../src/core/runBoundCoachRequest.ts): one source-session
  read spans the source read and the model call; only the final result
  goes through `deliver`. Independent review: Medium, a source result with no
  `gaps` list reached `buildModelInput` as "no gaps"; Low, a non-AbortSignal
  caller signal left a read pending. Both fixed with failing-first tests.
- [Candidate replay](../tests/coach/candidateReplay.ts): reads a bounded
  (1 MiB) replies file, refuses repeated keys, unknown case ids and bad
  shapes, lists cases with no reply and prints structural findings apart
  from claims a person must judge. No score.
- [Run comparison](../src/core/coachRunComparison.ts): `to - from` for
  measures both recorded runs report under the same name and unit; refuses
  planned runs, repeated, unknown or gap references. Independent review: no
  blocking defect; a case-sensitivity test gap was closed.
- [Check-in screen](../src/components/CoachCheckIn.tsx): "Records not sent"
  lists categories and counts the evidence cap left out, from the request
  returned with the current result, separate from missing data; point gaps
  show as one labelled UTC time, including midnight. Screens inspected at
  390 x 844 in Light and Dark (cap lowered in the browser only).

Checks on Node 22.23.2 on the stacked tip: `npm test` 195 files, 2697
passed, 3 skipped; lint and build pass. Browser and device suites not run.
Backlog (Low): bound request validates `requestId`/`timeoutMs` only after the
source read and has no source-read timeout; effort comparison is reachable
only with demo data and `ComparedRun` carries no activity label; a changed
demo meal time can make the scripted fake answer fall back; the screen does
not show record notes. Codex's `fix/coach-instant-gap-endpoint` is not
merged; rerun the full suite when it lands.

### 2026-12-12 - Full test suite no longer times out under load

Claude Code (Opus 5.5) delegated to one Opus 5.5 agent. Intermittent
`npm test` failures were all timeouts, never assertions: Vitest 4 ran 19
workers on this 20-thread CPU, all waiting on one Vite server, so a busy
machine pushed heavy tests past their 5 s test or 10 s hook limits.
[vitest.config.ts](../vitest.config.ts) now sets `maxWorkers: "50%"`
(a `--maxWorkers` flag still overrides). Four App test files import
on-demand screens at file load instead of in a timed `beforeAll`, and
[printReport.mjs](../tests/coach/printReport.mjs) checks arguments before
loading Vite. No timeout raised, test skipped, retry added or assertion
changed. Nothing ported from `test/heavy-tests-under-load`: four of its
commits were replaced on master on 2026-11-26 and the fifth had no
measured benefit.

Before: plain full runs passed 2 of 3; runs beside ten CPU-burner processes
passed 0 of 3, failing in different tests each time. After: 3 of 3 plain
(69-73 s) and 3 of 3 under the same load (122-147 s). After rebasing onto
master: `npm test` 190 files, 2613 passed, 3 skipped; lint and build pass
(Node 22.23.2). Not measured: hosted CI, where 4 vCPUs now give 2 workers
instead of 3. Two full suites plus a build at once can still exceed limits.

### 2026-12-12 - Nutrition and sleep evidence, reviewed coach fixes

Claude Code (Opus 5.5) ran three fresh Opus 5.5 review agents, one per
unmerged branch, and integrated their results. Each review found one
Medium defect that made `buildModelInput` reject a whole multi-window
request, reproduced it with a failing test and fixed it:

- [Nutrition](../src/core/nutritionEvidence.ts): conflicting reads of one
  entry made one gap from earliest to latest read; a moved entry gave a
  68-day gap, over the 31-day limit. Each distinct read time now gets its
  own gap (`NutritionConflict.gapIds`).
- [Sleep](../src/core/sleepEvidence.ts): a record crossing the edge between
  adjacent windows was named as `sourceRecordId` in both, a
  duplicate-source-record. Only a record wholly inside the window is named;
  every id stays in `contributingRecordIds`.
- [Check-in](../src/core/coachCheckInEvidence.ts): every unanswered window
  used the gap id `check-in:unanswered` (duplicate-id across windows); the
  id now names the window. Tests also pin a check-in exactly at the planned
  start as accepted and 1 ms later as rejected, and awake overlaps
  subtracted once.

Checks on Node 22.23.2 on the combined stack: focused coach tests 71/71;
`npm test` 190 files, 2613 passed, 3 skipped; lint and build pass. Browser
and device suites not run (pure modules, no caller). Backlog (Low, not
fixed): meal timing trusts its `ModelInput` (a hand-made bad timestamp
gives `NaN`); nutrition date-only spans are wrong for 9999-12-31 and before
1970 (rejected later by `buildModelInput`); one meal read through two
relays still counts twice; no test for an invalid nutrition `readAt`.
`feat/coach-explicit-check-in` is superseded by master.

### 2026-12-12 - Check-in evidence, meal timing and HealthKit export check

Codex (GPT-6) added [planned-run and self-report evidence](../src/core/coachCheckInEvidence.ts).
Two Codex agents implemented [logged meal timing](../src/core/coachMealTiming.ts)
and the [HealthKit export checker](../scripts/verify-healthkit-entitlements.mjs).
Independent review prompted known event-zone retention, rejection of paired
check-ins after a run starts, and rejection of the same resolved export path
twice. The eventual caller supplies an upcoming run and identifies which
nutrition record is a logged meal. The CLI checks the supplied JSON fields
and does not verify the signature, installation or on-device permission.

All 35 new focused tests passed. After rebasing onto the five Claude
slices below, the full suite passed 2579 tests with 3 skipped in 188 files;
lint and build passed. Browser and device suites were not run for this
pure code and CLI work. No live data, model caller or app wiring was added.

### 2026-12-12 - Five coach evidence slices

Claude Code (Opus 5.5) coordinated five parallel agents (Opus 5.5), one
branch and worktree each, from master 50bd7e3. All used synthetic data;
none added a live source, model call, persistence or network access.

- [Duplicate merging](../src/core/coachActivityDedup.ts): merges only
  athlete-confirmed links; keeps every member's source in `merges` and a
  `mergedIdOf` lookup; the merged record keeps the primary (first ID)
  member's time; differing measurements or times are reported and the
  measurements dropped. A fresh review found two Medium defects (a repeated
  source read hidden behind a merge, counting one run twice; an invented
  union time span) and three Low ones; all were fixed and the reviewer's
  probes re-checked. Exact-match measurement comparison remains, so real
  copies will often lose distance or duration (user decision).
- [Source session](../src/core/coachSourceSession.ts): in-memory bindings of
  a confirmed health store or external account to the active library;
  sign-out, library switch, disconnect and close abort pending reads, late
  results are discarded with a reason, and reconnection needs a fresh
  confirmation. A fresh review found no Critical/High/Medium issue; its
  three Low findings (generation check, weak test, sign-out note) were fixed.
- [Coach demo](../src/components/CoachCheckIn.tsx): origin and relay for
  every observed record; gap spans and zone-less times in labelled UTC, with
  regressions run under two process time zones. Self-reviewed with Chromium
  screenshots at 390 x 844 in Light and Dark. Gaps still carry no source
  zone in the model input contract.
- [Workout evidence](../src/core/workoutEvidence.ts): fixes the backlog item
  in the workout evidence entry below; control characters and lone
  surrogates in a stored exercise name become U+FFFD in the label, with the
  stored name recorded. Self-reviewed.
- [Evaluation report](../tests/coach/report.ts): `node tests/coach/printReport.mjs`
  prints a deterministic report of replayed fixture replies; its command
  test adds about 9 s to `npm test`. Self-reviewed.

Each branch passed focused tests, then full tests, lint and build on Node
22.23.2. Integrated one at a time by rebase and fast-forward, with the full
checks rerun at each step; final master passed 2544 tests with 3 skipped in
185 files, plus lint and build. Browser, Android and device suites were not
run. Neither new core module has a caller yet.

### 2026-12-12 - Vega activity evidence and coach demo request identity

Codex (GPT-6) prepared [Vega activity evidence](../src/core/vegaActivityEvidence.ts)
from one recorded summary, preserving elapsed and moving time separately,
units and the Vega ID. It excludes import filenames and routes, and omits
zero heart-rate values after independent review. Elapsed time is rounded
to Vega's seconds. No live source, model call or account join was added.
A Codex helper fixed the [demo](../src/components/CoachCheckIn.tsx) so
switching away and back starts a fresh request with its own loading state.
Its red regression and Chromium checks in Dark and Light at 390 x 844
verified the replacement behavior.

A full run first exceeded the default timeout in a pre-existing model
input stress test. Rerun passed for the adapter. The combined adapter,
demo and evaluation tree passed 2440 tests with 3 skipped in 181 files.
After rebasing onto the separate workout evidence work, 107 focused tests,
lint and build passed. Full browser and native/device suites were not run.

### 2026-12-12 - GymBro workout history as coach evidence

Claude Code (Opus 5.5) added [`prepareWorkoutEvidence`](../src/core/workoutEvidence.ts),
which converts validated history into `PreparedRecord` evidence for
`buildModelInput`: one record per actually logged set of each completed
workout overlapping a window of at most 31 days. Records keep the workout's
times (time zone unknown), exercise name, set position and kind (missing
kind is regular), reps, RPE when logged, and the load in the workout's own
unit; bodyweight sets report added load or assistance. Active workouts,
targets, exercises without sets and notes are left out. Stored IDs can be 80
characters each, so record IDs name the workout and positions and a
`sources` map returns exact workout, exercise and set IDs. Self-reviewed: a
read-only reshaping of validated records, with no data format, storage,
import, network, media or analysis-algorithm change. Checks: 10 focused
synthetic tests (one through `buildModelInput`); after rebasing onto the
check-in screen and evaluation cases, 181 files, 2436 passed and 3 skipped,
with lint and build passing on Node 22.23.2. Browser suite and devices
not run; no screen calls the adapter yet. Backlog: per-set records use the
evidence budget quickly over long windows (the builder reports what it
omits); exercise names with control characters, which the workout validator
allows, make `buildModelInput` reject the request.

### 2026-12-12 - Synthetic coach evaluation cases

Claude Code (Opus 5.5) added [paired evaluation cases](../tests/coach/fixtures/index.ts)
that keep one question and change one piece of evidence: meal times become
diary dates, shorter sleep precedes the harder runs, the morning check-in
becomes an unanswered gap, and the planned run is removed. Each case pins the
builder's E/G references and records expected facts (quoted values checked
against the records), supporting records, required gaps, a suggestion rule
and claims to reject. Careful and carried-over fake replies replay through
`requestCoachResponse`; a structural review flags missing support or gaps,
disallowed suggestions and no answer. One test shows the checker accepting
an invented meal gap that only a reviewer can reject. Vitest and the source
type check now include `tests/coach`. Self-reviewed: test-only, synthetic,
no production change. Checks after merging master: 180 files, 2426 passed
and 3 skipped; lint and build passed. Five deliberate fixture breaks each
failed the intended test. Browser and device suites not run. No real model
evaluated; conditional wording is a reviewer-only check.

### 2026-12-12 - Synthetic coach check-in screen

Claude Code (Opus 5.5) built a development-only screen, Settings > "Coach
check-in (demo)", that runs both coach contracts on synthetic records. A
forked Claude helper wrote the screen and its settings entry; the main
session wrote the [demo data and fake model](../src/core/coachCheckInDemo.ts),
reviewed the screen and did the visual check. The example is meal timing
before four comparable easy runs, with a planned run as the question subject
and two gaps (an empty diary day, no morning check-in). The accepted answer
shows code-copied values, the model's text labelled as unchecked AI text, and
expandable cited records with origin and relay. The other answer cites `E99`,
a record never sent, so the screen falls back to the records and gaps only.
Production builds contain only the two inert label strings, as with
Endurance. Self-reviewed: display only, no data, storage, network or analysis
change. Checks: 179 files, 2391 passed and 3 skipped; lint and build passed;
rendered at 390 x 844 in Dark and Light with both answers. Browser suite and
devices not run. Backlog: native radios show the browser's blue in Light app
wide; gap dates use the device time zone because gaps carry none.

### 2026-12-12 - Synthetic coach response checker

Claude Code (Opus 5.5) implemented the [response contract](../src/core/modelResponse.ts)
with injected fake models. Codex (GPT-6) fixed independent review findings
on malformed arrays and adapter objects, request snapshots, coverage gaps,
and cancellation. The checker resolves observations from the original
records. Interpretation and suggestions stay labeled as model-generated.
Full suite passed with 2375 tests and 3 skips in 177 files before the final
cancellation fix. After that fix, all 33 focused tests, lint, and build
passed. Browser and native checks skipped for this pure module. No live
model or app screen yet. Next: exercise the contracts in a synthetic screen.

### 2026-12-12 - Synthetic model evidence builder

Claude Code (Opus 5.5) implemented the [input contract](../src/core/modelInput.ts).
Codex (GPT-6) addressed independent review findings on the target record,
source read time and day boundaries. Fresh rechecks passed. The builder
uses prepared records and a provisional size and recency policy. No app
caller, live model, health connector or claim of inference quality yet.
Checks on final code: 14 focused tests passed, 2357 passed and 3 skipped
across 176 files, lint and build passed. Browser and device suites skipped
for the pure module. Next: the response contract and model test double.

### 2026-12-12 - Cross-source training insights proposal

Codex (GPT-6). Checked provider documentation and existing Vega scope.
A fresh Codex review identified missing outcomes for the exact Sunday example
and a source-to-library identity gap. The [draft](superpowers/specs/2026-12-12-cross-source-training-insights.md)
addresses both and proposes an on-device synthetic check-in first. No app
code, live connector, device test or scientific validation in this step.
The user then clarified that the model should infer relationships across
domains and GymBro should prepare enough context for the model. The first
implementation task is the synthetic model-input contract. Live provider
access and real-model data flow still require verification.

### 2026-12-12 - Training redesign merged with a chalk-and-iron identity

Claude Code (Opus 5.5). Self-reviewed; styling and navigation only, no
data, storage, network or analysis change.

- Merged the unpushed December training redesign (`feat/product-training-experience`:
  shadcn-style controls on Radix, a four-tab bar, Home secondary screens in a
  settings sheet, the focused workout screen) with master. Endurance (dev only)
  is a settings-sheet row; its opt-in browser test opens it there.
- `style(ui)`: the visual identity in [DESIGN.md](DESIGN.md). Steel surfaces
  and chalk text on the unchanged page colours, plate yellow only for the
  primary action and current-tab marker, Barlow Condensed for titles and
  numbers of record, rules instead of nested cards, tighter radius hierarchy,
  no shadows or glows, docked tab bar. The equipment photo and its credit are
  removed. A contrast test now covers primary-action text.
- AGENTS gains a Visual design section pointing to DESIGN.md.
- Checks: `npm test` 2343 passed / 3 skipped (175 files); lint clean; build
  passed; `npm run test:browser` 80 passed / 2 skipped (opt-in Vega cases).
  An earlier browser run had 2 failures from a dev-server reload caused by
  editing the Tailwind config mid-run; the rerun on final code passed.
  Screens were reviewed as 390x844 screenshots in Dark and Light.
- Not run: Android emulator, iPhone. Not shown: how the look is received by
  users, or on a real phone in gym lighting.

### 2026-12-11 (evening) - Coach insight follows D-071

Claude Code (Opus 5.5). Self-reviewed; display-only change, no account,
network or data change.

- `baeed6f`: the Endurance insight no longer shows the model's self-rated
  confidence (the client still checks the field in Vega's answer).
- `ac3b2ac`: every insight is labelled. "Demo coach" only when every model
  Vega names is the mock; otherwise "Written by AI", with the model's name
  when Vega gives one. Unnamed models also read "Written by AI".
- Checks: `npm test` 2320 passed / 3 skipped (172 files); lint clean; build
  passed. Not run: browser suite and the opt-in Endurance tests against a
  running Vega (the mock's "Demo coach" label they check is unchanged).

### 2026-12-11 (later) - D-071 Endurance through Vega accepted

Claude Code (Opus 5.5). The user accepted the recommended draft; D-071
records it and AGENTS points to it. Documentation only. Open code follow-up:
the insight still shows the model's self-rated confidence and labels only
the mock coach.

### 2026-12-11 - Independent review of the Vega account and network change

Claude Code (Opus 5.5), in a fresh session that never saw the
implementation conversation. Reviewed `f0598f5`, `092ab3d`, `87ef0a2`,
`d0259bd` against the prototype plan. No Critical or High findings.

- Confirmed sound: the proxy and its athlete check share one path pattern;
  the check binds the exact forwarded cookie; production builds hold no
  Vega code (fresh build searched); Vega's cookie is HttpOnly/SameSite=Lax
  with an origin check; Docker publishes on 127.0.0.1 only; athlete data
  clears on a 401; no keys or personal emails in `vega/`.
- Medium, open, user-owned: no accepted decision covers Vega in GymBro
  (DECISIONS has no entry). The phone step would add a second account
  system, upload GPS and heart-rate data, and show model-written coach text
  with self-reported confidence; with `MODEL_PROVIDER=gemini` the "Demo
  coach" label disappears. Needs a decision before native Endurance work.
- Low, fixed: the athlete check had no test outside the opt-in browser spec.
  `src/vegaDevProxy.test.ts` runs the real `vite.config.ts` dev server
  against a fake Vega (forward, 401, 503, near-miss paths, absent from
  build/preview); `src/core/vegaClient.test.ts` covers the response checks.
  Removing the check fails 16 cases; a wider proxy pattern fails 4.
- Low, fixed: Vega's 403 origin refusal now names the page address and
  `CORS_ORIGINS` instead of a generic message.
- Not fixed, noted: `VEGA_API_TARGET` is not limited to loopback;
  `vega/docs/threat-model.md` describes the class deployment's setup
  (no secrets; publishing was agreed by the team).
- Checks: `npm test` 2315 passed / 3 skipped (171 files); lint clean;
  build passed. Not run: browser suite, opt-in Endurance tests against a
  running Vega, Vega's backend tests (no Vega code changed).

### 2026-12-10 (later) - README rewrite and unused analysis code removed

Claude Code (Opus 5.5). Self-reviewed; no saved-data, account or analysis
behavior changed.

- `ccc5f31`: removed `ElbowTimeline`, `ElbowSummaryPanel`,
  `core/elbowSummary` (reachable only from their own tests since
  `JointTimeline` replaced them) and the unused `CheckIcon`/`SpinnerIcon`.
  `core/elbowAngles` and `core/math.ts` (mirrored by `ml/`) stay.
- `8d52c1a`: README rewritten around what the app is, its claim limits,
  running/checks, Endurance with `vega/`, and the code layout.
- Checks: `npm test` 2275 passed / 3 skipped (169 files; 73 tests left with
  the removed modules); lint clean; build passed; browser suite on Linux
  (Playwright 1.64.1 image) 70 passed, 2 skipped (opt-in Endurance). The
  Endurance pair passed separately against Vega from `vega/`.
- Hosted "Non-human browser checks" fail on `master` at both `15266cb` and
  `d0259bd`; the same suite passes locally on Linux. The hosted log needs a
  signed-in GitHub view; cause not yet found.
- Local housekeeping: 125 merged, clean worktrees and 170 merged branches
  removed from the main checkout. 38 worktrees remain (unmerged, or with
  uncommitted work in `GymBro AI-ml-data-3`).

### 2026-12-10 - Vega endurance service in `vega/`

Claude Code (Opus 5.5). No independent review yet (accounts/network
change: one is still owed per AGENTS before relying on it).

- `f0598f5` (from the baseline branch): dev-only Endurance screen and
  `/vega-api` proxy. This branch adds a cleaned Vega snapshot as `vega/`
  (480 files, synthetic data only), `VEGA_API_TARGET` for the proxy and the
  opt-in browser test, and `vega/**` in ESLint's ignores (Vega uses oxlint).
- Checks: `npm test` 2348 passed / 3 skipped (172 files); `npm run lint`
  clean; `npm run build` passed, no `vega-api` in `dist/`; `npm run
  test:browser` 72 passed with `GYMBRO_VEGA_TEST=1` against Vega started
  from `vega/` on port 28000 (demo coach). Vega itself: 961 backend tests
  (Linux), ruff, frontend tsc/oxlint/56 tests, and an import -> training log
  -> insight check through its own `/api` proxy.
- Limits: browser only; no phone networking, unified sign-in or hosting.

### 2026-11-28 (later) - Safety copy (D-070), accessibility check, display fixes

Claude Code (Opus 5.5); fresh independent review and re-review (Claude
subagent) of the safety copy. Nothing pushed.

- `c901403`..`dec153d` (D-070): native safety copy per library in
  `Directory.Library`, two alternating files, coalesced writes, background
  write, restore/replace/Not now offer on Home. Review: request changes (two
  Major: an unreadable copy counted as missing and could be overwritten by an
  empty library; "Not now" could expire once revisions passed the copy's);
  fixed with not-found vs unreadable reads and a persistent hold file, plus
  two Minor fixes (paused line, clearing write errors). Re-review: approve;
  its new Minor (a torn file beside an older copy of an intact library) fixed
  in `dec153d`. A self-found defect (old higher-revision file winning after a
  restore) fixed in `8ecb840`. Backlog: no copy offer when the library fails
  to load (the rescue file covers it); phone write cost unmeasured.
- Accessibility: axe-core 4.10.2 run from a scratch folder (not a project
  dependency) on 10 screens x light/dark at 390 px, including an active
  workout: no violations. Body log and Account screens were not reached by
  the script.
- `d8db2dd`: Progress tables fit 360 px at Larger text (were 39-52 px too
  wide), the exercise example is "e.g. Squat" (old one was cut off), and the
  drop-area message stays at full contrast while a clip is loaded. New
  `tests/browser/display-fit.spec.ts` and a unit test fail before the fix.
- Process notes: one commit was first made with a type error in a new test
  and amended before any push; a leftover development server of this session
  on port 4183 was stopped during the accessibility run.
- Help explains the safety copy, storage request and rescue file.
- Checks on the combined branch: npm test 2347 passed / 3 skipped (171
  files), lint, build; browser suite 70/70.

### 2026-11-28 - iOS startup check, storage safety, storage design

Claude Code (Opus 5.5); fresh independent review (Claude subagent) of the
storage change. Nothing pushed.

- `9008ea1`: the hosted iOS simulator job required "Bench press" on the
  first screen, which a fresh install no longer shows (Home under the
  first-run intro; rendered and read in Chromium). It would have failed on
  the first push. The check now needs the brand plus "Log workouts" or
  "Start workout"; `scripts/simulator-screen-labels.test.mjs` ties those
  labels to the app source on any platform. Swift compiles only on macOS CI.
  Workflow, Info.plist and privacy manifest otherwise parse; `npm test`
  takes about 60 s locally, well inside the 15-minute shared job.
- Data-loss audit of save, restore, sync, delete, account switch and app
  origin: atomic revision-checked saves, additive restore and three-way sync
  hold up; typed set values survive a refused save; deletes confirm; native
  server overrides are already refused. Two defects found and fixed:
  - `fffaacf`: nothing requested persistent storage, so WebKit/Chromium may
    evict the whole library under storage pressure. The app now requests it
    at startup; Backup shows whether the device agreed.
  - `c38b1ba`: after a failed load every export was disabled. The error now
    offers "Save unreadable data as a file": a read-only raw reader (never
    creates or writes the database) and a tagged JSON rescue file, saved
    through the existing local download/share path. Not restorable in-app.
- Review: approve with fixes (three Minor, two Nit); all fixed in `e1c0861`
  (rarer types tagged, "did not confirm" wording, reader/repository
  interplay tests, single clock read, reader error test).
- `7d7a690`: [storage proposal](superpowers/specs/2026-11-28-workout-storage-design.md)
  recommends a native safety copy (backup format in `Directory.Library`)
  first and per-workout records only if iPhone timing shows slow logging.
  Not accepted.
- Checks on the combined branch: npm test 2313 passed / 3 skipped (166
  files), lint, build; browser suite 68/68.
- Limits: whether iOS/Android web views grant persistent storage, and the
  rescue flow on a phone, are unverified. Codex's unmerged
  `chore/autonomous-followups` holds the Android appearance and share fixes
  and the dependency repair; it is not part of this round.

### 2026-11-27 (later) - Library limit, faster saves, text size and light mode

Claude Code (Opus 5.5) coordinating Claude subagents; fresh independent
reviews (Claude subagents) for both storage branches. Nothing pushed.

- D-069 `7e630b0`..`52c3ab6`: library size measured in backup and exact
  Postgres jsonb bytes (limit 4,128,768) with the old 1,000,000-character
  rule kept for legacy records; 1000 workouts now use about 61-78% of it
  (old cap failed near 430). Docker PostgreSQL 17.12 test matches measured
  bytes exactly. Specific full-log, oversized-file and merge messages; Home
  note at 90%. Review: approve with fixes (two Minor message issues, fixed);
  28 edge-case values matched Postgres byte for byte.
- `4686866`..`9a161d7`: saves reuse frozen, already-validated history and
  compare the read-back record with the last commit (full validation on any
  difference). Store data is deep-frozen. Log set median, Chromium:
  200 workouts 34.5 -> 24.5 ms, 1000 workouts 165 -> 92 ms (4x CPU 1059 ->
  635 ms). Review: approve; no in-place mutation of store data found, browser
  suite 66/66 on that branch; two cache-key tests added at its request.
  Remaining per-save cost at 1000 workouts is about 92 ms (read-back clone,
  two stringify and two size measurements); constant cost needs per-workout
  records, a stored-format change needing a decision.
- `3c0f622`..`267792a`: small labels sized in rem, field outlines 3:1 in both
  themes (were 1.2-1.5:1), light-mode progress ring in the theme pink, tab
  labels fit at Larger text on 360 px; new browser spec
  `text-size-light.spec.ts`. Self-reviewed. Left: a faded hint in the
  disabled drop area, Progress table View column needs side-scroll at Larger
  text, the exercise-name placeholder truncates at Larger text.
- `d23535f`..`a77279b` (self-reviewed): Home checks a library object once
  for its weekly summary (3.3 -> 0.06 ms per render), the plate calculator
  body is built only while open (Workout screen 131 -> 62 elements empty),
  Progress reuses two date formatters. At 4x CPU, long tasks fell about a
  quarter to a third on Workout tab, Repeat last and Log set; at 1x no action
  has a long task. Remaining cost is element creation, forced layout from
  focus calls, and busy-flag re-renders; `content-visibility` is a
  candidate needing device checks.
- Checks with all of the above: npm test 2282 passed / 3 skipped (158
  files); lint and build pass; browser suite 68/68. `npm run test:sync-db` passed on the capacity branch.

### 2026-11-27 - Smoothness and touch audit, load-stable tests

Claude Code (Opus 5.5) with two Claude subagents; nothing pushed. Audit
method: production build in Chromium at iPhone 12 Pro Max size (428x926,
touch), 200 synthetic workouts restored through the Restore screen, frame
gaps, long tasks and layout shifts per action at normal speed and with a 4x
CPU slowdown. Normal speed: tab changes, Progress, History and theme
switches respond in 35-150 ms with no layout shift. Not phone evidence.

- `59c9b98`: cards no longer use backdrop blur (flat background, no visible
  pixel change); a Routines scroll dropped 26-61 frames before, 3 after.
- `a9ccc97`: hover styles apply only on hover-capable pointers (iOS keeps
  :hover after a tap); `.btn` and tabs get a pressed state. Chromium touch
  emulation does not trigger :active, so the pressed look is device-unverified.
- `b6d0173`: the clip card animates position only; framer-motion's size
  animation squashed the card (caught at 26% height in the dev build).
- `5f4b1da`: every control on six main screens is at least 44 px at 360 px
  wide (about 70 were smaller); new browser test `touch-targets.spec.ts`.
- Subagent, core tests (`c7bdc44`, `7bb9f03`, `19b9227`): icon check samples
  only edge pixels (output byte-identical; 512 px case 1055 -> 60 ms), size-cap
  fixtures use 80-character set IDs; raised timeouts removed.
- Subagent, UI tests (`6143750`, `15706ab`, `8759057`, `7b2bb0e`): the
  exercise picker builds its library panel only while open (100-row editor
  9231 -> 2697 DOM nodes, five keystrokes 605-834 -> 156-265 ms in jsdom);
  Analyze label audit preloads its screen; warm-up waits use store state, not
  a 3 s deadline. Self-reviewed: no issue found.
- Each subagent fix was checked by breaking the guarded behaviour; every
  changed file passed five runs under a CPU burner.
- Backlog: each save validates the whole library four times and rewrites it;
  Log set took 20-34 ms with no history and 64-83 ms with 200 workouts at
  normal speed (503-943 ms at 4x), so it grows with history. A change is a
  storage-behaviour change and needs its own task and independent review.
  Restoring a 1000-workout synthetic backup was refused (not investigated).
  Screens now fade in (160 ms opacity, one frame with reduced motion).
- Checks: npm test 2226 passed / 3 skipped (153 files); lint and build pass;
  full browser suite 66/66 (8.4 min, port 4179).

### 2026-11-26 - Rep measurements, turnaround timing, CV result, Codex fixes

Claude Code (Opus 5.5) with Claude subagents; Codex implemented three app
fixes, integrated here. Test split unread; nothing pushed.

- `5758ce0`: proposal (not accepted) for in-app rep counting at
  `docs/superpowers/specs/2026-11-26-in-app-rep-counting-design.md`: per-
  exercise exact-count gate on the 95% lower bound with at least 30 pilot
  videos, evidence per rep, explicit "not counted" reasons, six open
  questions for the user.
- `f28feaf`: `gymbro_ml pilot` scores turnaround ("Bottom") timing on matched
  reps per exercise (median and 90th-percentile absolute error, bias, share
  within 0.25/0.5 s, skipped counts) and the same between annotators; the
  cycle network reports "not provided".
- `ca920a4`: grouped K-fold helpers. Train-only 5-fold CV of per-exercise
  rest/turnaround thresholds (3x3 grid, criterion pre-registered) did not
  pass: within-one 0.514 (v2) vs 0.508; best bench +4.6 points; selected
  settings unstable across folds. No v4; dev not opened. With v3 and the
  undercount study this suggests hand-tuned rules have reached their limit on
  this dataset; a learned counter needs consented training data.
- `d629601`, `6c194cb`: offline `gymbro_ml rep-measures` (phases, tempo,
  signed excursions, hold at the turnaround, per-set medians and quartiles
  for n >= 4, per-measurement unavailable reasons; output grouped as given,
  observed and derived). Fresh independent review found a turnaround accepted
  after any one-sample reversal (41% of jittery never-reversing synthetic
  reps) and a whole-run abort on one bad rep; fixed with a prominence rule
  (max of 5 degrees and 25% of the rep range, 0.1 s each side) and per-
  recording exclusion. Turnaround available for 73.6% of train and 75.9% of
  dev labelled reps (bench 50.6%, sit-up 55.3% on train). No angle ground
  truth; RepCount has no turnaround labels.
- Codex `b1a3ee8`: Android appearance committed to SharedPreferences before
  the change is shown (D-042 amendment); review: no Critical/Important
  findings; minor backlog: brief theme flash at startup if localStorage lost
  the write, no timeout if the bridge never answers. Codex `dd2176c`: the
  Android WebGL GL_INVALID_OPERATION messages trace to the pinned MediaPipe
  GPU path in the emulator; app unchanged. Codex `25dc309` moves the SHA-256
  fallback into a Web Worker (built as a self-contained asset, packaged on both
  platforms, precached); review approved; `fbc9dff` adds an in-thread fallback
  when the worker cannot start or errors, so the ID is not lost.
- Checks: npm test 2220 passed / 3 skipped; lint and build pass; browser
  fingerprint and labeling specs 5/5; Android helper tests 25/25; ml pytest
  passes. Not verified on a device.

### 2026-11-23 - iPhone-to-Windows transfer, Codex integrations, UTF-8 labels

Claude Code (Opus 5.5) with Claude subagents. Nothing pushed.

- `6b3857a`, `b448465`, `79871a3`: iOS `UIFileSharingEnabled` and
  `LSSupportsOpeningDocumentsInPlace` expose the app's Documents folder in
  Files and in Windows' Apple Devices app (Apple Support 120402), so pilot
  files move by cable without a cloud service; an "About this folder.txt"
  note is written at iOS startup because an empty folder is not listed.
  Fresh independent review: Documents is included in iCloud Backup, so the
  guide and note now say to delete files after copying (or turn off the
  app's backup). A guard test fails on any Filesystem directory that maps
  to Documents on iOS. Unverified on a device: folder visibility and
  whether Apple Devices copies subfolders.
- `a684114`: Android smoke picker waits for a stable drawer and for the
  media index to list the pushed fixture; three consecutive full runs.
- Codex `test/heavy-tests-under-load` integrated (`dcc2a5a`): npm test 2184
  passed in three runs under 10 CPU-burning processes, no timeouts. Codex
  `fix/native-theme-bars` integrated (`98516c8`..`47829d8`): the owned AVD
  now boots with 4 CPUs and animations off, and the suite dismisses system
  ANR dialogs and waits for quiet; two consecutive runs measured Light and
  System bars 245/247/251 and Dark 5/7/13. The startup console error
  "reading 'triggerEvent'" is Cordova's pause/resume event fired before the
  bridge loads on a slow boot; the app listens to neither event and it did
  not recur with 4 CPUs.
- `e3c7351`: three labels stored as Windows-1252 bytes ("Opening body log…",
  "Opening routine sharing…", "Name (A–Z)") now valid UTF-8; a test checks
  every text file under src/, scripts/ and tests/.
- Checks: npm test 2195 passed / 3 skipped; lint and build pass; Android
  helper tests 25/25.

### 2026-11-22 - iPhone readiness: hash fallback, first check, Save all on Android

Claude Code (Opus 5.5) with Claude subagents. Nothing pushed.

- `b925aea`, `4d1173c`: a dependency-free incremental SHA-256
  (`src/core/sha256.ts`) computes the Recording ID only when `crypto.subtle`
  is missing; same bytes and order as Web Crypto, so devices agree. Tested
  with NIST vectors, every length 0-130 against Node crypto, and split
  boundaries; the reviewer also matched 0-300 bytes, 8 MiB and 600 MiB.
  Fresh independent review (Claude subagent): approve. Evidence that
  `capacitor://` is a secure context on recent iOS is indirect (WebKit bugs
  222861, 220184); the fallback may never run. Backlog: the fallback hashes
  on the UI thread (about 0.2-0.5 s estimated for 8 MiB on an iPhone 12,
  unmeasured) and cannot be cancelled mid-hash.
- `55e0ce1`: ml/PILOT_GUIDE.md opens with "First check on your iPhone (10
  minutes)": Take Video, Photos versus Files Recording ID, Save all files and
  cancel wording, a 2-minute processing run, and marks after switching apps.
- `c465b5f`: Android emulator smoke covers Save all: one chooser titled
  "Sharing 2 files" with Quick Share, Drive, Messages and Photos offered,
  two cache files, cancel status, and the leave guard still active. The
  existing native picker step flaked once in three runs (tapped Downloads
  while the drawer was moving).
- `9d22b16`: HANDOFF compacted from 383 to 119 lines; details stay here.
- Checks: npm test 2176 passed / 3 skipped (the known load-sensitive a11y
  test timed out once and passes alone); lint and build pass; Android helper
  tests 9/9; pilot guide test passes.

### 2026-11-22 - Native appearance synchronization and stricter smoke evidence

Codex implemented; a fresh independent Codex reviewer found no material issues
(exact model identifiers were not exposed). Branch `fix/native-theme-bars`,
unmerged/unpushed: `62a61d6` app fix, `3452318` smoke checks. Includes local master
through `9d22b16`; its last change was documentation only.

- `src/mobile/useNativeAppearance.ts`, its bounded Android plugin/overlays and
  App wiring apply the resolved theme to native padding and icon style in order.
  Queued obsolete updates are skipped; configuration changes restore the overlay.
  No OS setting, dependency, workout format, preference-storage or media change.
- Tests cover resolved System/manual choices, browser/iOS boundaries, ordering,
  superseded work, unmount and bridge failures. Full source check with
  `npm test -- --pool=threads --maxWorkers=2 --testTimeout=15000`: **2179 passed,
  3 existing skips, 145 files**. Also passed: 15 separate Android helper tests,
  lint, production build/mobile sync (28 files/platform), `assembleDebug`
  (184 tasks). Earlier loaded runs had worker/time-limit failures; these are the
  completed final checks, not a claim that default parallelism is reliable.
- `tests/android/` adds explicit appearance-only coverage, app-window flag
  parsing, native background samples and visible foreground contrast in fixed
  Pixel 8 portrait regions. A flags/background-only run was rejected after its
  screenshot still showed white Light-mode status text; requested flags alone
  are insufficient. Unknown/truncated dumps fail. Hidden retained ANR windows
  no longer trigger recovery; detection and successful Wait taps are separate.
- Final real APK run (`2026-11-22T20-53-22-835Z`, ignored smoke output): **1 passed,
  6 failed, 2–5 not run**, report exit 1. No console errors or observed remote/write
  requests. Case 6 measured status RGB **98/99/100**, expected **245/247/251**,
  while a focused `Application Not Responding: system` dialog dimmed/covered the
  app (`6.png`, `environment-window.txt`). Earlier attempts also had System UI
  ANRs. This obstructs rendering evidence; it does not establish an app defect
  or a native contrast pass. The final APK hash matched the report.
- Owned emulator shutdown was confirmed; the user's emulator was untouched.
  Next: rerun the strict appearance check on a stable owned AVD before integration.
  No full native suite/browser suite, configuration-change runtime check, camera,
  physical-phone performance/heat/battery, iOS or release validation here. The
  earlier immediate-stop preference-loss limit remains; storage was not changed.
  Architecture, scoped guidance and suite instructions now describe ownership
  and these limits. Teaching: continued development authorized; D-024 proceed.

### 2026-11-22 - Save all study files at once; dependency audit

Claude Code (Opus 5.5) with Claude subagents. Nothing pushed.

- `bc00f09`: "Save all files" shares labels JSON and marks CSV (plus the pose
  trace only when the unpersisted, default-off "Include pose data (save it on
  one phone only)" box is ticked) through one `Share.share({ files })` call;
  browser falls back to separate downloads; names and contents identical to
  single saves; validation before any write; failed writes or shares delete
  every attempted cache copy. `49d22f4`: a closed share sheet now says the
  files may not have been saved (Android reports "Share canceled" for some
  targets that did deliver). Fresh independent review (Claude subagent):
  approve, no Critical or Important findings.
- Backlog from review: Android resolves a share as success if the app was
  stopped while the sheet was open (marks then count as saved; pre-existing);
  a declined multi-download prompt in desktop browsers still counts as saved;
  `ACTION_SEND_MULTIPLE` with `*/*` may be refused by some Android targets;
  none of the cancel or multi-file behaviour is checked on a device.
- Dependency audit (read-only): `npm audit --omit=dev` finds nothing in the
  shipped app; 19 advisories (5 high) are dev/build-only (vite dev server,
  postcss, nanoid, browserslist, source-map-js, lint and asset tools), all
  fixable by `npm audit fix` without `--force` within existing ranges. Not
  applied: changing the public lockfile is the user's decision. ml/ has no
  known vulnerabilities; the venv's setuptools 78.1.0 has advisories (fixed
  in 84.1.0), unused at run time.
- Checks: npm test 2169 passed / 3 skipped; lint and build pass; browser
  suite 63/63; pilot guide test passes; no device or emulator run.

### 2026-11-22 - Undercount causes (train only) and iOS readiness

Claude Code (Opus 5.5) with Claude subagents. Test split unread; dev not
opened (seen twice: v2, v3); nothing pushed.

- Train-only classification of the 3,387 reference reps rule v2 misses
  (533 recordings; 274 under, 99 over, 160 exact), first matching cause:
  unobserved main joint 19%, range too small 17%, threshold placement 29%
  (477 never start from rest 0.75, 278 never return, 235 never reach the 0.30
  turnaround), merged 0%, end timing over 0.5 s 11%, other 24% (mostly phase
  offsets, lost tracking, and short reps with no prediction). Shares vary by
  exercise: threshold placement 47% of push-up misses; unobserved 32% of
  bench; range 31% of sit-up. Normalisation squeeze ruled out: recording
  range over median labelled rep range is 0.99-1.18 for undercounted
  recordings (5th-95th percentile scaling). The pre-registered criterion
  (one cause at least 35% of misses in at least 3 exercises) was not met,
  so no v4 was built and dev was not evaluated. Implication: a fix must be
  per-exercise or learned, not one global rule change. Category cutoffs are
  diagnostic, not validated; one unlicensed dataset.
- `77635d8`: iOS `Info.plist` now declares camera and microphone purposes;
  the video input offers "Take Video" on iOS, which terminates an app without
  them. Test added. Android shows only a file chooser (no `capture`), so it
  needs no camera permission. Source review found the iOS share/save path,
  non-SIMD MediaPipe fallback and safe-area handling sound; device-only
  unknowns: Photos re-encoding (recording ID, pose quality), `crypto.subtle`
  under `capacitor://`, and unsaved marks lost if iOS kills the page.
- Checks: npm test 2155 passed / 3 skipped; lint, build and mobile sync pass.

### 2026-11-22 - Rule v3 negative result, touch targets, load-sensitive tests

Claude Code (Opus 5.5) with Claude subagents in their own worktrees; Codex's
Android smoke suite (a9d06c7) and rule-v2 failure study (06c9201) were
reviewed and fast-forwarded. Test split unread; nothing pushed.

- Rule v3 (`feat/ml-rule-v3-defragment`, 29f1851, NOT merged): pre-registered
  `merge_short_continuations` (a sub-0.4 s cycle starting within 0.4 s of an
  accepted rep end extends that rep; no new parameter). Train diagnosis: the
  short cycles are mostly the return briefly re-crossing the top threshold
  (median 4 frames), and 1% of labelled reps are under 0.30 s, which ruled out
  smoothing. Dev, once: counts identical to v2 (27/89 exact, 44/89 within
  one, 44 under / 18 over); end F1 0.4979 to 0.5015, mixed by exercise; train
  counts identical. Merging can only move ends, not add reps, so the
  short-window signature does not explain undercounting; remaining candidates
  are low observation, small range and threshold misses. Left unmerged and
  unreviewed; v2 remains the detector.
- `2abcdd5`: every labeling control is at least 44 px at 360x740 (mark,
  undo, save, edit, details inputs, checkbox/radio rows, Remove clip);
  "Close rep labeling" no longer wraps; shared `btn-ghost` left unchanged.
- `332c44d`: the repository rollover test builds its 1 MB fixture with a
  running size total (0.4-0.7 s alone, was up to 5.2 s); the warm-up tests
  waited a fixed 20 ms for sequential saves (a test race) and now wait for
  the editor's completion message. Both pass five loaded full runs and still
  fail when the guarded behaviour is broken.
- Follow-up: under heavy CPU load other heavy tests still time out (body log,
  training detail and workout notes size caps, 100-row RoutineEditor,
  App.routines, App.training-detail, a11y "Screen 7: Analyze",
  generate-web-icons); one loaded run crashed a test file.
- Checks: npm test 2154 passed / 3 skipped; lint and build pass; browser
  suite 63/63 on the touch-target branch; ml pytest passes.

### 2026-11-21 - Android emulator developer smoke

Codex (runtime model identifier not exposed) implemented isolated branch
`test/android-emulator-smoke`, incorporating local master through 2c36f74.
`tests/android/` and separate `test:android` drive the real debug APK with
Playwright Android, filtering ADB inventory before discovery so only 5556 is
probed. The user approved downloading the pinned Android driver; no npm
dependencies were added. Native inset handling and a bundled favicon reference
fix reproduced startup console errors (`capacitor.config.ts`, `index.html`).

Final report: ignored `test-results/android-smoke/2026-11-21T06-45-20-266Z/`.
Scenarios 1/2/3/4/6 passed: Home/startup console, actual local model/WASM
initialization, native-picker SHA-checked black fixture/no-person outcome,
two UI-created sets surviving force-stop, and Dark after two seconds background
then force-stop/relaunch. Model and WASM responses were 200; zero remote/write
attempts were observed through the documented WebView instrumentation.
Scenario 5 is partial: backup (479 bytes), labels (509) and marks (261) produced
new cache files/native chooser intents, reached chooser focus and were cancelled.
Pose export was unexercised because the approved no-person fixture has no pose.
All six scenario screenshots are ignored; exit 2 reports the coverage gap.

Limits: immediate force-stop lost the newly written appearance value (`dark`
to null); ordinary reload and backgrounded restart retained it. Repeated WebGL
GL_INVALID_OPERATION messages occurred despite completed empty-fixture inference.
A software-rendered exploration exited during inference; host graphics completed.
These observations do not establish positive-pose accuracy, recipient access,
camera behavior, real phone speed/heat/battery, iOS or release readiness.
SDK/platform 36, build-tools 36.0.0, JDK 21 and Node 22.23.2 compiled the debug APK.
Checks: 2154 app tests passed/3 existing skips/143 files; six isolated helper
tests, lint, build/mobile sync (27 files/platform), and assembleDebug passed.
Fresh independent Codex review found no significant remaining findings.
The owned emulator was shut down; no operation targeted the user's emulator,
no human media or real workouts were used, and nothing was pushed or merged
into master. Next: separately authorized positive-pose export coverage and the
user-owned phone pilot; [run instructions](../tests/android/README.md).

### 2026-11-20 - Rule-v2 failure signatures before the phone pilot

Codex (exact model identifier unavailable), authorized trace-only analysis.
Unchanged `relative-state-machine-v2.json`, `body-angles-2d` v1, `exercise_eval`;
retained authors' labels, 0.5 s end tolerance, source 832eead, config SHA-256 prefix
`2650e4daf0221751`. No inference, extraction, training or parameter search.
One unlicensed dataset, not accuracy claims/gate results: recording-only splits,
uncontrolled views; converted squats are not verified weighted back squats.

**Measured dev scores:** 27/89 exact, 44/89 within one, NCE 0.371653, F1 0.497930;
62 miscounts (44 under/18 over), five unavailable clips; 942 reference/749 predicted
reps. NCE averages absolute error divided by reference count per clip. Of 421
matched events, 105 overlapped unobserved input: matching does not prove visibility.

| Exercise | Clips | Exact | Within one | NCE | End F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Back squat | 13 | 5 | 8 | 0.309323 | 0.649842 |
| Bench press | 13 | 2 | 5 | 0.419560 | 0.420601 |
| Front raise | 19 | 6 | 13 | 0.259494 | 0.357895 |
| Pull-up | 11 | 5 | 5 | 0.351640 | 0.510460 |
| Push-up | 17 | 5 | 8 | 0.345038 | 0.606218 |
| Sit-up | 16 | 4 | 5 | 0.558599 | 0.349693 |

**Failure groups are overlapping signatures, not causal shares.** Cells count
miscounted clips, against the row's failure denominator; do not add columns.
Unvalidated diagnostic cutoffs were fixed before counting:

- **O/G:** main angle observed in <80% of sampled labelled-rep frames / actual
  in-progress cycle reset by a gap inside a label.
- **R/L:** global 25-degree range gate / label range <25 degrees with >=80%
  observations. **F/T:** global eight-sample gate / adequately observed label
  missing normalized rest 0.75 or turnaround 0.30 threshold.
- **D:** machine window rejected below 0.4 s anywhere, including possible setup/
  noise. Zero dev windows rejected above 15 s.
- **S/M:** multiple predicted turnarounds in a label / multiple label ends in a
  prediction. **E:** unmatched edge label within 0.5 s of clip boundary, lacking
  rest threshold at first/last observed labelled sample. These are candidates,
  not confirmed double/merged/partial reps.

| Exercise | Failures | O/G | R/L | F/T | D | S/M | E | No flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Back squat | 8 | 2/1 | 0/1 | 1/3 | 3 | 2/0 | 2 | 1 |
| Bench press | 11 | 3/3 | 1/2 | 0/3 | 8 | 4/2 | 3 | 1 |
| Front raise | 13 | 3/3 | 0/3 | 0/7 | 6 | 2/1 | 1 | 1 |
| Pull-up | 6 | 0/2 | 0/1 | 0/3 | 4 | 5/1 | 1 | 0 |
| Push-up | 12 | 3/1 | 0/1 | 0/4 | 7 | 2/2 | 5 | 2 |
| Sit-up | 12 | 6/3 | 1/4 | 2/5 | 6 | 4/3 | 3 | 0 |

**Measured versus inferred:** estimated torso vertical/length >=0.8 in >=80% of
usable samples occurs in 3/13 bench clips (2/11 failures, one exact success).
Wrong-person tracking is a *hypothesis*, unidentifiable from single-person traces.
Of 248 short-window rejections, rejected ends match missed labels within 0.5 s
in 6/11 bench failures (17 candidates): median window 0.166667 s versus labelled
cycle 1.833333 s. Trajectory/window fragmentation is suggested, not fast lifters.
Eleven multi-label intervals in nine failed clips span no label shorter than
0.4 s; fast merging is unestablished. No turnaround labels exist to adjudicate
physical double/partial reps. Flags also occur on exact-count clips.

**Round-one implications for [PILOT_GUIDE](../ml/PILOT_GUIDE.md):**

- **Back squat:** no unique dominant cause: threshold/short flags tie at 3/8.
  Side/full-body view and pre/post recording target missing knees/edges, not
  fixed gates. Matched ends: median 0.291958 s early (103 pairs).
- **Bench:** short rejection is the most frequent flagged signature (8/11;
  compatible ends 6/11), not a confirmed physical cause. Near-side/bench-height
  filming and excluding others target obstruction/identity, not fixed gates or
  guaranteed tracking. Matched ends: median 0.200000 s early (49 pairs).
- **Biceps curl:** zero train/dev manifest records; dominant cause unknown.
  Hypothesis: alternating arms/hidden elbow. Side view, both arms together/one
  arm per video target these, not normalization/duration gates.
- **Overhead press:** zero records; dominant cause unknown. Hypotheses: hidden
  elbow at lockout, short windows/incomplete return. Side view, hands in frame
  and whole-set recording target visibility/edges, not fixed gates.
- **Deadlift:** zero records; dominant cause unknown. Hypotheses: small projected
  hip range, hidden joints/setup. Side/full-body view and floor-to-floor rubric
  target these, without guaranteeing 25-degree range or setup exclusion.
- **Lat pulldown:** zero records; dominant cause unknown. Front view/clear elbows
  target machine obstruction; no evidence here proves sufficiency or permits
  transferring pull-up failure rates.

Train corroboration, not independent validation: miscounts squat 50/95, bench
77/88, front raise 61/92, pull-up 64/89, push-up 58/82, sit-up 63/87; total 373/533
(274 under/99 over). Bench short/low-observation/gap flags: 54/77, 40/77, 36/77;
squat short/edge flags each 15/50. Phone dominant causes still require the pilot.

**Checks/limits:** Python 3.12.10; 62 focused tests passed; instrumented/plain
predictions equal on all 622 records, dev equals official scorer. Fresh independent
Codex review confirmed totals/partition isolation; auxiliary boundary count fixed/
rerun, scores unchanged. Audits: exactly 622 train/dev traces + 622 annotations;
secondary check 89 dev annotations; zero test-content opens (global reads only
assignment/path metadata). One-off scripts in ignored `ml/runs/rule-failures/`;
scripts/per-recording evidence/audits retained in private external research runs.
Only aggregate STATUS committed; no detector/config edits, master merge or push.

### 2026-11-19 - Verify interrupted backup reads and stale restore recovery

User approved investigating stale previews, cancelled/failed reads and delayed
operations, fixing supported defects and verifying/integrating the result.
Codex (exact runtime model identifier not exposed) used isolated branch
`test/restore-interruption-safety` from 2113f8c. No product defect was reproduced;
only tests and continuity documentation changed. Eight new unit/component cases
cover late read callbacks after cancellation/reload/save, timeout/error/abort
cleanup and retry, a committed restore followed by an injected acknowledgement
failure, and a competing save between restore preparation and transaction start.
Two new browser cases use actual shared IndexedDB across tabs to check stale
restore rejection/reload/retry and malformed replacement-file cancellation.

Setup: Node 22.23.2 per process, locked install (493 packages/35 s), owned checked-
free dev port 4183 returned HTTP 200 and was stopped. Baseline 33 cases/4 files;
final focused 41 cases/4 files. Temporarily removing read invalidation caused two
expected stale-preview failures; original runtime source was restored unchanged.
Fresh independent read-only Codex review found no significant issues and passed
36 cases across the three changed unit-test files. Final full suite passed
**2128/3 existing skips/142 files** (177.67 s). Lint and complete build/type checks
passed after correcting test-helper lint and event-type errors; affected 41 cases
were rerun. The first new browser case raced reload; readiness wait and Home
locator were corrected. All five backup browser cases then passed (13.9 s).

Controlled FileReader callbacks and injected acknowledgement failure establish
recovery contracts, not phone file-provider behavior or crash durability. Native
sync was not repeated: runtime/dependencies/native sources are unchanged from the
prior verified packaging run. No full browser suite, native compilation, phones,
hosted services or ML checks run. No private data/media used or uploaded; nothing
pushed. Latest master's separate ML documentation update was merged and preserved;
no app/test source changed, so its existing check evidence applies. Diff/local
documentation links checked; handoff updated. Next: supported app triage; the
phone/E1/E2 pilot still requires the user.

### 2026-11-20 - Phone labeling: step buttons, ID from the video, layout, progress

Claude Code (Opus 5.5) with Claude subagents in their own worktrees. No real
data read; test split untouched; nothing pushed.

- `a08ec1a`: on-screen -1/-0.1/+0.1/+1 s step buttons while labeling (pause
  first, clamped); phones have no arrow keys.
- `7f0a626`: `gymbro_ml pilot-progress` counts usable and independently
  double-labeled videos per exercise against the guide's round targets and
  lists left-out videos; runs no detector (tested with failing stand-ins).
- `2ec273e`, `5a75ad9`: the Recording ID is pre-filled as `vid-<12 hex>`, a
  SHA-256 of the file size and its first and last 4 MiB, from the selected
  `File` kept on the session-only clip; never overwrites typed text;
  cancelled on unmount. Fresh independent review (Claude subagent) found the
  first version read the whole video through `fetch(blob:)` (could exhaust
  iOS WebView memory and lose unsaved marks); fixed with slice-only tests.
  Unverified on devices: whether iOS re-exports Photos picks (different ID)
  and whether `crypto.subtle` exists in the iOS WebView (field stays empty).
- `7102431`: phone-width audit (360x740, 390x844); mark buttons now sit
  beside the video without scrolling; mark-list, overlay-reveal, speed and
  close controls are at least 44 px; new phone-viewport browser test.
  Backlog: 42 px ghost buttons, small details-form inputs and radios, 32 px
  "Remove clip", "Close rep labeling" wrapping at 360 px.
- Checks: npm test 2154 passed / 3 skipped; lint and build pass; labeling
  browser specs 5/5 (full suite 62/62 on the layout branch); ml pytest passes.
- Follow-up: `workoutRepository.test.ts` (revision rollover) and
  `WarmupSuggestion.test.tsx` time out at 5 s when the machine is loaded;
  both pass alone. Timing-sensitive tests, not product defects.

### 2026-11-20 - Pilot follow-ups, routines browser test and Android emulator

Claude Code (Opus 5.5) with Claude subagents in their own worktrees, at the
user's request. No real data read; test split untouched; nothing pushed.

- Rehearsal: files saved by the real labeling panel (browser developer run,
  synthetic no-person video plus an injected synthetic squat trace) were
  accepted and scored by `gymbro_ml pilot` with no mismatch. This proves the
  file path only, not accuracy, native saving or pose detection.
- `e1b7cb6`: shared goldens `ml/fixtures/app/marks-golden*.csv` pin the marks
  CSV `#` header lines; the app must write them byte for byte and the pilot
  reader must read them. The two sides already agreed.
- `faccd7b`: `exercise-library.spec.ts` failed since `eb3127a` (an unadded
  exercise name now asks "Discard unsaved changes?" on leaving, and
  Playwright dismisses dialogs). The test now accepts the prompt on purpose;
  no app change.
- `63dc80c`: `MARK_EVENTS` and the ml CSV template describe rest position and
  turnaround for every exercise instead of the bar; never shown in the UI or
  exported files.
- Android emulator (developer check, not phone validation): SDK at
  `D:\Android\Sdk` (platform/build-tools 36, google_apis x86_64 image), AVD
  `GymBro_Pixel`; WHPX acceleration needed no Windows change. The debug APK
  built from master installed and opened on it. iOS Simulator cannot run on
  Windows; the existing `mobile-builds.yml` macOS job builds and starts it
  after a push.
- Checks: browser suite 61/61; npm test 2131 passed / 3 skipped; lint and
  build pass; ml pytest passes. Codex was handed a separate Android emulator
  smoke-suite task and a rule-detector failure study.

### 2026-11-20 - Pilot kit: recording guide and one-command scoring of app files

Claude Code (Opus 5.5) on `feat/ml-pilot-eval`, own worktree, at the user's
choice of "pilot readiness". No real data read; test split untouched.

- `ml/PILOT_GUIDE.md`: recording plan (two rounds; the 95% range table shows
  381 flawless videos per exercise are needed to show 99%), privacy and
  consent steps, filming advice, labeling steps, and rep definitions (rest
  position and turnaround) for all 31 catalog exercises, checked by a test
  against each entry's view, main joint and turnaround direction.
- `gymbro_ml pilot --in --out`: finds app-saved traces, labels and marks
  CSVs by content, pairs them by recording ID, takes the exercise from the
  marks CSV header or `--exercises`, refuses and lists inconsistent videos,
  never grades with model-assisted labels, scores the rule (and an optional
  `--checkpoint` network) with `exercise_eval.score`, adds Wilson 95%
  ranges and annotator agreement. Non-synthetic files anywhere in the input
  folder, and outputs, are refused inside tracked parts of the repository.
- App: "Label reps" is offered while a clip is processing, so labeling can
  start before any model output is shown (`VideoStage.tsx`).
- Review: one fresh independent review (Claude subagent) found no blocking
  issue and four important ones (shorter-video ID collision, privacy check
  scope, two-phone pose traces always differing, guide order exposing the
  chart); all fixed with regression tests, plus the minor wording items.
  Not done: a cross-language golden for the CSV `#` header lines (Python
  tests write the header themselves); unused bench-only `MARK_EVENTS`
  descriptions in `annotationMarks.ts` remain (never shown).
- Checks: full ml pytest passes (including a trained-checkpoint case);
  npm test 2129 passed / 3 skipped, lint and build pass; browser suite 60
  passed, 1 failed: `exercise-library.spec.ts` (routines step, "New routine"
  never appears), which fails the same way on master without this change
  and is left to the session auditing the workout app.
- Limits: synthetic stand-ins and app goldens only; nothing proves accuracy
  on real footage until the user records and labels the pilot.

### 2026-11-19 - Multi-person pose extraction does not recover bench press (D-068)

Claude Code (Opus 5.5) on `feat/ml-multi-person-extract`, own worktree, by the
user's go-ahead for the experiment recommended by the 2026-11-17 diagnosis.
Train and dev only; test unread; nothing retrained. The branch is left
unmerged and is not proposed for integration.

- Added on that branch only: `extract/person_select.py` (link detections into
  tracks by torso-centre distance, keep the track whose limbs move most
  relative to its torso length; the rule was fixed before evaluation) and a
  `num_poses` option (1-3, default 1 unchanged) in `extract/video.py` and the
  batch tool, with tests.
- Dev comparison on the same 88 recordings (one validation video failed
  extraction), no retraining: main-joint observation fell from a median 0.97
  to 0.70, and both detectors got worse on every exercise (rule off-by-one
  0.50 to 0.44, network 0.52 to 0.44; bench rule 0.38 to 0.23).
- Cause, measured without labels on 12 dev videos: the pose model still found
  someone in 84-99% of frames, but the rule split people into many tracks and
  its score favoured small, jittery background people, so the chosen track
  kept 11-100% of detected frames. Changing the linking did not fix it.
- Deciding check on the 17 train and dev bench recordings whose one-person
  trace was mostly upright (a likely bystander): asked for up to three people,
  the model found a second person in under 16% of labelled frames in 13 of
  them, and a non-upright person with a visible arm in at least 80% of frames
  in only 2. The model mostly does not detect the lying lifter at all, so no
  selection rule can recover it; at most about 2 of 101 bench recordings
  could gain. Not pursued further, and train videos were not re-extracted.
- Privacy finding (from a read-only investigation by a subagent): MediaPipe
  Python 0.10.35 attempts to upload usage metadata to Google on every
  landmarker session. Every extraction run on this project, including the
  earlier single-person ones, was subject to it; a run on 2026-11-19 printed
  one refused attempt. Its schema has no image, landmark or file-content
  field; there is no supported switch to disable it (MediaPipe issue #6291).
  The app's bundled WebAssembly runtime contains none of this code. Wording
  in `ml/README.md` is corrected. Blocking the host, pinning an older
  version or building from source is the user's decision; extraction should
  wait for it.
- Checks: extraction and person-selection tests passed on the branch. The
  independent review of the branch code was stopped once the code was not
  going to be integrated, so that code is unreviewed. Documentation diff
  checked.

### 2026-11-19 - Preserve session events over stale account startup outcomes

The user finished using Fable and authorized continued hard tasks in Codex.
Codex (exact runtime model identifier not exposed) isolated
`fix/account-operation-safety` from local master ca4f925. AccountRoot already
rejected late successful lookups after newer subscription events, but its catch
unconditionally replaced a valid session with startup recovery. Capturing the
counter after subscription also let a synchronous event lose to the old snapshot.
Both startup outcomes now require no event in that effect. Subscription events,
identity-scoped stores, App remounts and live/unsubscribe cleanup remain unchanged.
Genuine startup errors retain reload and explicit guest fallback.

Setup: per-process Node 22.23.2, locked install (493 packages), checked-free owned
dev port 4183/HTTP 200, then server stopped. Four new cases first produced three
expected failures with 11 cases passing. They check account/guest library access
and screen preservation after late failure, synchronous-event precedence, and
genuine lookup-error recovery with explicit guest unsubscribe. Focused seven-file
checks passed 59 tests/1 existing skip, independently repeated by a fresh read-only
Codex reviewer, which found no significant issues. StrictMode assessed by source
review, not a new explicit StrictMode case.

Full `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000` passed
**2120/3 existing skips/142 files** (301.74 s). Lint and `npm run mobile:sync`
passed, including build/type checks and 27 assets per platform. The checked-free
4179 account browser case passed (1.4 min), verifying unconfigured guest access
at phone width; delayed authenticated lookups are covered by component tests
with a fake account service and real app/store/repository modules. No hosted
Supabase/authentication, full browser suite, native compilation or phone checks.
No schema, persistence format, dependency, network configuration or ML changes.
No private data or human media used/uploaded; other worktrees untouched; no push.
Architecture and compact handoff updated; diff/local document links checked.
Next: supported app triage; phone and E1/E2 pilot work still needs the user.

### 2026-11-18 - Restrict Android sharing to the export cache directory

User-selected option 1 implemented by Codex (exact runtime model identifier not
exposed), isolated on `fix/android-share-scope` from local master 8b2edab.
`android/app/src/main/res/xml/file_paths.xml` now permits only cache subdirectory
`gymbro-exports/`, removing the broad external-storage and whole-cache roots.
The private provider and explicit URI grants remain. The shared native export
adapter creates missing parents and uses that directory for backup JSON, workout
CSV, routine JSON and study JSON/CSV on Android/iOS. Randomized names, serialized
sharing, retained successful handoffs and per-file failed-export cleanup remain.
Old pending Android content URIs need a fresh export after upgrade; existing cache
files are neither migrated nor deleted. Android backup policy is unchanged.

Per-process Node 22.23.2, locked install and owned checked-free dev port 4183
returned HTTP 200 before code changes. Baseline 24 export cases passed; new tests
first exposed ten expected failures. Final focused checks passed 45 cases/4 files.
New tests cover the actual XML/manifest source policy, all export types' directory
and URI contract, and failed cleanup after a successful handoff. Fresh read-only
independent Codex review found no significant issues and passed 32 cases/2 files.
Full `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000` passed
**2116/3 existing skips/142 files** (183.18 s). Lint and `npm run mobile:sync`
passed, including build/type checks and 27 assets per platform. Final tests/sync
were rerun after their earlier terminal results became unavailable; no source
change prompted the repeat. Seven selected browser cases passed (1.3 min): backup,
routine, summary CSV and study-label export flows plus schema6 coverage, using
synthetic records and the approved no-person clip. The vendor source-map warning
did not fail the browser run.

Diff/local documentation links checked. No tracked generated files, dependencies,
ML, saved-data format or backup policy changed. No full browser suite, native
compilation or physical-phone sharing run: Android SDK is absent. Static XML and
bridge fakes do not prove merged-manifest permissions or recipient access. No
human media used/uploaded; other worktrees/processes untouched; nothing pushed.
Handoff and changed sharing contracts updated once. Next: user-present Android
sharing acceptance when a device is available; other native audit items remain
separate tasks.

### 2026-11-18 - Protect goals across Progress detail navigation

Under continued app-only work permission, Codex (exact model identifier not
exposed) routed Progress's internal open-detail and Back-to-Progress transitions
through `useConfirmLeave`. The App-level guard did not cover these local state
changes. Declined prompts retain new/existing goal drafts and the current screen;
accepted discard releases registrations without a write. Saved/reverted forms
navigate without a prompt; heading and return-button focus remain unchanged.

Setup used per-process Node 22.23.2, a locked install, owned dev port 4183/HTTP 200
and 25 baseline cases. Eight regressions use the real goal/store modules with
IndexedDB adapted; a fixture revision mismatch was corrected before observing
four expected missing-confirmation failures. Final focused run: 43/4 files.
Full `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000` passed
**2108/3 existing skips/141 files** (144.85 s). Lint and `npm run mobile:sync`
passed, including build/type checks and 27 assets per platform; no native or
dependency files changed. All three goal browser cases passed in 10.2 s on
checked-free 4179, with real discard dialogs and synthetic logs at phone width.

Self-reviewed ordinary UI fix; diff/local document links checked. No ML, storage
format, account/network or native lifecycle change. Full browser suite, phones,
native compilation and ML/Python checks were not run. No private data was used
or transmitted; nothing was pushed. Other agents' files/processes were untouched.
Handoff consolidated once. Next: supported
app triage; phone and E1/E2 pilot participation still belongs to the user.

### 2026-11-18 - Preserve goal drafts when Cancel is declined

Under continued app-only work permission, Codex (exact runtime model identifier
not exposed) fixed GoalForm's unconditional Cancel. The existing dirty comparison
now feeds `confirmDiscard`; no new storage operation or draft format. New/edited
and rejected drafts survive a declined prompt; accepted discard leaves saved data
unchanged. Untouched/reverted forms close directly and Add goal focus is retained.

Per-process Node 22.23.2, locked install and an owned dev server on checked-free
4183 returned HTTP 200 before feature code; that server was stopped. The interrupted
setup left partial dependencies; an ENOTEMPTY install failure resolved on clean
retry. Baseline 12 goal cases passed. Seven regressions produced three expected
confirmation failures before the two-line fix; an overly strict test expectation
for returning Edit-button focus was corrected to the existing Add-goal fallback.

Final checks: 46 focused cases/4 files;
`npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000` passed **2100/3 existing skips/141 files** in
141.03 s; lint and `npm run mobile:sync` passed, including build/type checks and
27 native assets per platform. No generated native/dependency changes tracked.
The checked-free 4179 goal browser spec passed **2/2** in 7.6 s, including real
discard dialogs at phone width and reload preservation of saved values.

Self-reviewed ordinary UI change; no persistence, network or analysis behavior
changed. Full browser suite, physical phones, native compilation and ML/Python
checks were not run. Synthetic logs only; no human media or other agents' files
or processes changed. Handoff updated once; no push. Next remains supported app
triage, with user participation required for the phone and E1/E2 pilot.

### 2026-11-17 - iOS background-only processing cancellation

Under continued independent app/native work permission, Codex (GPT-6 family;
exact runtime identifier not exposed) implemented `fix/ios-background-processing`
from local master 6a98e7a in an isolated sibling worktree. Pinned Capacitor App
8.1.2 source confirms iOS `appStateChange` false includes will-resign-active,
whereas `pause` follows did-enter-background. Android retains app-state false
(onStop); its pause event is earlier (onPause).

- `src/mobile/nativeLifecycle.ts` selects one listener by the platform supplied
  by `src/App.tsx`. iOS inactivity preserves processing, exercise and set link;
  true background pauses attached videos and cancels unfinished work through the
  existing store. Completed clips remain; no automatic resume. Late listener
  handles, disposed callbacks and player-held object URLs retain their ownership.
- Tests in `src/mobile/nativeLifecycle.test.ts` and `src/App.test.tsx` cover those
  cases plus platform selection under StrictMode. Real session modules are used
  with fake media/native bridge; App's preexisting mixed encoding was preserved.
- Setup: per-process Node 22.23.2, `npm ci --no-audit --no-fund`, own checked-free
  dev port 4183 returned HTTP 200 and was stopped. Baseline 19 cases/2 files passed;
  new tests first produced four expected failures. Final focused run: 25 passed
  across 2 files. Type check passed.
- Full `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2093 passed/3 existing skips/141 files** (215.23 s). Lint and
  `npm run mobile:sync` passed, including build/type checks and verification of
  27 native assets per platform. No tracked native/dependency changes resulted.
- `npm run test:browser -- tests/browser/no-person.spec.ts`: **3 passed**
  (3.3 min), Chromium 156.0.8078.4 with GPU. Real decoder/MediaPipe exercised
  replay/URL release, cancellation/retry and portrait decoding with synthetic
  no-person fixtures; 120 sampled positions. Checked shared port 4179 free first.
- Fresh read-only Codex review inspected code, tests, store ownership and pinned
  native event sources: no significant findings. Review ran no checks; exact
  reviewer model not exposed. Diff and local document links checked.
- Full browser suite, physical phones, native compilation and hosted execution
  not run. Native bridge tests do not establish Control Center behavior on a
  device. No ML/Python tests run; unchanged CI helper retains prior evidence.
  No human media, ML files, storage formats, sharing/backup policy or other
  agents' files/processes changed. No push performed.

Next: user-present iPhone check of Control Center versus actual background,
including completed playback and unfinished processing. Sharing/backup work
remains separate; explain-and-proceed teaching checkpoint follows D-024.

### 2026-11-17 - Native CI compiled-asset verification

User explicitly authorized the bounded native CI task previously suggested for
Opus. Codex (GPT-6 family; exact runtime identifier not exposed) implemented
`fix/native-ci-assets` in its own sibling worktree from local master 4d8cfa4.
Reproduced both original workflow Python blocks rejecting synthetic native
packages that correctly omit web-only `sw.js`. Compilation precedes these checks;
the defect blocked artifact/startup steps, not compilation itself.

- Both jobs now call `scripts/verify-native-package.py` for APK ZIP contents or
  the iOS app's public directory. It reads `NATIVE_EXCLUDED` via Node from
  `verify-mobile.mjs`, rejects packaged excluded files, and byte-compares every
  other built file. Missing/empty builds fail. No new package dependencies.
- Added `scripts/test_verify_native_package.py`, run explicitly in shared CI;
  standard-library Python plus the already-required Node runtime. Fixture cleanup
  checks its resolved owned path; generated Python bytecode is ignored.
- Setup: per-process Node 22.23.2, Python 3.12.10,
  `npm ci --no-audit --no-fund`; own checked-free dev 4183 returned HTTP 200 and
  was stopped before feature code. Existing packaging baseline: 35 passed/2 files.
- Tests first: original workflow mismatch reproduced for both formats; new
  standalone tests failed for the missing shared verifier, then passed:
  `python -m unittest discover -s scripts -p test_verify_native_package.py -v`:
  **7 tests/22 platform cases passed**. Includes root-worker omission/presence,
  missing/corrupt app/model/runtime, nested `assets/sw.js`, empty/missing index.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2087 passed/3 existing skips/141 files**, one full run (147.94 s).
  Lint, build and `npm run mobile:sync` passed (27 files each platform).
- The new CLI accepted all 27 current synced iOS assets and a synthetic APK-format
  ZIP of synced Android assets. This ZIP is not compiled or installable evidence.
  Workflow YAML parsed with local PyYAML; both verifier invocations/shared test
  step checked. Diff/local document links passed. Ordinary CI change self-reviewed;
  action pins, permissions, artifact paths/retention and native build steps retained.
- Browser suite, Gradle/Xcode, simulator, physical devices and hosted execution
  not run. No ML tools/tests, human media or other agents' processes/worktrees
  changed. Sharing, backup policy, permissions and lifecycle were not modified.

Next requires user-authorized push/hosted execution; no push performed. Native
README run evidence is unchanged because no new native build was observed.

### 2026-11-16 - Atomic completed-workout corrections

Under continued app-only work permission, Codex (GPT-6 family; exact model not
exposed) reproduced partial completed-workout saves: name/sets committed before
a separate note validation/save. The optional `CompletedWorkoutCorrection.note`
now normalizes/validates in the existing correction command; name, actual sets
and note use one repository transaction. Omission preserves a note; blank text
removes it. CompletedWorkoutEditor closes only after combined success, with the
original revision and failed drafts retained. No schema, network, media, ML,
dependency or repository-format changes.

- Own sibling `GymBro AI-task-correction-save`, `fix/atomic-workout-corrections`,
  from local master 65c413b. Node 22.23.2 per process; `npm ci --no-audit --no-fund`;
  own checked-free dev 4183 returned HTTP 200 and was stopped before feature code.
  Baseline 19 passed/3 files. New tests first reproduced 7 failures, including
  two writes for a valid edit and partial persistence before invalid-note rejection.
- `npm test -- src/store/completedWorkoutCorrection.test.ts src/store/workoutNotes.test.ts src/components/CompletedWorkoutEditor.test.tsx --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **29 passed/3 files**, covering note normalization/removal/omission, unsupported
  notes, stale tabs, pending/failed saves, whole-draft retention and existing IDs,
  units/dates, metadata and derived progress behavior.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2087 passed/3 existing skips/141 files**, one full run (135.79 s).
- Lint/type checks and `npm run mobile:sync` passed, including full build and
  27 verified files each for iOS/Android.
- `npm run test:browser -- tests/browser/workout-editing.spec.ts tests/browser/workout-finish.spec.ts`:
  **3 passed**, synthetic manual data only. Verified combined corrections advance
  one revision, survive reload/history, and feed Repeat; finish guards also pass.
  Port 4179 checked free; no overlapping suites or retained captures/uploads.
- Fresh independent read-only Codex review found no significant issues in all
  five changed paths and surrounding validation/repository/editor contracts.
  Exact reviewer model not exposed; no review fixes required. Docs diff/local
  links checked. Claude's ML entries and worktree/processes were untouched.
- Full browser suite, Python/ML tests, native compilation and physical phones
  not run. No human media, accuracy or gate claims. Existing expected diagnostics
  remain. Continued app-only fixes are authorized; device/account actions are not.

### 2026-11-16 - Exercise draft continuity

User authorized continued important app work separate from Claude's ML work.
Codex (GPT-6 family; exact model not exposed) fixed two reproduced workflow gaps:
`WorkoutEditor.tsx` now registers unadded exercise names with the existing leave/
finish guard and retains them through failed storage saves plus reload recovery.
`ExerciseNoteField.tsx` follows unrelated library revisions only while the entire
saved notes collection has equal own keys/values; key order is irrelevant. This
permits set logging during a note draft without weakening actual note conflicts
or repository stale-tab revision checks. No store, core, schema, network, media,
dependency, runtime or ML changes.

- Own sibling `GymBro AI-task-exercise-drafts`, branch
  `fix/exercise-draft-continuity`, from local master 71bc611 (including Claude's
  completed ML integration). Node 22.23.2 per process; `npm ci --no-audit --no-fund`;
  own checked-free 4183 dev returned HTTP 200 and was stopped before feature code.
  Baseline: 20 passed/3 files. New tests first reproduced four missing behaviors.
- `npm test -- src/components/ExerciseNoteField.test.tsx src/components/WorkoutEditor.drafts.test.tsx src/components/WorkoutEditor.finish.test.tsx --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **27 passed/3 files**. Covers absent/populated/reordered notes, actual notes
  changing after unrelated saves, stale-tab rejection, failed-save draft recovery
  and typed-name reversion. Only storage failure is faked at the repository boundary.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2077 passed/3 existing skips/141 files**, single full run (271.30 s).
- `npm run lint`, type checks and `npm run mobile:sync` passed, including the
  full build and 27 verified files each for iOS/Android.
- `npm run test:browser -- tests/browser/schema6.spec.ts tests/browser/workout-finish.spec.ts`:
  **4 passed**. Synthetic manual records only: draft a note, log a set, save the
  note, protect an unadded exercise on navigation, reload, routine roundtrip and
  both finish-safety cases. Port 4179 checked free; no overlapping suites.
- Fresh independent read-only Codex review found no significant issues in the
  diff and relevant picker/leave-guard, validation/store and repository contracts.
  Exact reviewer model was not exposed. No review fixes required.
- Shared docs updated after merging latest local master. Diff/local links checked;
  Claude's ML handoff/status entries preserved. Full browser suite, Python/ML
  tests, native compilation and physical phones not run. No human media or
  accuracy/gate claim. Existing expected jsdom/tooling diagnostics remain.

No push, ML edits or actions on Claude's worktree/processes. Continued app-only
fixes remain authorized; device/account/pilot actions need the user's participation.

### 2026-11-17 - Diagnosis of remaining miscounts on train and dev (D-068)

Claude Code (Fable 5.2, then Opus 5.5) on `fix/ml-miscount-diagnosis`, own
worktree, by the user's request: train and dev only, existing predictions and
checkpoints, no retraining, test partition unread. Private outputs (tables,
frames) stay under the private dataset folder. Numbers are for rule version 2
on 622 train and dev recordings unless a line says network (cycle-v2, three
seeds, 89 dev recordings). "Fail" means off by more than one repetition.

- Missed against extra: 240 of the 304 rule failures are undercounts. The rule
  undercounts in 318 recordings, overcounts in 117 and is exact in 187; it
  predicts 71% of the labelled repetitions (about 2,320 missing, 333 extra).
  The network undercounts in 40-49 dev recordings per seed and overcounts in
  19-27.
- Causes, by fixed checks applied in this order (each recording gets the first
  that applies): declared unavailable 21 recordings, all fail (7% of
  failures; 14 of them have the joint observed but moving under 25 degrees);
  main joint observed in under 80% of frames 162, 116 fail (38%); main joint
  does not follow the labelled cycles (etaMain, the share of its variation
  explained by cycle phase in 8 bins, missing or under 0.4) 102, 77 fail
  (25%; the other body side does in 27, angle jumps over 40 degrees in more
  than 2% of steps in 24, another channel does in 17, nothing does in 34);
  none of these 337, 90 fail (30%), off-by-one 0.73.
- The split between those causes depends on the order and the cut-offs.
  Checking etaMain first gives low observation 16% and "does not follow" 47%;
  83 of the 162 low-observation recordings also fail the etaMain check.
  Moving the observation cut-off from 0.7 to 0.95 moves its share from 28% to
  58%. Together, low observation or a joint that does not follow the cycles
  accounts for about 63% of failures under these cut-offs. Observation matters
  on its own: off-by-one is 0.16 when the main joint is seen in under half the
  frames and 0.66 at 95% or more, and among recordings whose joint clearly
  follows the cycles (etaMain 0.6 or more) it is 0.44 below 80% observation
  against 0.78 above.
- The last group is not explained by these checks; it is not clean detector
  error. Its off-by-one rises from 0.50 at 80-90% observation to 0.83 at 99%
  or more, and 58 of its 90 failures have observation under 95%, etaMain under
  0.6 or frequent jumps. A strict clean subset (observation 95% or more,
  etaMain 0.6 or more, jumps 2% or less) has 205 recordings and 32 failures.
  Among its undercounts, most missed repetitions do not span the rule's
  thresholds in the clip-wide percentile range, but 167 of 643 did; why was
  not tested. Viewed examples also show double detections from a jittery
  angle.
- Network on dev: under 80% of frames with any feature, 13 recordings, 7 fail;
  no channel follows the cycles, 10, 6-10 fail; the rest, 66, 23-32 fail
  (57-68% of its failures), mostly undercounts in one seed and mixed in the
  others. It scores 0.67 off-by-one on its own train recordings.
- Bench press (101): elbow observed in under 80% of frames in 56 (45 fail, 63%
  of bench failures); unavailable 3; does not follow the cycles 19 (15 fail);
  the rest 23 (8 fail, off-by-one 0.65). The elbow is seen in a median 77% of
  frames against 95-100% for the other exercises; 54% of labelled bench
  repetitions touch at least one frame without it; 3.7% of its frame steps
  jump over 40 degrees (1.3% or less elsewhere). In 34 of the 56
  low-observation bench recordings a pose is found in at least 80% of frames
  but the elbow is masked. Mid-clip frames from 30 train bench recordings
  suggest two mechanisms: plates hiding the arm or no pose found on the lying
  lifter (5 of 16 low-observation recordings viewed), and the detector
  following a standing or crouching bystander (6 of 14 viewed recordings
  whose elbow is observed but aperiodic; 3 unclear). A crude upright-skeleton
  check flags 17 of 101 bench recordings (it missed 2 and over-flagged up to 3
  of the 14 viewed); off-by-one is 0.18 among those 17 against 0.32 for the
  rest. Neither mechanism was measured across all bench recordings or checked
  for other exercises. Extraction uses one pose per frame, like the app. Bench
  clips also have 31% unlabelled lead and tail time (15-22% elsewhere) and
  13% of rule detections there (2-4% elsewhere).
- Visibility cutoff: one check at 0.2 instead of 0.5, rule only, changed
  all-exercise off-by-one from 0.51 to 0.53; on bench it rose from 0.30 to
  0.37 while count error worsened from 0.56 to 0.63. This does not settle
  whether low-visibility estimates carry usable signal.
- Labels and timestamps: in 194 well-observed recordings (observation 95% or
  more, etaMain 0.6 or more) the main joint's start-position extreme sits a
  median 0.000 s from the labelled start; 65% are within 0.15 s and the other
  35% were not examined; the search window was 0.6 s. The selection favours
  well-labelled recordings, so this shows no systematic offset, not that every
  label is aligned. Frame count over frame rate matches trace duration except
  in one recording. A time-scale search is symmetric around 1.0 (24
  recordings fit better elsewhere, mostly 2-5 repetitions, unverified). 140
  recordings have an unlabelled gap over 2 s between cycles; 303 of 4,888 rule
  detections (6%) fall in unlabelled lead, tail or gap time, and whether those
  are real unlabelled repetitions was not checked. Recordings labelled from
  the other end of the movement score worse for both methods (rule off-by-one
  0.24 against 0.58; network 0.35 against 0.58), which is confounded with
  signal quality.
- Evaluation code: the event matcher equals a brute-force maximum matching in
  3,000 random cases (the reviewer repeated this independently); count metrics
  use every prediction, and this dataset has no unknown or uncovered time. No
  defect found in event matching or count scoring. A convention effect, not a
  defect: the rule ends a repetition at its top threshold, a median 0.20 s
  before the label. Dev event F1 at 0.5 s and 1.0 s tolerance: rule 0.498 and
  0.717, network 0.68 and 0.76, so much of the earlier timing gap between the
  methods comes from that convention.
- Software changes: the converter never compared its kept cycles with the
  dataset's own count column; 3 of 622 references differ from it by one (two
  zero-length cycles dropped, one short row). The conversion report now lists
  such recordings (`countColumnMismatches`); annotations, manifests and splits
  are unchanged. Review then found that a count cell of `inf` raised an
  uncaught error and `2.5` was cut to 2; only whole, finite numbers are now
  read as counts. Both have regression tests that failed before the fix. No
  other software defect was found.
- Remaining uncertainty: causes come from fixed cut-offs and one cause per
  recording, so shares move with both. etaMain is unreliable for one or two
  labelled repetitions and is lowered by loose label boundaries or a drifting
  baseline, so some "does not follow" recordings may be label or drift
  problems. "Off by more than one" is much harsher on long sets (off-by-one
  0.75 for one or two repetitions against 0.35 for 15 or more). The bench
  mechanisms rest on 30 viewed recordings and a crude check; unlabelled-time
  detections and time-scale outliers are unverified; the network's failures on
  well-observed recordings are not explained.
- Checks: dataset tests and the full `ml` suite passed. npm checks not run (no
  app source changed). Fresh independent review (Claude general-purpose agent,
  new session, read-only, interrupted by a usage limit and resumed):
  recomputed every reproducible headline number from the private tables and
  found them correct; found the count-parsing defect above, a broken heading,
  an unclear repetition-touch definition and over-stated conclusions. All
  were fixed in this entry and the handoff.

### 2026-11-16 - Why repetitions were miscounted; version 2 of both detectors (D-068)

Claude Code (Fable 5.2) on `feat/ml-count-errors`, own worktree. Offline `ml/`
only; no app, schema, network or dependency change. Private dataset and split
as in the entry below; test partition still unread.

- Diagnosis on dev with oracle decodes: perfect network outputs reached only
  67% off-by-one accuracy under decoder version 1, because one unobserved frame
  inside a repetition discarded it; the rule had the same weakness. With short
  misses bridged the ceiling is 84%. Dev loss turns upward after about 25
  epochs (120 epochs made counts worse), so the network overfits; it is not
  under-trained as the previous entry guessed. On train, some recordings label
  cycles from the opposite end of the movement to the rest: bench press 31%,
  sit-up 32%, push-up 22%, front raise 17%, squat and pull-up 7%.
- Added: decoder version 2 settings (`max_unobserved_seconds`,
  `max_hole_seconds`, `min_phase_length`, `turn_origin`); rule version 2
  (`bridge_masked_s`, `relative-state-machine-v2.json`); feature set
  `body-pose-2d` v1; optional `rotation-invariant` phase loss;
  `configs/tcn/cycle-v2.json`; `load_items(feature_set=...)`. Version 1 paths
  are unchanged (the reviewer compared old and new on 200,000 random inputs).
- Recorded experiment (`cycle-v2.json` against rule version 2, dev, 89
  recordings, tolerance 0.5 s on repetition end). Rule: count error 0.372,
  off-by-one 0.494, event F1 0.498, 5 unavailable. TCN seeds 1-3: count error
  0.380/0.356/0.389, off-by-one 0.472/0.551/0.539, F1 0.678/0.685/0.682, 1
  unavailable. Version 1 for comparison: rule 0.416/0.483/0.443; TCN means
  0.437/0.457/0.635. Per exercise the TCN's F1 is higher for squat (about
  0.87), pull-up, push-up, bench press and front raise; sit-up stays about
  0.35 for both. Counts are tied within seed noise (off-by-one varies by about
  0.08 between seeds on 89 recordings).
- Candidate comparison behind `cycle-v2` (three seeds each, 25 epochs, dev
  means, count error/off-by-one/F1): angles + fixed-origin 0.361/0.498/0.672;
  angles + rotation-invariant 0.347/0.506/0.591; positions + fixed-origin
  0.372/0.539/0.682; positions + rotation-invariant 0.334/0.569/0.601. Train
  scores rank them the same way. Chosen: positions + fixed-origin, which keeps
  boundaries where labels put them. Tried and dropped: 120 epochs, averaging
  three networks, frame-skipping augmentation (no gain). Decoder and rule
  settings were chosen on train; candidates and the epoch count were chosen on
  dev, so dev numbers are optimistic to that extent.
- Context, not a like-for-like comparison: PoseRAC reports off-by-one 0.56 and
  count error 0.236 on this dataset's test split (arXiv 2303.08450); our dev
  subset excludes videos over 60 s.
- Camera view (analysis only, no code): each recording's view was estimated
  as median shoulder-to-shoulder distance over torso length (below 0.35
  side-on, 0.6 or more front-on). Rule version 2 on train (533): side-on
  count error 0.31, off-by-one 0.57 (145 recordings); oblique 0.37, 0.51
  (193); front-on 0.42, 0.47 (194). Side-on off-by-one by exercise: squat
  0.80, sit-up 0.68, push-up 0.58 against 0.63, 0.33 and 0.41 front-on;
  bench press is poor in every view (0.06 side-on from 16 recordings, 0.33
  otherwise) and pull-up is better oblique or front-on. Dev bins hold 25-34
  recordings and show no clear view effect for the rule or the network. So
  view explains part of the error, not most of it, and the proxy itself is
  unvalidated.
- Limits as before: one dataset, six of 31 exercises, uncontrolled views,
  recording-only split, third-party labels. Not accuracy evidence; G1-G8 stay
  NOT RUN.
- Checks: full `ml` suite passed on the final code before integration. npm
  checks not run (no app source changed).
- Fresh independent review (Claude general-purpose agent, new session): no
  Critical. Fixed: counting from angle zero broke the rotation-invariant loss
  (`turn_origin`), rule's bridged time missing from `unavailable`, version
  label not tied to bridging, decoder bridging across an over-long single step
  and unbounded undecided-phase skips, tiny torso length in `body-pose-2d`,
  lost length check, test and docstring gaps. Deferred backlog: unknown config
  keys are ignored silently; `matchedThroughUnobservedTime` uses the main angle
  only, which can over-flag the network on `body-pose-2d`.

### 2026-11-16 - Generic rep detection measured on real videos (D-068)

Claude Code (Fable 5.2) on `feat/ml-multi-exercise`, own worktree. Offline `ml/`
only; no app, schema, network or dependency change.

- Added: `public-unlicensed` provenance; `evaluation/relative.py` and
  `configs/baselines/relative-state-machine-v1.json`; `datasets/extract_batch.py`
  (one child process per video, time limit, atomic writes, resumable);
  `datasets/repcount.py`; `experiments/exercise_eval.py`; `model/cycle_decode.py`,
  `model/cycle_train.py`, `configs/tcn/cycle-v1.json`;
  `experiments/cycle_experiment.py`.
- Private data (outside every checkout): RepCount videos from the PoseRAC
  bundle. Extraction: train 725 ok/33 refused, valid 122 ok/9 refused, test 146
  ok/6 refused (over 60 s or 100 MiB). Two native failure types were seen and
  are now isolated per video: a worker crash and a hang that spun for over an
  hour. Conversion kept 725 recordings of six exercises (533 train, 89 dev, 103
  test); 12 zero-length cycle labels dropped, 1 clamped, 0 trimmed.
- Dev results, tolerance 0.5 s on repetition end, 89 recordings. Rule: event F1
  0.443, off-by-one accuracy 0.483, normalized count error 0.416, 5 recordings
  unavailable. TCN seeds 1-3: F1 0.644/0.633/0.627, off-by-one 0.472/0.438/0.461,
  count error 0.408/0.444/0.459, 1 unavailable; train loss about 1.5 to 0.89
  after 40 epochs. Per exercise the TCN's F1 is higher for squat, bench press,
  pull-up, push-up and front raise; sit-up is about 0.2-0.25 for both. The
  rule's misses are mostly undercounts. Test partition not read.
- Limits: one dataset, six of 31 exercises, uncontrolled views, unknown
  identities (split is recording-only, which can favour a learned model),
  third-party boundary labels whose convention the TCN can learn and the rule
  cannot, no turnaround labels. Not accuracy evidence; G1-G8 stay NOT RUN.
- Checks: full `ml` suite passed on the final code before integration; the
  numbers above were re-run after the review fixes and did not change. npm
  checks not run (no app source changed).
- Fresh independent review (Claude general-purpose agent, new session): no
  Critical. Fixed: overlapping cycle labels deleted and treated as negatives
  (now trimmed or unknown), `--one` mode skipping the location guard, annotation
  provenance unchecked in the experiment loader and converter, relative batch
  paths, locked partial file after a timeout. Deferred backlog: decoder
  sensitivity to one low inside-probability frame and to near-zero phase vectors
  (versioned decoder change), `run(only=...)` replacing the whole index,
  variable-frame-rate label times, deterministic-algorithms flag left set.

### 2026-11-16 - Body-log and set-type draft guards

Under the user's continued app-only work permission, Codex (GPT-6 family; exact
model not exposed) reproduced two lost-draft gaps: BodyEntryForm Cancel closed
changed entries without confirmation, and WorkoutEditor ignored type-only
Regular/Warm-up edits in its dirty flag. The form now reuses `confirmDiscard`;
the set editor includes `kind` in every load/save/discard baseline. Dismissing
keeps input; unchanged/reverted inputs stay prompt-free. No store, core algorithm,
schema, export, network, dependency, native-plugin, media or ML changes.

- Own sibling `GymBro AI-task-draft-safety`, branch `fix/manual-draft-guards`,
  from local master. Node 22.23.2 per process; `npm ci --no-audit --no-fund`;
  checked-free own dev 4183 returned HTTP 200 and was stopped before feature code.
  Baseline: 15 passed/3 files. New tests first reproduced 5 failures.
- `npm test -- src/components/BodyEntryForm.test.tsx src/components/WorkoutEditor.drafts.test.tsx src/components/WorkoutEditor.finish.test.tsx src/App.training-detail.test.tsx --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **25 passed/4 files**, including existing/new body drafts, explicit discard,
  pristine Cancel, type-only switch/cancel/navigation and clean state after save.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2070 passed/3 existing skips/141 files**, single full run (203.84 s).
- `npm run lint`, `node node_modules/typescript/bin/tsc -b`, build and
  `npm run mobile:sync` passed; 27 files verified each for iOS/Android.
- `npm run test:browser -- tests/browser/schema6.spec.ts tests/browser/workout-finish.spec.ts`:
  **4 passed**, synthetic manual records only; body Cancel, set-type navigation,
  exercise-note reload, routine roundtrip and both finish-safety scenarios.
  Port 4179 checked free; no overlapping suites or retained captures/uploads.
- Self-reviewed all baseline-setting paths and confirmation handlers. These
  ordinary UI guards change no storage behavior and needed no separate review.
  Docs diff/local links checked. Full browser suite, Python/ML tests, native
  compilation and physical phones not run. No human accuracy/gate claim.
  Existing expected jsdom/error-boundary and tooling warnings remain.

Both safety batches are locally integrated; nothing pushed. Claude's files,
branch, worktree and processes remain untouched. Continued app-only bug fixes
are authorized; human/phone/account work still needs the user's participation.

### 2026-11-16 - Atomic workout finish safety

User authorized continued important app work separate from Claude's ML branch.
Codex (GPT-6 family; exact model not exposed) reproduced stale finish-warning
cleanup deleting a newly logged set, skipped confirmation for newly typed input,
and partial deletion before failed clock validation. `WorkoutEditor.tsx` now
captures the reviewed workout/revision and reconfirms dirty input.
`useWorkoutStore.ts` adds `finishWorkoutRemovingEmptyExercises(id, revision)`:
prepare/validate cleanup and completion before one existing repository save;
preserve nonempty sets/metadata, ungroup lone survivors, reject stale tabs and
keep confirmed local data/reload after uncertain saves. Distinct note/calculator
keys remove reproduced duplicate React identities. Tests cover clock/full-history
failure, all-empty refusal, stale views/tabs, one revision/write and pending/failing
save behavior. No schema, repository format, network, dependency, media or ML change.

- Own sibling worktree `GymBro AI-task-workout-safety`, branch
  `fix/workout-finish-safety`, from local master. Node 22.23.2 per process;
  `npm ci --no-audit --no-fund`; checked-free own dev 4183 returned HTTP 200,
  then stopped before feature code. Baseline: 11 passed/2 files.
- Tests first reproduced 3 behavioral failures, missing atomic action and duplicate
  keys. Corrected one fixture assumption: canonical Regular sets omit `kind`.
  Focused command `npm test -- src/store/useWorkoutStore.test.ts src/components/WorkoutEditor.finish.test.tsx src/components/WorkoutEditor.test.tsx --pool=threads --maxWorkers=2 --testTimeout=30000`: **26 passed/3 files**.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2064 passed/3 existing skips/140 files**, single full run (202.96 s).
- `npm run lint`, `node node_modules/typescript/bin/tsc -b`, build and
  `npm run mobile:sync` passed; 27 files verified each for iOS/Android.
- `npm run test:browser -- tests/browser/workout-finish.spec.ts tests/browser/workout-flow.spec.ts`:
  normal flow/dirty-input cleanup passed; new stale-warning test initially matched
  two error banners. Scoped to the finish area; affected rerun then exposed my
  wrong Home history-button name. Corrected it to View workout history.
  Final `npm run test:browser -- tests/browser/workout-finish.spec.ts`: **2 passed**,
  covering preserved sets after finish/reload/history and explicit draft-discard
  consent at 390 px. Together 3 distinct relevant cases passed. Affected browser
  lint passed; all runs checked port 4179 free and never overlapped.
- Fresh independent read-only Codex reviewer (exact model not exposed) found no
  significant issues in changed code, repository/validation/leave-guard contracts.
  No review fix required. Final test-selector corrections were self-reviewed.
- Full browser suite, Python/ML tests, native compilation and physical phones not
  run. Synthetic manual logs only; no human media or accuracy/gate claim. Claude's
  files, branch, worktree and processes untouched. Docs diff/local links checked.

Next: investigate body-log Cancel draft loss under continued app-work permission.

### 2026-11-16 - Analysis review controls (D-067)

Codex (GPT-6 family; exact runtime identifier not exposed) implemented
`feat/analysis-review-tools` in its own sibling worktree from local master.
Three atomic feature commits change AnnotationPanel timestamp editing,
AnalysisWorkspace catalog search and JointTimeline seeking, plus component/player
and browser tests. Exact mark identity/events, chronological validation, v1
exports, model hiding, D-066 link locks and media ownership remain intact.
Changed drafts use the leave guard and unfinished edits block label export.
Search retains an explicitly selected exercise even outside results. Chart
clicks use rendered geometry, with a keyboard slider and unchanged gaps.

Verification on per-process Node 22.23.2:

- Setup: `npm ci --no-audit --no-fund`; own server on checked-free 4183 returned
  HTTP 200 and was stopped before feature code. Baseline: 45 passed/5 files.
- Added tests first; failures showed missing edit/search/seek controls. Final
  `npm test -- src/components/AnnotationPanel.test.tsx src/components/AnalysisWorkspace.test.tsx src/components/JointTimeline.test.tsx src/components/VideoStage.test.tsx src/components/VideoStage.labeling.test.tsx --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **64 passed/5 files**. Set-link regression check: 19 passed/2 files.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2051 passed/3 existing skips, 140 files passed**, one full run (280.34 s).
- `npm run lint`, type checks and `npm run mobile:sync` passed. Sync includes
  the complete build, both native copies and 27 verified files per platform.
  No tracked native/dependency/model/runtime files changed. Affected lint and
  `node node_modules/typescript/bin/tsc -b` passed after browser selector fixes.
- Initial `npm run test:browser -- tests/browser/multi-exercise.spec.ts tests/browser/rep-labeling.spec.ts tests/browser/set-analysis.spec.ts`:
  3 set-link cases passed; 2 failed on ambiguous status/playback-slider selectors.
  Scoped the status lookup and made original playback-slider names exact in the
  affected multi-exercise, labeling and no-person specs; assertions were retained.
- `npm run test:browser -- tests/browser/multi-exercise.spec.ts tests/browser/rep-labeling.spec.ts tests/browser/no-person.spec.ts`:
  **5 passed**, including narrow-layout chart/keyboard seeking, edited JSON/CSV
  times with model output hidden, no-pose replay/release, cancellation/retry and
  portrait decoding. Combined passing evidence covers 8 distinct relevant cases;
  full browser suite not rerun. Port 4179 was free before each nonoverlapping run.
  Chromium 156.0.8078.4/GPU; fixed synthetic fixtures only, no seeded detections.
- Documentation diff/local-file links checked. Existing vendor source-map,
  Browserslist/color warnings and expected jsdom/error-boundary diagnostics did
  not block the passing runs. No Python tools/tests or ML changes; Claude's
  branch/worktree/processes were untouched. No human accuracy, physical-device
  behavior, native compilation or feasibility-gate acceptance is claimed.

Fresh independent read-only Codex review, without implementer conversation,
found no significant issues in the original nine changed paths and surrounding
contracts. Exact reviewer model identifier was not exposed. Final test-only
selector corrections (including the tenth path, no-person.spec.ts) were
self-reviewed. Shared docs updated after merging latest local master; no source
change followed verification. Next remains the user-owned human/phone pilot.

### 2026-11-16 - Catalog set linking (D-066)

Codex (GPT-6 family; exact runtime identifier not exposed) implemented
`feat/multi-exercise-set-links` in its own sibling worktree from local master.
Changed set-link resolution/types, session admission/detachment, App/workspace,
set buttons/history and their focused unit/browser tests. Every actual logged
set can request analysis. Exact catalog names/ids and explicit bench aliases
preselect; custom names require an explicit matching catalog choice or unlinked
analysis. Three IDs and an exact logged-name snapshot reject stale requests and
permanently detach confirmed deletion/rename without losing media. Unavailable
data does not detach; live values and history navigation are retained. No workout
schema, account, backup/sync, dependency, model, algorithm or ML changes.

Verification on per-process Node 22.23.2:

- Reproducible setup: `npm ci --no-audit --no-fund`; own dev server on checked-free
  port 4183 returned HTTP 200 and was stopped. Baseline 63 focused cases passed.
- Tests were added first and failed for missing behavior. Final focused command:
  `npm test -- src/core/setLinks.test.ts src/App.analysis-link.test.tsx src/components/AnalysisWorkspace.test.tsx src/store/useSessionStore.test.ts --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **102 passed/4 files**. Readonly fixtures and fake-clock test placement were
  corrected during implementation; no unresolved failure remains.
- `npm test -- --pool=threads --maxWorkers=2 --testTimeout=30000`:
  **2032 passed/3 existing skips, 140 files passed**, one complete run.
- `npm run lint`, `node node_modules/typescript/bin/tsc -b`, build and
  `npm run mobile:sync` passed. Sync verified 27 files each for iOS/Android,
  including local model/runtime assets; no tracked native files changed.
- `npm run test:browser -- tests/browser/set-analysis.spec.ts`: **3 passed** on
  checked-free port 4179: active bench, saved Back squat, custom-name explicit
  choice. Real decoder rejection uses synthetic invalid bytes; no human video
  or pose inference. File-scoped navigation timeout is 120 seconds for cold
  transforms; assertion waits are unchanged. Full browser suite not rerun.
- Documentation diff/local links checked. No Python/ML tools or tests run and no
  `ml/` files or Claude processes touched. Existing mixed encoding in App.tsx
  was preserved. No native compilation, physical phones, human accuracy or
  feasibility-gate acceptance is claimed.

Fresh independent read-only review (reviewer reports Codex GPT-6.1) inspected
all changed app/test paths and surrounding contracts without the implementer's
conversation. No significant findings; no review fixes required. Shared docs
updated only after merging current local master. Next is the user-owned
human/phone pilot; this task authorizes no additional feature or ML work.

### 2026-11-16 - App multi-exercise observations (D-065)

Codex (GPT-6 family; exact runtime identifier not exposed) implemented
`feat/app-multi-exercise` from local master. Changed `analysisExercises.ts`,
`jointAngles.ts`, the analysis workspace/player and sibling `JointTimeline`,
session selection, CSV comments, onboarding/Home/Help copy and their focused
unit/component/browser tests. Updated the README and scoped guidance to match
the new contract. Added only the four allowed `ml/fixtures/app/`
and `ml/tests/` files; no existing ML file changed. No pipeline, workout schema,
account, upload, runtime asset or dependency changes. The fixed 31-exercise
catalog is all unvalidated; 2D angles depend on view and are not anatomical ROM.
Labels/media survive exercise changes, and existing D-039 links stay bench-only.

Verification used Node 22.23.2 (process-only) and Python 3.12. Final coverage:
**1993 passing cases/3 existing skips across all 140 unit-test files**, and
**all 53 browser cases passed across the full and affected/remaining runs**.
The first full commands did not pass as single runs; details follow.

- Setup: `npm ci --no-audit --no-fund`; own Vite 4183 returned HTTP 200 and was
  stopped. Baseline focused tests: 43 passed. Shared catalog/angle/legacy parity:
  66 passed; UI/session integration: 132 passed; pending-link regression: 2 passed.
- `npm test` was stopped after observed timeouts in trainingDetail, RoutineEditor,
  a11yLabels and workoutRepository. Completed `npm test -- --maxWorkers=2`:
  1865 passed/7 failed/3 skipped, 123 passing/7 failing files, plus 10 worker-start
  timeout errors (130 files executed of 140). Six failed cases timed out; the
  other failure was a labeling fixture still assuming implicit bench selection.
- Exact affected rerun: `npm test -- src/core/bodyLog.test.ts src/core/trainingDetail.test.ts src/core/workoutNotes.test.ts src/store/workoutRepository.test.ts src/App.training-detail.test.tsx --maxWorkers=1 --testTimeout=30000`: **130 passed/5 files**.
- Exact worker/build-config rerun: `npm test -- scripts/build-config.test.mjs src/core/clipPolicy.test.ts src/core/workoutSummary.test.ts src/App.workout-flow.test.tsx src/components/WeeklyConsistency.test.tsx src/App.intro.test.tsx src/components/ElbowSummaryPanel.test.tsx src/core/workoutSync.test.ts src/core/bodyweightGoals.test.ts src/components/WorkoutEditor.test.tsx src/components/WorkoutProgress.ranges.test.tsx --pool=threads --maxWorkers=1 --testTimeout=30000`: **123 passed/11 files**, no runner errors. Threads avoid the failed fork-start path; assertions are unchanged.
- `npm test -- src/components/VideoStage.labeling.test.tsx --maxWorkers=1 --testTimeout=30000`: **2 passed**, after selecting Back squat explicitly in the fixture; every overlay/chart/badge hiding assertion remains. `npm test -- src/App.intro.test.tsx --maxWorkers=1 --testTimeout=30000`: **6 passed** after the review fix.
- `npm run lint` and `npm run build` passed. Affected onboarding and labeling
  lint also passed. `npm run mobile:sync` passed again after the final production
  copy change: build, both Capacitor copies, service-worker removal and native
  verification (27 files/platform; local entrypoints, model and six runtime files).
  A final `node node_modules/typescript/bin/tsc -b` passed after the test-only
  fixture change. No native compilation or physical-device validation was performed.
- `npm run test:browser`: 30 passed/3 failed/20 unrun at the 900-second suite
  limit, with suite/teardown timeout errors. Accounts timed out on initial
  navigation; Progress missed its region during the run; onboarding had been
  collected before the heading fix and still expected the old title.
  `npm run test:browser -- tests/browser/accounts.spec.ts tests/browser/integrated-workout-tools.spec.ts tests/browser/intro.spec.ts`: Progress/intro passed; accounts again exceeded 30-second navigation.
- Final remaining browser command: `npm run test:browser -- --config=.codex-app-multi.playwright.config.ts tests/browser/accounts.spec.ts tests/browser/rep-labeling.spec.ts tests/browser/rest-adjustments.spec.ts tests/browser/routine-timer-upgrades.spec.ts tests/browser/routines.spec.ts tests/browser/schema6.spec.ts tests/browser/set-analysis.spec.ts tests/browser/summary-export.spec.ts tests/browser/training-detail.spec.ts tests/browser/workout-convenience.spec.ts tests/browser/workout-editing.spec.ts tests/browser/workout-flow.spec.ts tests/browser/workout-followups.spec.ts tests/browser/workout-import.spec.ts tests/browser/workouts.spec.ts`: **21 passed**. The temporary config inherited the committed config and changed only navigation timeout to 120000 ms; no assertion, fixture or app behavior changed. It was removed afterward. Port 4179 was checked free before each suite; no suites overlapped. Together the passing runs cover all 53 distinct cases, including keyboard picker access, exercise changes, model hiding, CSV metadata and the existing bench-set link. No-person runtime: Chromium 156.0.8078.4/GPU, synthetic patterns only.
- Python from `ml/`: `.venv/Scripts/python -m pytest tests/test_app_exercise_catalog.py tests/features/test_app_body_angles.py -ra`: **57 passed**. Full `.venv/Scripts/python -m pytest -ra`: **661 passed/11 skipped** (optional PyTorch and extraction MediaPipe absent; symlink unavailable). The full Python suite ran once.
- Documentation diff and local-link checks passed. Existing vendor source-map,
  Browserslist and color-environment warnings remain; none blocked passing runs.

Fresh independent review used a new read-only Codex session with no implementer
conversation. Implementer/reviewer used the GPT-6 family; exact runtime model
identifiers were not exposed. It inspected changed source, tests and TS/Python
references; no runtime checks were independently rerun. One supported low finding, a remaining
bench-only onboarding heading, was fixed separately with a failing-then-passing
intro assertion and affected lint. The later labeling-fixture update changed tests
only. No measurement or lifecycle code changed after review, and there were no
material measurement/lifecycle findings.

Limits: synthetic software evidence only; no human footage, phone behavior,
accuracy, anatomical ROM, performance benchmark or gate acceptance. Next:
physical-device/pilot work remains user-owned; widen D-039 set linking as a separate task. No push, signing, spending, media upload or release.

### 2026-11-16 — Offline PC video pose extraction (D-064)

Codex (GPT-6 family; exact runtime model identifier not exposed) implemented
`feat/ml-video-pose-extract`. Changed `ml/requirements-extract.txt`,
`ml/gymbro_ml/extract/`, CLI dispatch, `ml/tests/extract/`, timing documentation
in `contracts.py`/`ml/README.md` and the decision/handoff/status entries.
MediaPipe Python 0.10.35 matches the app's version and loads the existing model
on CPU; PyAV 16.1.0 provides decoded PTS. No app/runtime asset changes, media
downloads, CUDA, uploads or pushes. The command enforces file/duration/pixel
bounds, strict traces, consent/output guards and decoder/model cleanup.

Verification in the isolated worktree (Python 3.12; Node 22.23.2 selected only
for the process): `.venv/Scripts/python -m pytest` from `ml/`: 619 passed,
10 skipped (optional PyTorch not installed; one unavailable symlink case).
`pytest tests/extract`: 26 passed. Blocking MediaPipe imports in a subprocess
confirmed extraction collection skips cleanly (1 module skipped).
`python -m gymbro_ml extract-pose ../tests/fixtures/no-person.mp4 --out
runs/extract-smoke.json --recording-id syn-cli-smoke --provenance-kind synthetic
--source first-party-pattern`: wrote 120 observations; `pip check` passed.
Root `npm test`: 1923 passed/3 skipped/136 files; `npm run lint` and
`npm run build`: passed. Fresh `npm ci` and dev-server HTTP 200 verified setup;
the task's dev server was stopped. Existing install output reported 20 dependency
advisories (15 moderate/5 high); build warned about stale Browserslist data.

Fresh independent read-only Codex review (no inherited conversation; precise
reviewer model unavailable) found one Medium: `--out` could overwrite the input
MP4. Confirmed both same-path and hardlink regressions fail before the fix;
resolved/samefile guards now preserve source bytes. Fix is a separate commit;
reviewer rechecked all 26 extraction cases and found no remaining supported
issue. Seven synthetic truncation probes were rejected; no truncation defect
was established. Node evidence is reused after the Python-only fix.

Limits: real-model tests use only the checksum-verified first-party no-person
fixture and generated black clips. No human landmark accuracy, phone behavior,
native/browser suite, training or feasibility gate was tested here. Rotation
metadata, changing dimensions and unknown/nonmonotonic timing reject explicitly.
App browser-requested time and offline decoded time are distinguished; identical
model/version does not prove landmark parity across runtimes/delegates/decoders.
G1–G8 remain NOT RUN. Next: user-owned E1/E2 pilot decisions; use the documented
PC command only for authorized local recordings and private output locations.

### 2026-11-16 — In-app rep labeling and local study export (D-063)

Claude Code coordinated two Claude subagents (mark rules; pose-trace export) in
separate worktrees, built the panel and integration on `feat/in-app-annotation`,
and obtained a fresh read-only Claude review plus one verification of the
fixes. Work ran 2026-11-09 17:47-18:08 and 2026-11-16 from 01:43 after a
usage-limit pause; the coordinator model changed from Opus 5.5 to Fable 5.2 at
the resume.

Delivered: `src/core/annotationMarks.ts` (TypeScript port of the offline CSV
mark rules, plain-language issues, annotation JSON and CSV with comment lines
for annotator, rubric, blind and model-assisted); `src/core/poseTraceExport.ts`
(`PoseResult` to `gymbro.pose-trace` v1, no world landmarks, refuses anything
the Python reader rejects); `AnnotationPanel` in the video player; `saveStudyFile`
on the existing download/share path; byte-for-byte goldens in `ml/fixtures/app/`
read by both runtimes; a browser case on the real model.

Checks at 5c7deb9 under Node 22.23.2: npm test 1923 passed/3 skipped/136 files,
lint and build pass, browser labeling case passes. Full browser suite 52 passed
at c6920d7 (the later commit changed only label edge cases and was covered by
the labeling case). Python 656 passed, 1 skipped (symbolic-link test) with the
new golden tests. The browser fixture has no person, so the real-model run
covers labels and CSV but not a non-empty pose trace; that path is covered by
unit and golden tests only.

Review: three confirmed findings fixed (marks lost on leaving or removing the
clip; mark time lagging playback by up to about 0.25 s; end-of-clip rounding),
plus CSV evidence of the annotator's answers and labels using the pose
duration. Verification found three Low items, all fixed. Limits and backlog:
the app cannot verify the annotator's blind or saw-overlay answers; a native
share leaves its cache copy until the OS clears it; exports always say
`consented-private`; no phone or real-footage check. Next: user-owned E1/E2
pilot decisions (see HANDOFF).

### 2026-11-09 — Offline ML foundation tooling (D-062)

Claude Code (Opus 5.5) coordinated four Claude subagents in separate worktrees,
integrated their branches one at a time onto `feat/ml-foundation`, and obtained
a fresh read-only Claude review plus two focused re-reviews. Work ran
2026-11-08 22:09–22:56 and 2026-11-09 16:21–17:00 after a usage-limit pause (about 86 minutes of
active elapsed time; agent minutes overlapped and are not summed).

Delivered in `ml/` (standard-library Python; PyTorch 2.15.0+cpu optional):
versioned contracts; annotation/manifest/split validation with participant
separation; synthetic generator; annotator CSV import; privacy guard (file
provenance must match manifest, `consentRef` required, human data/outputs only
outside checkouts or in ignored `ml/private`/`ml/runs` of the running checkout);
features with Python/TS elbow parity golden; evaluator (exact one-to-one
matching, F1/count/timing/coverage, unobserved-input credit); peak-count v2 and
state-machine baselines; dev-only tuning; agreement reports without verdicts;
TCN scaffold with decoder v2; sampling and seeded comparison experiments; the
`python -m gymbro_ml` CLI.

Checks: 651 pytest cases pass, 1 skipped (symbolic-link test; this Windows
account cannot create links). Two synthetic pipeline runs are byte-identical,
checkpoints included. npm test 1849 passed/3 skipped/132 files, lint and build
pass under Node 22.23.2 at 1bc78b0; later commits changed only `ml/` Python. Browser suite not run: no app source
changed beyond a new Vitest file. Synthetic dev run: peak-count v2 F1 0.957 with
1 match credited through a pose gap; state machine 0.952 (abstained); TCN 0.909.
These are mechanics checks, not accuracy; G1–G8 remain NOT RUN.

Review: six findings accepted and fixed (manifest relabelling, unchecked
outputs/other checkouts, bridging rewarded in compare/tuning/phase scores, F1
empty rule, sampling scope, consent record). Re-review found that other
checkouts' `ml/private`/`ml/runs` were trusted without an ignore file; fixed
and verified by a final re-review with no significant findings remaining; its
two Low ignore-file cases (negation, leading spaces) were also fixed. Backlog: unobserved intervals include one observed boundary
frame; library-level sampling default scores all recordings; touch-and-go reps
with top pauses under 0.1 s are not decoded by TCN decoder v2; features
normalization scheme is not pinned in `parse_features`. Next: user-owned E1/E2
pilot decisions (see HANDOFF).

### 2026-11-08 — Align current guidance with feasibility findings

Codex aligned root/source/planning READMEs, architecture, workflow and instruction
links with the [feasibility safeguard](engineering/FEASIBILITY_AND_RISKS.md).
Current schema6 and structured-record sync are distinguished from historical
schema introductions. Original research/design/plan content remains historical
with explicit corrections and revision requirements; D-061 clarification does not
approve a TCN, remote inference or the old execution sequence. Handoff now points
to data/label/pose checks and early coordinated phone feasibility.

Self-review, 244 local links, 24 anchors and diff checks passed across 21 Markdown
files. Root/docs CLAUDE imports still point to shared AGENTS guidance. No source
code, dependencies, schemas or infrastructure changed; application tests, lint,
build and physical-device checks were not rerun. Existing verification remains
historical. Next: agree the bounded pilot/protocol and user-owned criteria before
implementing the proposed ML experiment. Model identifier was not exposed.

### 2026-11-08 — Engineering feasibility safeguard

Codex authored [FEASIBILITY_AND_RISKS.md](engineering/FEASIBILITY_AND_RISKS.md)
with 19 risks, eight unresolved gates, ten proposed experiments, stop conditions,
fallbacks and decision policy. Primary-source checks distinguish reachable pages
from unverified archives/rights; no data or deployment was acquired. A fresh
read-only Codex reviewer found no material issues; model identifiers were not
exposed. Review covered documentation and source, not runtime accuracy.

Validation passed 62 local links (three anchors), required sections/IDs and diff
checks. Application tests, lint, build and device checks were not rerun for this
Markdown-only change. No architecture, application, dependency, schema or
infrastructure changed. Next: agree the bounded data/label pilot and criteria,
with early coordinated phone feasibility; no ML implementation or new media flow
is approved by this documentation task.

### 2026-11-08 — Task B imports and reverted account accessibility completion

Codex (root gpt-6.1-sol) assembled original import commits f1656dc/68b34a2/
0a0fe24 as dbb0c25/667c3f2/19518e2, with normal Backup navigation and consistent
input styling. Formats and primary export-header evidence are recorded in
WORKOUT_IMPORT_FORMATS.md. No OpenGym code or Gym visual assets were accessed.
The bounded reader, original CSV tokenizer, strict schema6 validation, additive
backup merge and revision-bound preview/save reuse existing storage boundaries.
Fresh import review findings were fixed with regression tests for hidden name
controls and missing Strong duration. FitNotes evidence was corrected to actual
Android 25.1 export observation. Unsupported metric Hevy and unverified variants
are explicitly rejected. Unit/offset/date-only limits remain visible before save.

Restored the previously reverted accessibility changes and resolved AccountPanel
against Task A, then fixed unsafe conflict-key IDs and disabled-button focus.
Source commit fbcc2fd was applied as ba2a8d3. Safe IDs cover body/note conflicts,
and token-bound focus runs only after controls re-enable. 82 focused tests and
11 final guard tests passed. Fresh source review found no material regressions.
One low-priority backlog item remains account radio arrow wrapping/modifier keys.

Final combined tests pass 1842 cases with 3 existing skips/130 files in 82.35
seconds using four workers. Full lint and all build/type checks pass. Native sync
verifies 27 files/platform with service workers removed and three plugins.
Vite transforms 541 modules, entry JS 356.01 kB/107.89 kB gzip. Full Chromium
156.0.8078.4 run passed 50/51 in 4.4 minutes; the new import test used an ambiguous
root status selector. Scoping it to the importer region passed the affected rerun
(1 case/6.4 seconds), browser types and scoped lint. Thus all 51 cases have passing
evidence across the full run and affected rerun. Source was steady during each
suite, one coordinator owned4179, and GPU/120-sample no-person checks passed.

Both fresh reviews were source-only. Fixtures were synthetic, no private exports
or human media were used/uploaded. Physical native sharing, live cloud/account
sync and real-bench acceptance remain unverified. Optional Task C was deferred.
Task4 and all other worker branches/worktrees remain. Shared docs updated once
for this final integration, with local link and diff checks.

### 2026-11-08 — Task A schema6 screen integration

Codex wired BodyLog/Home navigation, ExerciseNoteField, body/note sync choosers
with hasSyncConflicts, restore counts and RoutineShare. Source commit 106e70c
includes 97 focused tests and two normal-route browser flows. Fresh sharing
review found adjacent superset loss and stale previews. V2 numeric group tokens
preserve adjacent groups while strict v1 reads remain supported. Source-identity
preview checks and native validated export locking/cleanup resolved findings.
Re-review found no significant defects. No openGym code/assets were used.

Full checks pass 1790 tests with 3 existing skips/126 files (76.45 seconds), lint,
build and native sync (26 files/platform). Vite transforms 538 modules, entry
353.91 kB/107.36 kB gzip. Chromium 156.0.8078.4 GPU/120-sample no-person suite
passes 50/50 in 3.8 minutes. Native sharing and live sync remain device prerequisites.
Task A was pushed and fast-forwarded to master at 01f8c28 before Task B wiring.

### 2026-11-07 — Q42–Q48 integration and review fixes (D-060)

Preserved all eight unfinished files in focused commits and published the branch
first. Home exposes Help and due reminders. Export requests leave reminders due;
Mark as done explicitly schedules the next week. Reminder writes retain sticky
screen-only fallback, with another-tab regression coverage. Favourites use
text-warn. Merged schema6 master df88032, preserving both batches and entries;
renumbered the utility decision to D-060 and retired colliding draft task numbers.
Utility keys remain outside workout records, backups and sync. Core schema6,
App and README changes from master were retained. Fast-forward-pushed dc63adc to
master and codex/q42-q48; other branches/worktrees and original checkout untouched.

Codex implemented these fixes. A fresh read-only Codex reviewer found no significant
utility defects (model identifier unavailable; source inspection, no device tests).
Node22.23.2 per process: locked install, 1360 tests/111 files, lint, build and native
sync pass (20 files/platform, three plugins; no native service worker). Initial
full tests had one 5-second large-library timeout; its 16-test file and a complete
1360-test rerun passed unchanged. Full Chromium156.0.8078.4 suite: 45/48 passed;
accounts hit an initial page-load timeout, reduced-motion read before React mounted,
and custom rest froze the clock before the saved workout rendered. Accounts passed
unchanged; readiness fixes passed all four affected-spec cases, scoped lint and
browser TypeScript. Every browser case has passing evidence across these runs.
Synthetic GPU inference produced 120 no-person samples. Diff and documentation
links pass. Install reports 21 existing dependency vulnerabilities (16 moderate,
5 high); package versions unchanged. Phone/native sharing, installation/offline
behavior, real sync and private-bench validation remain unverified. Next work is
schema6 UI and Q55 per HANDOFF; phone/account setup waits for the user.

Q49–Q56 phase 1 (D-059) is integrated on master: warm-up suggestions, workout time,
display settings, weekly target, schema6 storage and the installable app. Two fresh
reviews (schema6, installable app) found no Blocker/High; their Medium and Low
findings were fixed. Combined: 1314 tests/106 files, lint, native sync, database tests,
42 Chromium cases. Analysis-loading tests now use a 30 s timeout after a cold-cache
flake. Unverified: real-browser install, offline start and offline analysis, iOS
storage separation between Safari and an installed app, any phone behaviour.

Tasks46–51 (Q34–Q37, Q39, Q40; D-058) are complete. Claude Code (Opus 5.5) ran
five agent branches: schema5 storage, first-run intro, workout editor UI and
Progress/goals UI, combined on `chore/integrate-q34-q41`.

- A fresh schema5 storage review found no Blocker/High. Fixed: duplicate goals
  blocking restore/sync, goal conflicts hidden in the sync screen, bodyweight
  entries mixing in history/previous values/volume, routine edits dropping
  supersets/bodyweight, and assisted routine targets.
- Integration fixes: Progress received no store (goals read-only), the
  bodyweight checkbox reverted on click until saved, a superset label widened
  the page at 390 px, and two converted-unit styles were unified.
- Combined result under Node 22.23.2: 990 tests / 83 files with four workers;
  lint; build (518 modules); native sync (16 files per platform); database tests
  on PostgreSQL 17.11; all 40 Chromium cases (existing exact weight checks now
  match the logged value as a prefix).
- Limits: Supabase needs four migrations; live sync, iPhone behaviour and native
  compilation remain unverified.

### Historical utility-branch evidence (before master integration)

The following records the earlier schema4 branch state. Master now has schema6;
Q34–Q41 work is integrated, except the explicitly deferred phone/video items.
The earlier export-success postponement claim is superseded by explicit Mark as
done confirmation. Draft utility Tasks46–52 are retired due to D-058 collisions.

The Q42–Q48 utility batch implements D-060 in separate Codex worktrees while
Claude's Q34–Q41 branches remain pending. Three workers implemented local
profiles/reminders, rest controls and favorites/filter/help. Root integrated Home
entries. Implementation/review used Codex, with root model gpt-6-astra.

- Named equipment profiles, device-local favorites, built-in equipment filters,
  custom rest and live 15-second adjustments are available through existing UI.
  Home opens searchable Help and shows due backup reminders. Backup settings
  enable weekly reminders, snooze one day or dismiss seven days. Navigation to
  Backup leaves reminders due until an actual export request succeeds.
- A fresh source reviewer found one P2 profile recovery overwrite. Regression
  tests reproduced save/delete after failure plus another tab's save. Sticky
  screen-only fallback fixed it, and re-review confirmed resolution. Reminder
  fallback uses the same rule. No other confirmed review defects remained.
- Process-local Node22.23.2, clean installs and owned dev endpoints were verified.
  Final full tests with four workers pass 945 cases/79 files in 53.82 seconds.
  Lint/build pass. Native sync verifies 16 files/platform and three plugins.
  Vite transforms 512 modules, entry JS 334.90 kB/101.06 kB gzip.
- The full Chromium156.0.8078.4 run passed 42 of 43 cases in 4.6 minutes. Its
  remaining old test counted every labelled section, including the new profile
  section. Scoping it to the two intended exercise regions passed the affected
  rerun (1 case/9.6 seconds), browser TypeScript and scoped lint. Thus every
  browser case has passing evidence across the full run and affected rerun.
  GPU/120-sample no-person checks passed. Synthetic new cases cover favorites,
  filters, profiles, reminders, Help and rest controls at 390px. Source remained
  steady during each browser run and one coordinator owned port4179.
- Verification used the clean integration worktree. Original-checkout Claude
  edits in previousWorkout.ts, workoutCsv.ts and workoutSummary.ts were retained.
  Pending schema5/training UI/goals/onboarding branches were not integrated.
  No saved-workout schema or service settings changed. Physical-phone behavior,
  live cloud sync and real-bench validation remain open. Shared docs updated at
  final integration, with local link/diff checks.

Tasks38–45 (Q26–Q33, D-057) are complete. Claude Code (Opus 5.5) ran three
parallel agents: storage (`feat/notes-target-weight-storage`), Progress insights
(`feat/training-insights`) and editing screens (`feat/workout-editing-ui`, built
on storage), combined on `chore/integrate-q26-q33`.

- Test-first in every branch; storage RED covered schema4 fields, actions and the
  migration. A fresh storage review found no Blocker/High; two Medium (routine
  editor dropping target weights, conflict cards hiding notes) and three Low
  findings were fixed. SQL tests passed against a throwaway PostgreSQL 17.11.
- Combined result under Node 22.23.2: clean install (493 packages); 900 tests /
  74 files with `--maxWorkers=4`; lint; build (508 modules); `mobile:sync` (16
  verified files per platform); Chromium 34 of 37 passed first, the 3 failures
  were existing specs cancelling changed forms under the new discard prompt;
  after they accept it, both affected spec files pass.
- Limits: the Supabase project still needs all three migrations; live sync, iPhone
  behaviour and native compilation remain unverified; note and correction saves
  in the finished-workout view are two separate saves.

Provider handover records Q26–Q33 all A approved for Claude Code under D-057.
Implementation has not started. Handoff/product choices/decision updated, with
local link and diff checks only. Existing 824-test/36-browser baseline applies
to unchanged source. Next action is Claude's bounded shared-data plan and build.

Tasks32–37 implement accepted Q20–Q25 under D-051–D-056. Three parallel Codex
workers each owned two features in isolated worktrees. One fresh independent
Codex source reviewer inspected all three diffs and found no significant defects.
Exact runtime model identifiers were unavailable.

- Finished corrections use revision-bound drafts and atomic saves while retaining
  IDs/order/unit/dates. Optional local-day calendar selection feeds existing
  History filters. Routine search/sort is read-only. Timer alerts are session-only
  opt-ins with supported/denied handling and resource cleanup.
- Home's displayed rolling seven-day window derives actual completed counts,
  elapsed duration and separate lb/kg entered-load volume including warm-ups.
  CSV exports validated completed actual sets with precision, source identity,
  quoting/formula protection and existing browser/native resource ownership.
- Worker source commits are 6aecc3b/7063b2a/c692fed, 01751812 and
  b8037dd/86c0054. Unpublished history/summary commits were cherry-picked into
  the linear integration branch. Worker worktrees/branches remain intact.
  All workers and coordinator verified process-local Node 22.23.2, clean npm ci
  and owned loopback dev endpoints. Focused tests, source/browser types and scoped
  lint passed before integration. Global Node selection remains unchanged.
- Initial combined run passed 823 tests and failed an old test assuming Home had
  exactly two dd elements. The coordinator scoped its assertions to the intended
  Workouts saved/Sets logged labels. No product behavior was changed for that fix.
  Final npm test -- --maxWorkers=4 passes 824 tests/67 files in 37.54 seconds.
  Full lint/build pass. Vite transforms 503 modules, entry JS 299.54 kB/91.16 kB
  gzip. Guarded native sync verifies 16 files/platform and 3 plugins.
- All 36 Chromium 156.0.8078.4 browser cases pass in 3.7 minutes. New synthetic
  narrow-screen cases cover corrections Save/Cancel/reload/stale-tab recovery,
  local-day calendar filters, routine search/sort, alert opt-ins and actual CSV
  download bytes. Existing GPU/120-sample no-person checks pass. One coordinator
  owned port 4179 and source remained stable during the browser run.
- Native compilation, physical iPhone alerts/sharing, live Supabase/email/sync
  and real-bench acceptance remain unverified. No schema or server setup changed.
  Dependency installation reported existing audit findings without dependency
  upgrades. Product Q&A resumes at Q26. Shared docs update once at integration.

Tasks30–31 add independent routine duplication (D-049) and expandable exercise
history inside active workouts (D-050), selected from the handoff after the user
requested further development. Two parallel Codex workers used separate sibling
worktrees. One fresh read-only Codex reviewer inspected both implementations and
found no significant defects. Runtime model identifiers were unavailable.

- Routine source commit `ce3730b` changes WorkoutRoutines, useWorkoutStore and
  their tests. Exercise-history source commit `c865394` changes the new core and
  component/tests plus WorkoutEditor. The unpublished history commit was applied
  as `d72393c` for linear integration. Original worker branches/checkouts remain.
  Shared documents were updated after merging current origin/master.
- Duplication reuses validation and atomic saves with fresh IDs, ordered targets,
  a bounded ` (copy)` name and confirmed success. History shows five completed
  workouts per page with exact name/unit matching, both set kinds and all matching
  exercise entries. It uses the active-start cutoff and performs no writes.
  Existing calculator, previous-value actions and typed set drafts are preserved.
- Each worker verified Node 22.23.2, a clean install and an owned loopback dev
  endpoint before code. Test-first failures identified the missing actions.
  Focused checks passed 29 routine/store/App tests and 22 history/related tests.
  The final history-fixture timestamp correction passed its 12 affected tests.
- Initial default-worker full run passed 789 tests and timed out in the existing
  App loading case. Its isolated file passed 20 tests. With source and timeouts
  unchanged, `npm test -- --maxWorkers=4` passed all 790 tests/60 files in 30.81s.
  This supports runner contention as the cause. Lint and the complete build pass.
  Guarded native sync verifies 16 files/platform and 3 plugins. Vite transforms
  498 modules, with entry JS 283.94 kB/87.11 kB gzip. Global Node is unchanged.
- All 32 Chromium 156.0.8078.4 browser cases pass in 3.3 minutes, including the
  new synthetic narrow-screen routine-copy/history flow, reload persistence,
  independent source targets, zero unlogged actual sets and unchanged drafts.
  The new case first failed at missing Duplicate, then missing Exercise history,
  before passing with both features. Existing GPU/120-sample no-person checks
  pass. One coordinator owned port 4179, with source/checks steady during the run.
- This adds no schema, cloud or media-transfer change. Native compilation,
  physical-phone behavior, real bench footage and live Supabase/email/sync remain
  unverified. Completed-workout correction remains proposed. Q&A resumes at Q20.

Tasks27–29 integrate Q17–Q19 from `feat/history-filters` (3dafdab),
`feat/progress-ranges` (1d91e1e) and `feat/plate-calculator` (838581b), with
decisions D-046–D-048 assigned at integration. Code arrived from user-managed
agents whose runtime model/provider was unrecorded. Codex coordinated integration
and three parallel read-only source reviews, with runtime model ID unavailable.

- The three source reviews found no significant defects. Merge commits preserve
  published branch history. The original worker worktrees and branches remain.
  Shared docs were updated after merging current origin/master into the owned
  integration branch. No source conflicts or integration fixes were needed.
- On process-local Node 22.23.2, clean npm ci and the owned loopback dev endpoint
  succeeded. Focused filter tests pass 28 cases and calculator tests pass 25 cases.
  Combined checks pass 763 tests/57 files, lint, build and guarded native asset
  sync (16 files/platform, 3 plugins, 496 modules). Entry JS is 280.65 kB/86.33 kB gzip.
- All 31 Chromium 156.0.8078.4 cases pass in 3.5 minutes. The new synthetic narrow-
  screen case combines search/date filtering, scoped progress and calculator use
  while preserving entered workout drafts and leaving actual sets unlogged.
  Existing GPU/120-sample no-person checks pass. Files/checks stayed steady during
  the browser suite, and the coordinator owned the fixed port exclusively.
- History filters use inclusive local dates. Progress snapshots its displayed
  cutoff on entry/period changes and retains exact exercise/unit groups in empty
  periods. Calculator bounds are explicit, including three-decimal weights and
  finite inventory. These features read existing schema3 data with local UI state.
- Physical iPhone behavior, live Supabase/email/sync and real-bench validation
  remain open. The exercise-history agent can now base its work on the integrated
  master containing the calculator. Next proposed work also includes routine
  duplication and completed-workout correction, each with its own ownership.

Task26 (D-045) implements recommended Q14–Q16 after the user's explicit start.
Codex implemented the saved-workout finish/History summary, schema3 Regular/Warm-up
sets and exact-name device-local rest defaults, scoped by guest/account. Summary
volume includes all logged sets. Records use Regular sets. Rest defaults feed
manual rest and opt-in auto-rest after confirmed new-set saves.

- Test-first cases failed for schema3, labels, summary navigation and rest controls
  before their implementation. Full checks pass 707 tests / 51 files. A later
  legacy-sync regression failed before retaining normalized validation results.
  The final 42 affected cases pass, covering the current 710-test inventory. A
  resource-sensitive early App run timed out under load and passed with two
  workers. The complete default-worker suite subsequently passed.
- Full lint and affected reruns pass. Final build/type checks and guarded native
  sync pass (492 modules, 16 files/platform, 3 plugins). Entry JS is 270.13 kB
  / 83.15 kB gzip. All 30 Chromium 156.0.8078.4 cases pass in 3.6 minutes, including
  the new 390 px workflow and the existing real no-person GPU/120-sample checks.
  Files and other checks were held steady during this browser run.
- PostgreSQL 17.11 tests apply both actual migrations and pass schema2/schema3
  acceptance, Warm-up round trip, invalid/null/old-schema kind rejection plus
  the previous isolation/concurrency checks. Owned test containers were removed.
  Strict legacy reads retain their original stored size and avoid read-time writes.
- Fresh independent read-only Codex review found no significant code defects.
  It flagged the setup guide's missing second migration, now corrected. Source
  review included the legacy-sync fix. The reviewer ran only a diff check and
  inspected source/tests, with runtime model ID unavailable. No open review issue
  remains. Rest defaults are deliberately device-local and excluded from backups.
- Changes span manual contracts/validation/store, summary/editor/history/progress,
  rest preference/timer glue, sync/backup identity, additive SQL and synthetic
  tests. Cloud setup/email delivery, real cross-device sync, physical iPhone and
  bench validation retain user-owned prerequisites. Next configure both migrations
  using the setup guide, then user-present service/phone checks or Q&A from Q17.
  Task25 81b4362 hosted browser42180714200 and native42180714184 both passed.

Task25 (D-044) implements optional Supabase email-code accounts and manual
workout/routine sync, authorized by the user on 2026-11-06. Codex implemented it
(runtime model ID unavailable). Guest uses its established store/database;
each service/account has a separate local library. Explicit guest copying reuses
backup merge/revision rules. Three-way sync exposes whole-record conflicts,
propagates deletions and preserves active-workout transitions. Token-pinned SDK
requests, remote compare-and-swap and atomic local library/baseline commits handle
account changes, stale writes and uncertain retries. The backend SQL and owner
setup guide are in `supabase/`. The SDK is pinned to 2.119.0.

- Verification on process-local Node 22.23.2 passes the full 678-test/46-file
  baseline, then 46 focused cases/6 files after review/recovery/input changes.
  The current inventory is 681 tests / 47 files, verified through the full run
  plus affected reruns. Lint, all build/type checks and guarded native sync pass
  (16 files/platform, 3 plugins). Entry JS is 263.52 kB / 81.31 kB gzip. The
  optional SDK chunk is 229.87 kB and loads when configured.
- Actual PostgreSQL 17.11 tests pass RLS account isolation, anonymous/direct-write
  rejection, strict nested payload cases, stale writes, rollback and a two-process
  initial-write race. A null-unit rejection first failed and was corrected.
  Temporary labeled containers were removed, preserving existing containers.
- Chromium 156.0.8078.4 passes 28/29 in the full run. A source/cache-triggered
  reload invalidated portrait processing. After all edits/checks settled, the
  affected account and portrait cases pass 2/2, covering all 29. An earlier run
  was stopped after a review edit reloaded an active inference case. No harness
  timeout/retry was loosened. GPU no-person inference observes 120 samples.
- Fresh read-only Codex review found one medium initialization-retry defect.
  Browser module failures now offer explicit app-reload recovery; its regression
  failed before the fix. The reviewer confirmed the correction and found no
  unresolved significant issues. It inspected source and diff only. Self-review
  also corrected undefined input styling to the existing themed 16px treatment.
  A real pinned-SDK/fake-HTTP test covers OTP/read/write/stale/sign-out protocol.
- Cloud project/email configuration is pending the user's action. No live cloud
  signup, email delivery, actual cross-device sync, native compilation or physical
  iPhone test was performed in this task. Account deletion and automatic sync are
  subsequent work. Next follow `supabase/README.md`, then verify the configured
  service and user-present phone. Task24 48d3918 hosted browser 42171205737 and
  native 42171205658 both passed. Check Actions for Task25 after integration.

Task24 startup integration is complete under D-043, implemented by Codex (runtime
model ID unavailable), porting the runtime from Task20 8b336f4 onto Tasks21–23.
Four reused cases failed before the port. Two additional cases cover navigation
during a late screen import and cancellation before SDK/runtime acquisition.
The async mock needed one shared gate, and build checking caught a required
timeout field in its cancellation fixture; corrected reruns pass. Final checks
pass 635 tests / 41 files, lint, build, guarded sync (15 files/platform, 3 plugins)
and all 28 Chromium cases in 3.8 minutes. Injected module-failure cases print
expected mock diagnostics. A fresh read-only Codex review found no significant
defects; its verification was source-only. Entry JS is 245.39 kB / 75.88 kB gzip,
versus 519.13 / 162.30 before the port. Production preview confirms zero heavy
chunks on Home, the screen chunk on Analyze, the vision chunk on first processing,
restored admission after cancellation and zero off-origin requests. The check
uses the checksummed first-party no-person fixture. Phone timing and real-bench
accuracy require user-present testing. The original Task20 worktree is retained.
Task23 f90ff1a hosted browser 42168918984 and native 42168918968 both succeeded.

Task23 appearance is complete under D-042, implemented by Codex (runtime model
ID unavailable). Home offers System/Light/Dark with a device-local override,
live system following and graceful session-only storage failure. Seven new App
cases failed before implementation. Checks pass 629 tests / 39 files, lint,
build, guarded sync (13 files/platform, 3 plugins) and all 28 Chromium cases in
3.3 minutes. Shared computed-color checks cover both modes, tracking/library/
progress/validation controls and real non-human loaded analysis. Three 390 px
synthetic visual previews were inspected in ignored build/visual-review/task23.
A fresh read-only Codex review found one P2 across the loaded clip badge and
elbow headings. Its 2.22 contrast failure was reproduced before correcting the
remaining colors; final tests pass. The reviewer found no significant storage,
system-following or cleanup issue and performed source review only. Native
compilation and physical iPhone behavior were not checked locally. The entry
chunk is 519.13 kB. Next is integration of the existing Task20 startup work.
Task22 c1de9c6 hosted runs 42167023244 and 42167023234 both succeeded.

Task22 exercise library is complete under D-041, implemented and self-reviewed
by Codex (runtime model ID unavailable). `core/exerciseCatalog` supplies 57 local
entries, search and exact-name reuse from saved workout/routine records.
`ExercisePicker` integrates with both editors through their existing save paths.
Four new integration cases failed before implementation. Final checks pass 622
tests / 38 files, lint, build, guarded sync (13 files/platform, 3 plugins) and
eight affected browser cases. A new 390 px browser case exposed 80-character
custom-name overflow, corrected with a shrinkable text child. Search Enter does
not submit the parent form. The build reports a 516.41 kB entry chunk. No physical
phone test or real-video assessment was performed. Next is Q11 appearance.
Task21's 09fb1ba hosted browser 42158947908 and native 42158947509 both succeeded.

Task21 workout convenience is implemented under D-040 by Codex (runtime model
ID unavailable). It adds `core/previousWorkout`, workout-editor copy/repeat/focus
controls and an App-to-timer handle for opt-in rest after confirmed new-set saves.
Builder defaults are exact name/unit matches, latest completion before workout
start, stable ID ties and first matching logged exercise block. Auto-rest is
session-only and starts off. Q10–Q13 and the faster D-036 workflow are recorded.

- Test-first: six new App cases failed on missing previous values, repeat action
  and auto-rest option before implementation. Final checks pass 613 tests / 37
  files, lint, build (438 modules), guarded sync (13 files per platform, 3 plugins)
  and all 24 Chromium 156.0.8078.4 cases in 2.9 minutes. GPU smoke checks use 120
  synthetic samples. Keyboard admission at input-validation.spec.ts:53 passes.
- Self-review checks save confirmation, active-workout timer ownership, draft
  retention and strict historical matching. Browser coverage includes copying
  without saving, edit-vs-new-set timing, navigation, reload and 390 px layout.
  Targeted tests cover failed/deferred saves, paused restarts, opt-out, zero loads,
  unit/name separation and deterministic historical selection.
- Setup used Node 22.23.2 and locked install (485 packages). Windows sandbox
  restrictions required permitted retries for installation, test temp files and
  loopback access. The build reports a 509.52 kB main-chunk advisory. Native
  compilation, physical iPhone behavior and real-bench accuracy were not checked
  in this slice. Hosted results belong to Actions on the integrated commit.
- Next recommended feature is Q12's exercise catalog. Task20 startup loading is
  a separate existing branch. Coordinate phone testing only with the user present.
- Follow-up after inspecting Actions found master run 42153259160 repeated the
  keyboard file-picker timeout. Original test reproduced 5/25 failures. A new
  Profiler-based regression failed because a passive navigation effect took
  focus from the newly committed Choose video button. Navigation focus now runs
  before paint. This passed the regression but still left 1/25 browser failures.
  Temporary event traces showed trusted Enter, button click and input activation
  with correct focus. Pinned Playwright code enables interception asynchronously.
  Registering the chooser waiter before the focus round trip and asserting focus
  then passed 25/25 repeats. No sleeps, timeout increases or keyboard-path bypass
  were introduced. Temporary diagnostics were removed before the final checks.

Task19 set-linked bench analysis is complete under D-039, built by Claude Code
(Opus 5.5) in sibling worktree `GymBro AI-task19` from master `94068fc`.

- Baseline: locked install 485 packages; 562 tests / 34 files, lint, build (435
  modules) under Node 22.23.2. Fresh design review: ready with changes (2 Medium,
  5 Low), all adopted before code.
- Test-first: 22 link-resolution and 3 store tests failed on the missing module,
  unstored link and missing `detachLink`; nine App flow tests failed on missing row
  actions; all pass. One test first waited inside `act()`, which blocks the exit
  animation's unmount, causing intermittent full-suite failures; fixed by waiting in
  separate scopes, then by instant animations in that file.
- Fresh code review: no Blocker/High/Medium; Low fixes in `e50b144` (App selects only
  the open clip's ID and link, so progress no longer re-renders every screen; a new
  guard test fails when either availability guard is removed).
- Final source `e50b144`: 597 tests / 36 files (three consecutive runs), lint, build
  (437 modules), guarded sync (13 verified files per platform), all 23 local Chromium
  cases in 3.0 minutes. Synthetic 390/1280 views without overflow. Hosted [browser 42152162079](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42152162079)
  and [native 42152161985](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42152161985)
  (shared checks, Android APK, iOS simulator startup) pass on `e50b144`; the
  earlier `eab39bd` native run was cancelled by the newer push. No package
  download or physical-device validation.
- Limits: session-only links; no saved analysis; no physical-device evidence; the
  507 kB entry-chunk advisory remains (Task 20 candidate).

Task18 backup/restore is complete under D-038, implemented by Codex after the
user said "start with recommended". Reviewed/integrated source 070988e.

- Home exports saved workouts, routines and active state as JSON. Additive imports
  preview IDs/counts, skip identical records and reject conflicts atomically.
  Format/4 MiB/merge/cache-retention choices are recorded in the design and D-038.
- Fresh design/code reviews find no unresolved significant issues. Code review
  independently passes 75 tests in 8 files plus exact-cap/multibyte probes. Requested
  model gpt-6-astra, detailed runtime ID unavailable. RED/green evidence is in plan.
- Original checkout locked install 485 packages, process-local Node 22.23.2. Final
  sequential checks pass 562 tests in 34 files, lint and build. Guarded sync checks
  13 web files per platform with 3 plugins. All 22 local Chromium 156.0.8078.4 cases pass in 4.4 minutes,
  GPU, 120 synthetic samples. Four previews inspected at 390/1280 px without overflow.
- [Feature browser](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42134699804)
  and [native](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42134699316)
  pass. Integrated master also passes
  [browser 42136735021](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42136735021)
  and [native 42136734990](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42136734990).
  Logs confirm 562 tests, all 22 cases, Android/iOS compilation, 13 embedded web files
  and visible iPhone 17 Pro/iOS 26.4 startup. Artifacts stay in the workflows.
- An initial local video case lost its session during live edits and timed out.
  Cause is unconfirmed. Frozen-source reruns pass. Original parallel checks hit
  an ESLint/test-output cleanup race and one existing five-second fixture timeout.
  Sequential checks pass. Build has 435 modules, JS index-BcFiZ8Aj/CSS index-D3AO3QCE,
  with a 502.21 kB entry-chunk advisory. Physical picker/share/performance tests wait.
- Source `070988e` is pushed to master/Task8. Only the original worktree remains,
  all branches retained, Task4 unmerged. The owned 4183 listener was verified and
  stopped. Ignored Task18 previews/script are copied/hash-checked in the original.
  Next is the user-present phone session, Q10 or another approved bounded task.

### Previous Task17 baseline

Task17 workout Progress and personal records are complete under D-037. Codex
implemented the accepted tracking slice after the user said "ok keep building
the next things". Reviewed source is 22d694b, integrated master source 3006feb.

- Home opens exact exercise/unit groups, heaviest and most-reps sets, per-weight
  rep records, ordinal workout charts and source-history links. Actual completed
  sets supply results. Reload/deletion recomputes them. The active timer survives.
  Metric definitions, exact grouping and chart spacing are builder choices.
- Core tests observed 10 RED failures and UI tests observed 6 before implementation.
  Fresh design/code reviews found no significant issues. The code reviewer
  independently passed 86 tests in 7 files, requested gpt-6-astra, runtime ID
  unavailable. Dated design, plan and reviews contain detailed evidence.
- Process-local Node 22.23.2. Original checkout passes 511 tests in 28 files,
  lint, build, guarded mobile sync and all 19 Chromium 156.0.8078.4 cases in
  3.4 minutes. GPU, 120 synthetic no-person samples. Build has 424 modules, CSS
  index-C75j78x9, JS index-t36OqT5D and web-Da5vG2kf, 11 web files per platform.
- [Feature browser](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42125223775)
  and [feature native](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42125223989)
  pass. Integrated master also passes
  [browser 42127574129](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42127574129)
  and [native 42127573785](https://github.com/tanishhh2077/GymBro-AI/actions/runs/42127573785).
  Logs confirm 511 tests, all 19 browser cases, Android/iOS compilation and visible
  iPhone 17 Pro/iOS 26.4 Home/View progress startup. Artifacts stay in the workflows.
- The old master keyboard-chooser incident has unknown cause. Its case passes in
  both new hosted runs in 1.3 seconds. No repeat-triggered fix was made.
- Synthetic UI previews were inspected at 390/1280 px with no overflow, including
  a zero-load marker. They/script remain ignored in build/visual-review/task17.
  The owned 4183 listener was identity-checked and stopped. All branches remain,
  Task4 stays unmerged, and the clean temporary worktree was removed.
- Concurrent master docs b7e4b39 and 967b82e are preserved, including phone-speed
  expectations and D-036 lean documentation. Task17 was renumbered D-037.
  Runtime source equals reviewed 22d694b. No dependency or persisted schema change.
- Phone/human-video validation remains open. Next is the coordinated phone
  session, Q10 when requested, or another user-approved bounded feature.

### Previous integrated state

Task 16 (saved routines, D-034) is **complete and integrated**. Its reviewed
source `4c1b519` passed every local, review and hosted gate; master is
fast-forwarded to `ac5e3fe`, Task 16's final documentation commit, and pushed.
This original checkout's `feat/task8-safari-phone-test` branch merged that master
with a merge commit that keeps both histories, and the temporary
`GymBro AI-task16` worktree has been removed, so this checkout is the only
worktree. At the user's request, master was then fast-forwarded to this branch
and the old default branch to master, and the user switched GitHub's default
branch to `master`; Task 4 stays unmerged (see "Branch merges at the user's
request"). One hosted browser run on master (41985529794, identical source)
failed for a reason not yet visible, because its log needs a signed-in admin
account; the same suite passes locally and passed in hosted run 8, and the failure
stays open until the user reads the log or re-runs the job. No approved
implementation task remains; the next work needs the user (that log, the phone
session, Q10, or a newly approved feature). Task 8 and Task 4 physical phone and
bench gates remain open.

### Transfer from Claude Code to Codex

- 2026-11-05: the user asked to hand over to Codex. Claude Code (Opus 5.5)
  stops here. Its session finished Task 16's Step 3 integration, merged Task 8
  into master at the user's request, recorded the user's switch of the default
  branch to `master`, and identified the failing case of master's browser run.
  No new hosted run had been started by the user at transfer (latest run is still
  41985529794). Working tree clean; `master` equals the Task 8 branch.

### Branch merges at the user's request

- Claude Code (Opus 5.5), 2026-11-05. The user wrote "i think a lot of branches
  are waiting to be merged, merge them". After `git fetch --prune`, a comparison
  of every remote branch with `origin/master` showed that Tasks 3, 5, 6, 7 and
  9–16 have no commit missing from master. Each is ahead of the old default
  branch `feat/gymbro-video-landmarks` (`03185f5`), which itself was 52 commits
  behind master and contained in it; that is why GitHub showed them as unmerged.
- `feat/task8-safari-phone-test` was 18 commits ahead of master and 0 behind,
  differing only in Markdown. Master is fast-forwarded to this record's commit
  and pushed. Merging is not phone acceptance; the Safari cases remain open.
- `feat/gymbro-video-landmarks` is fast-forwarded to master and pushed, without
  changing the default-branch setting. Neither workflow has a schedule trigger,
  and neither lists that branch for pushes, so the move starts no run. Both
  workflows declare `workflow_dispatch`, which GitHub's Actions page offers only
  for workflows on the default branch; it should now be available (not tried).
- The user then asked the agent to switch GitHub's default branch to `master`.
  No GitHub CLI or token is available and stored Git credentials were not used,
  so the agent tried the user's signed-in browser through the Claude in Chrome
  extension. The settings page opened, but seven later extension actions failed
  with "Couldn't determine which page this action targets", so the agent
  stopped before clicking anything; GitHub's API still reported the old default.
  The user made the switch; the public API now reports `default_branch: master`,
  and `git remote set-head origin -a` moved this clone's `origin/HEAD` to
  `origin/master`. The extension could not close the tab it had opened.
- `feat/task4-browser-acceptance` (`34538e4`) is 3 commits ahead and 48 behind.
  An in-memory `git merge-tree` trial conflicts in 16 files: AGENTS, README,
  ARCHITECTURE, DECISIONS, HANDOFF, STATUS, the plans index, `eslint.config.js`,
  `package.json`, `package-lock.json`, `playwright.config.ts`, `vitest.config.ts`
  and the `tests/` and `tests/fixtures/` guides. Task 13's maintained
  `tests/browser/` suite superseded its `tests/e2e/` cases; its unique human
  bench-video gate (`benchFixture.ts`, `video-analysis.spec.ts`) waits for
  licensed footage. Following the user's earlier instruction not to merge the
  incomplete Task 4, it stays unmerged; nothing was written to that branch.
- No branch was deleted.

### Original Task8 checkout integration of Task16

- Claude Code (Opus 5.5), 2026-11-05, under process-local Node 22.23.2 (confirmed
  with `node -v`). The original checkout was clean on
  `feat/task8-safari-phone-test` at `0895f32`, which already contained master
  `7d97ac6`. Merged master `ac5e3fe` with `git merge --no-ff`: no rebase, force
  push or Task 4 merge.
- Git merged every file except `AGENTS.md` and `HANDOFF.md`. `AGENTS.md` keeps
  this branch's Task 15 test-count note in the past tense, followed by master's
  current Task 16 baseline. HANDOFF combines master's current record with this
  branch's own facts (the Q&A asking rule, the original-folder and preview notes,
  the unrelated listener and the phone limits).
- STATUS merged automatically. A line-by-line check found every non-blank line of
  both sides present except one heading: master's "Task15 final hosted acceptance
  and integration" section has a body identical to this branch's "Task15 final
  hosted run details" section, so the two merged under this branch's heading. This
  branch's "Original Task8 checkout integration of Task15" record is kept. The
  phone plan keeps this branch's amendments, and the plans index keeps its Task 8
  notes, with the stale "Task 9, 10 and 11 master merges" phrase corrected.
- Every non-Markdown file equals master (`git diff master -- . ":!*.md"` is
  empty). `npm ls --depth=0` exit 0; **494 tests / 26 files** pass; lint exit 0;
  `npm run mobile:sync` exit 0 with 421 modules, the reviewed bundle names
  `index-Ds3ylwAP.css`, `index-Bv_ujMEI.js` and `web-Bh0Ubt_t.js`, and 11 verified
  shared files per platform. After the hosted failure below, the 17-case browser
  suite was run here too: `npm run test:browser` exit 0, **17 passed (4.3 minutes)**,
  on Playwright's own loopback server at `127.0.0.1:4179`, which was free before
  and released afterwards. Its only warnings were the known missing MediaPipe
  source map and a NO_COLOR notice.
- Worktree removal: `git worktree list` named exactly the sibling folder
  `GymBro AI-task16`, next to this checkout, on `feat/task16-saved-routines`. Its `git status --porcelain` was empty, the branch
  matched `origin/feat/task16-saved-routines` at `ac5e3fe`, and no process used the
  folder. Before removal, its four previews were confirmed identical (SHA-256) to
  the copies in this checkout's ignored `build/visual-review/task16/`, and its
  `preview.mjs` and Codex progress ledger were copied to the same ignored paths
  here. `git worktree remove` (without `--force`) exit 0 and the folder is gone.
  Every local and remote branch is kept.
- Hosted runs started by the master push, on source identical to `4c1b519`:
  [native run 41985529764](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41985529764) **success** (shared checks, Android debug
  APK, iOS simulator build and startup; packages not downloaded).
  [Browser run 41985529794](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41985529794) **failure**, attempt 1: checkout,
  `npm ci`, `npm test`, lint, build and the Playwright browser install passed;
  step 9, `npm run test:browser`, failed after 352 seconds. Its only annotation is
  "Process completed with exit code 1", the check run has no output text, and
  the job-log API answers 403 "Must have admin rights to Repository". No
  credentials were added. The job page itself, opened later in the user's
  browser through the Claude in Chrome extension, shows the failing case:
  `tests/browser/input-validation.spec.ts:53`, "reports real decode failure, blocks
replacement, and restores keyboard admission". It failed with "TimeoutError: page.waitForEvent: Timeout
  10000ms exceeded while waiting for event \"filechooser\"" at line 56, after
  focusing "Choose video" and pressing Enter; 1 failed and 16 passed in 5.9
  minutes, and Playwright flagged `no-person.spec.ts` as slow (5.5 minutes).
- Code check (read-only): only two places move focus. `App.tsx` focuses `main`
  when the view changes, but React 18 runs effects from a click before the click
  finishes, so that happens before the test focuses the button; and
  `AnalysisWorkspace` focuses its heading only when a clip is removed. There is no
  lazy loading. So no race is confirmed; a slow runner missing the 10-second wait
  stays a hypothesis. If the case fails again, a separate test-first task should
  first assert that the button still has focus before Enter, to tell lost focus
  from a slow file chooser.
- Comparison: hosted browser run 8 passed the same source in 256 seconds (06:49
  UTC), Task 15's master browser run passed in 326 seconds, and this failed run
  (07:11 UTC) also took longer in `npm ci` (7 s against 5 s) and the browser
  install (48 s against 25 s). The suite uses one worker, no retries, 10-second
  action and expect timeouts and a 360-second test timeout; 352 seconds in total
  means no case reached the 360-second limit. The browser tests read only
  `tests/fixtures/*.mp4` with hashes fixed in `verify-fixtures.ts`, never the
  documents, so the local 17/17 run is a fair comparison. A slower runner
  meeting a 10-second wait is one possible cause; it is unconfirmed. Treat the
  failure as open until the user reads the log while signed in or re-runs the
  job; a real failing case gets a test-first fix.

### Task16 Step3 completion and master integration

- Claude Code (Opus 5.5), 2026-11-05, in the `GymBro AI-task16` worktree on
  `feat/task16-saved-routines` at `e996794`, Codex's Markdown-only handoff after
  the reviewed source `4c1b519`. The tree was clean. No process ran from the
  worktree, and the only listener was an unrelated project's Vite server on
  `[::1]:5173`, so there was no owned server to stop.
- `git diff --name-only 4c1b519 HEAD` lists Markdown files only, so the reviewed
  source is exactly what reaches master; `7d97ac6` is an ancestor of the branch.
- Under process-local Node 22.23.2 (confirmed with `node -v`): `npm ls --depth=0`
  exit 0; **494 tests / 26 files** pass; lint exit 0; build exit 0 with 421 modules
  and the reviewed bundle names `index-Ds3ylwAP.css`, `index-Bv_ujMEI.js` and
  `web-Bh0Ubt_t.js`.
- This commit changes documentation only: HANDOFF (rewritten in full sentences
  with every earlier fact kept), this record, the plan's Step 3 checkbox (split so
  master shows only the finished part), and the indexes. `docs/README.md` lacked
  rows for Tasks 13–16 and PRODUCT_DIRECTION, and the specs index lacked Tasks 15
  and 16; both now list them.
- The four synthetic previews already matched their copies in the original
  checkout's ignored `build/visual-review/task16/` (SHA-256 compared). The
  worktree-only `preview.mjs` script and the Codex progress ledger
  (`.superpowers/sdd/2026-11-05-saved-routines/progress.md`) were copied to the
  same ignored paths in the original checkout, hashes matching, before removal.
- Master fast-forwards to this commit and is pushed. Relative to `7d97ac6` the
  push changes `src/**`, so it starts hosted browser and native runs on source
  identical to `4c1b519`; the Task 8 branch's records note their results.

### Transfer to Claude Code after Codex limit

- User explicitly requests switching to Claude Code. Codex stops development;
  this handoff is the only remaining Codex mutation. Work in Task16 sibling,
  branch feat/task16-saved-routines, reviewed source4c1b519; original Task8 stays
  clean at0895f32 and master stays7d97ac6. Do not merge/switch the original branch
  blindly or delete the Task16 worktree before completing integration.
- All local/source checks and fresh design/code reviews have passed. [Browser8](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41983009261)
  and [native15](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41983009299)
  BOTH succeed on exact4c1b519fa648a8956fc6e1bb606cb9cdc725fe12, including simulator
  visible empty Home startup. No code fix or repeat full review is outstanding.
- Fresh final494tests/26files,lint/build pass unchanged source; guarded sync and
 17local browser cases already pass. Only Markdown follows4c1b519. Claude next
 completes Step3/master FF/push, original Task8 preserved-history merge/parity/
 checks/commit/push, final records and clean worktree cleanup. Retain all branches.
- Owned loopback4183 PID/command line was verified and only that server stopped.
  Four synthetic editor/library previews were copied to original ignored
  build/visual-review/task16; no human data uploaded. No listener/phone/media/
  settings/signing action. Keep offered video private and phone gates separate.
- Original Task8 STATUS contains an extra Task15 integration section not present
  in master7d97ac6; preserve that historical record during the later Markdown merge.
  No source conflict is expected, but verify rather than assume parity.

- Locked process-local Node22.23.2 install:482packages,458baseline tests/23files,
  lint/build and owned loopback4183 health200 pass before implementation. Fresh
  Goldfish review:ready/no findings, actual runtime model unavailable, no checks
  executed by reviewer; dated design-review record states its exact scope.
- Design/plan dated2026-11-05 specify version2 with strict no-write v1 normalization,
  optional routine key preserving legacy exact-size records, fresh empty-set
  snapshots, expected-revision editor guards and actual/target separation.
- Existing managed-worktree failure on stale liftform metadata is unchanged;
  normal Git sibling fallback is used, following prior task convention. No global
  Node/settings/user servers/private media changed.

### Task16 Step1 schema/store foundation

-16 failing cases observed for unsupported v2/migration/actions;82focused cases
  GREEN after validated contracts/store actions.30 new tests total, including
  legacy read-without-write/first explicit save/failure and exact1,000,000-char
  record preservation. Strict v1 rejects new fields; v2 separates targets/actuals.
- **488tests/25files**,lint/build pass. Initial build caught test-only Object.hasOwn
  requiring ES2022; replaced with existing ES2020-compatible prototype call,
  preserving target/runtime. No config or dependency changes.419modules.
- No writes on normalization, no added empty-routines default, atomic revision
  and final-size checks unchanged. Template actions preserve snapshots and reject
  stale editor revisions even after reload. UI/browser/mobile checks are Step2;
  no completed routine interface or physical-device claim at this step.

### Task16 Step2 interface and browser evidence

- Six React App flow tests RED (missing Routines) ->GREEN after implementation;
 13focused App cases including prior7 workout cases pass. Create/edit/reorder,
 independent optional targets, fresh empty actual sets/counts, failed inputs,
 stale reload/reopen, confirmed delete and active timer/snapshot retention covered.
- **494tests/26files**,lint/build/guarded sync pass;421modules,11 shared files per
 platform. CSS index-Ds3ylwAP.css, JS index-Bv_ujMEI.js, web-Bh0Ubt_t.js.
- Three actual Chromium routine cases pass (6.6seconds): CRUD/order/targets/fresh
 starts/history, native IndexedDB v1 read-without-write then first v2 save, two
 tabs/stale editor after reload. First CRUD test reloaded before async save
 completion; explicit saved-heading waits fix the test race, no production change.
- Synthetic editor/library UI inspected at390/1280 with no overflow; previews in
 ignored build/visual-review/task16. Chromium156.0.8078.4. Separate visual script,
 not harness captures. No human media/logs/frames/pose or uploads.
- Full17-case suite passes in3.5minutes:Chromium156.0.8078.4/GPU delegate label/
 120no-person samples, not a hardware benchmark or human-bench validation.
- Fresh read-only Codex reviewer (requested gpt-6-astra, runtimeID unavailable)
 independently passed77tests/8files and diff check with **no significant findings**.
 Production unchanged after review. Dated review includes limits/dispositions.
 Hosted/native and physical-device behavior remain separate pending checks.

### Previous Task15 evidence

Task15 is complete: reviewed source `9eef2fb` has been fast-forwarded/pushed to
master after all local/hosted gates passed. It started from reviewed `b09f79a` in
isolated `GymBro AI-task15`, branch `feat/task15-rest-timer`.
User answered Q9 A (workout-record sync only, no videos),
then said "Clear bro now work"; D-032/D-033 and PRODUCT_DIRECTION preserve this.
Builder selects the already requested manual rest timer as the next bounded
tracking task. Q&A resumes at Q10 later; no routine confirmation stop.

- Original Task8 checkout is clean at `52789b0`; no phone code was brought across.
  Cherry-picking Q8 notes encountered only documentation conflicts; it was aborted
  without keeping partial changes. The four current documentation files were
  copied instead, preserving decisions/history and updating this branch's handoff.
- Managed worktree creation already failed repeatedly in this session because
  chat metadata points to the old `liftform` path. Normal Git sibling fallback
  follows the existing worktree convention; no unrelated checkout/server changed.
- Clean process-local Node22.23.2 install:482 packages,448 tests/22files, lint/build
  pass. Vite4183 binds loopback only and responds200. No feature code written
  before that baseline. Plan self-review maps all review-focus cases to tests.

### Task15 implementation and fresh review

- Eight component and two App integration cases RED against no-op/missing timer;
  GREEN after the focused component/root placement,15/15 focused cases including
  the five prior App cases. Deadline rather than callback counts, fresh
  millisecond pause/resume, delayed visibility catch-up, expiry, reset, clock
  display cap, StrictMode cleanup, navigation and failed/successful saves covered.
- **458 tests / 23 files**, lint/build and guarded mobile sync/verify pass.
 419modules; CSS `index-BO4hmBeR.css`, JS `index-CGvMbNrr.js`,11 verified shared
 files per platform. No dependency/storage-schema/native plugin changes.
- New real Chromium timer case passes (1.1seconds): synthetic workout only,
 controlled clock, navigation, pause/resume/deadline, completion/reload and390px.
 The full14-case regression run also passes (2.8minutes); existing13 cases retained.
 No-person runtime:Chromium156.0.8078.4/GPU delegate label/120samples. Harness
 captures/uploads remain off. No physical GPU benchmark or positive-bench claim.
- Separate local visual check uses synthetic UI only, not the acceptance harness:
 screenshots at390/1280 inspected, no overflow; ignored build/visual-review/task15.
 Chromium156.0.8078.4. No person/media/pose data or upload. Preview contexts closed;
 owned loopback dev4183 remains for this work chunk (PID32624 at health check).
- Fresh read-only Codex reviewer requested on gpt-6-astra, no inherited conversation;
 actual runtime model ID not exposed. **No significant findings**; independently
 15focused tests/2files and diff check pass. Production unchanged after review.
 See `2026-11-05-rest-timer-code-review.md` for limits/dispositions. No physical-
 iPhone, background-alert or real-bench acceptance claim.

### Original Task8 checkout integration of Task15

- Original checkout clean at `52789b0`; merge master `7d97ac6` preserving both
  histories, without merging Task4. Four conflicts are documentation only
  (DECISIONS/HANDOFF/PRODUCT_DIRECTION/STATUS). Final feature records include the
  original Task8/Q8 history, so explicit copies resolve them without source edits.
- Non-Markdown files equal reviewed master exactly. Merged **458tests/23files**,
  lint/build and guarded mobile sync/verify pass;419modules,11files per platform
  with the exact reviewed bundle hashes. No production edits during resolution.
- Temporary Task15 worktree's exact resolved sibling path and clean state were
  verified before normal Git removal; all branches retained. Original checkout
  is the only worktree. Both synthetic timer previews are retained in its ignored
  build/visual-review/task15, with no private media/logs transferred or uploaded.
- Task15 source9eef2fb/master final record7d97ac6 are complete. This preserved-
  history Task8 merge carries Q8/Q9 and the timer into the user's usual checkout;
  Task8/Task4 and physical-phone/bench acceptance remain open.

### Task15 final hosted run details

- Source `9eef2fbfd9aedada0478fbcc07d44c5609dfcc8d`, [browser run6](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41977815775):
  success,458 tests/23files,lint/build,14 browser cases in3.4minutes.
  Chromium156.0.8078.4/GPU delegate label/120no-person samples, not a benchmark.
- [Native run13](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41977815811), same source:
  success for shared/Android/iOS compile and visible simulator Home startup;
  iPhone17Pro/iOS26.4,11 bundled shared files byte-identical. Startup took longer
  than the other gates but passed without source/workflow changes. No live logs
  were available before completion (404); that was not a failed build. Packages
  were not downloaded; empty-shell startup is not native timer/video acceptance.
- Fresh final local458tests/23files,lint/build pass, same419modules/bundle hashes.
  No production edits after review. Master fast-forwarded/pushed to `9eef2fb`;
  this completion record is documentation-only and follows onto master.
- Owned Vite4183 listener PID/command line was verified before stopping only that
  helper. Synthetic timer previews copied to original ignored build/visual-review/
  task15. Next bring final master into original Task8 checkout, verify source
  parity and merged checks, retain branches and remove the clean temporary tree.
- Accounts/sync are planned, not implemented. Q10 waits until Q&A resumes; user
  hotspot/video/device gates stay pending without another availability request.

### Previous accepted state (Task14/Q8)

Task 14 is complete and pushed to master `b09f79a`: manual local workout logging,
Home and history alongside existing bench analysis. Task 8 is incorporating it
in the original checkout with a sixth preserved-history merge (Tasks9-14).
Only HANDOFF/STATUS conflict; this record retains both branches' evidence and
HANDOFF identifies current Q&A/phone prerequisites. Local merge checks follow.

The temporary Claude transfer was cancelled; Codex resumed the unchanged task.
Q8 is now accepted: user answered "A", then "Clear", selecting guest logging
with optional accounts for backup and syncing (D-031). This is a future product
requirement; accounts/sync are not implemented and sync/media scope is undecided.
Accepted decisions, PRODUCT_DIRECTION and HANDOFF now preserve the answer for
both providers. No application or service changes. Continue Q9 one MCQ at a time.
The one-time Codex automation remains paused after fulfilling its purpose.

### Task 8 merge of reviewed master (Task 14)

- Original checkout was clean at `8151248`; `git merge --no-commit master` keeps
  histories. No Task4 merge. Final code `efa0c04` has fresh reviews, the single
  Medium/P2 fix verified RED/GREEN, 448 local tests/lint/guarded sync, final hosted
  browser4 (448 shared checks/13cases) and native11 success. Master `b09f79a`
  adds only final documentation after that code. Non-Markdown parity must hold.
- Q1-Q7, roadmap and provisional defaults are in PRODUCT_DIRECTION. First slice
  is manual logging and standalone bench analysis, not routines/timers/charts/PRs,
  set-linked persistence or live feedback. Phone/real-bench acceptance stay open.
- Original checkout installed exactly1 new dev package; process-local Node22.23.2:
  **448 tests / 22 files**, lint and guarded mobile sync/build pass, 418modules,
  11 verified files/platform. Non-Markdown diff against master `b09f79a` is empty;
  the reviewed/hosted source therefore covers this merge. Only HANDOFF/STATUS
  conflicts were resolved, with both task histories preserved.
- Preserved empty Home previews in ignored `build/visual-review/task14/`; verified
  the temporary worktree's exact resolved path/clean state and removed it with
  normal Git worktree removal. All task branches remain. No private media or
  user workout logs moved, staged or uploaded.

### Task 14 recorded implementation and acceptance

Task 14 passes acceptance and review: local manual workout logging/Home under D-030, from
reviewed master `a524387`, with user authorization after Q1-Q7. Q&A resumes at
Q8 in about an hour via a one-time scheduled thread follow-up. No live analysis,
cloud/account or media persistence. Read PRODUCT_DIRECTION and the separate plan.

### Codex resumption after cancelled provider transfer

- User cancelled the Claude handoff and requested continued Codex work. Checkout
  was clean at `6fbd348` on `feat/task14-workout-logging`; no intervening source
  changes. Codex Q&A automation restored for the original23:28 Chicago time.
- Final-source browser run4 (`41972437861`, `efa0c04`) passed. Native run11
  (`41972437881`) has shared/Android checks passed and iOS compile passed, with
  simulator startup still running. Do not mark Task14 complete or advance master
  before that final native gate resolves.

### Task 14 final-source acceptance

- [Browser run4](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41972437861)
  on `efa0c04` passed 448 tests/lint/build and all13 browser cases in3.3minutes.
  Chromium156.0.8078.4, GPU delegate label,120 no-person samples; no hardware or
  physical-phone performance claim.
- [Native run11](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41972437881)
  passed shared checks, Android debug compile and iOS compile/visible simulator
  startup. This validates the new empty Home shell, not native workout/video
  behavior on physical devices. Packages not downloaded.
- Additional actual production-bundle check: own loopback preview4182, Chromium
  156.0.8078.4, fresh context with synthetic log only. After initial load, disable
  networking, start/log a workout, reconnect/reload/resume/finish; stored values
  and kg remain. No external/mutation requests or uncaught page errors. No offline
  cold-start or video-inference claim. Owned preview/browser closed afterward.
- All review findings resolved; final record/master integration follow D-018.
  At the latest listener check only unrelated5173 remained; the previously observed
  original5193 listener was absent. No action targeted that original process.

### Cancelled handoff record (historical)

- User explicitly requested handoff after hitting the Codex subscription limit.
  Codex stops feature work; continue the clean `GymBro AI-task14` worktree on
  `feat/task14-workout-logging`, source HEAD `efa0c04` plus this handoff record.
  Original Task8 checkout remains `8151248`; master stays `a524387` until final
  hosted verification resolves. No source changes or merges during transfer.
- Final-source browser run4 `41972437861` and native run11 `41972437881` were
  in progress on `efa0c04`. Run3/native10 were cancelled by superseding concurrency.
  Check actual results before declaring Task14 complete or advancing master.
- Local448 tests/lint/guarded sync pass; local13-case browser run passed before
  the one-line final size-boundary fix. Fresh reviews complete, single Medium/P2
  fixed with RED/GREEN regression. Do not repeat completed implementation/review
  without new evidence. Last local empty Home visual checks at390/1280px show no
  horizontal overflow; generated previews are ignored in `build/visual-review/`.
- Q1-Q7 saved in PRODUCT_DIRECTION. MCQs with recommendations resume atQ8 when
  user returns; post-video bench-only AI now, live+post-video future. Codex
  automation `resume-gymbro-ai-design-q-a` is PAUSED; no Claude reminder is scheduled.

### Task 14 setup and state foundation

- Normal Git worktree used because native tool still references old `liftform`.
  Clean Node22.23.2 install:481 packages; 391 tests/18files, lint/build pass.
- Fresh read-only design review ready, no blockers. Current visual tokens,
  per-workout unit selection, IndexedDB and provisional navigation are builder
  choices; no more user questions needed for the bounded first slice.
- Test-first data/repository/store behavior: reject malformed/future/media-bearing
  records; atomic revision-checked writes, blocked/timeout failures and explicit
  recovery; draft/log/edit/remove/finish/history. Test results will follow below.
- State foundation is green: **46 focused tests**, **437 total / 21 files**, lint
  and build pass (411 modules, unchanged app bundles because UI is not wired yet).
  Includes real repository transactions against dev-only fake-indexeddb6.2.7,
  stale-writer rejection, failed writes/unknown data preservation, late-open cleanup,
  draft history lifecycle and load/save serialization. The simulator/browser
  environment adapter is faked; actual browser/native persistence still awaits tests.

### Previous completed work

### Task 14 Home/log/history implementation (verification in progress)

- Home has equal workout/video actions, real local workout/set counts and recent
  history. Manual rep/weight logging supports fixed per-workout lb/kg, custom
  entry names, edit/remove sets, resume after reload, finish and history deletion.
  Destructive workout/exercise actions confirm. AI remains standalone bench only;
  linked analysis, routines/timers/charts/PRs and final styling remain future work.
- Existing video UI extracted to AnalysisWorkspace. Root retains native lifecycle;
  browser checks enter analysis from Home and exercise navigation away/back.
  Header/default empty Home still includes the native visual guard's independent
  GymBro and Bench Press labels; actual native startup remains to be run.
- UI RED: 5 tests failed on the original video-only App. New workflow/error/input
  preservation/confirmation tests pass. Browser logging/resume/history and two-tab
  conflict cases pass. A 390px/80-character-name case exposed fieldset/flex and
  Home text overflow; reproduced and fixed with bounded/wrapping layout.
- Stored-schema errors occurring after a prior load now require reload, distinct
  from correctable input validation. A malformed undefined expected revision
  cannot masquerade as a read. Two strengthened tests failed first, then passed.
  Extra schema-creation failure characterization passes without a code change.
- Full local browser rerun and shared/mobile checks are in progress. Initial run
  passed all ten video cases plus two logging cases; the long-name case is fixed
  and all three logging cases pass separately. No completion claim yet.
- Shared verification now passes **447 tests / 22 files**, lint, build and
  `mobile:sync`/`mobile:verify` (418 modules, 11 files per platform). Both workflows
  pass local actionlint1.7.12 and now include this feature branch so native and
  browser behavior can be verified before master integration. Full local browser
  rerun, hosted execution and fresh code review remain pending.

### Previous completed work (historical)

### Task 14 fresh review and boundary fix

- Final local browser rerun passes **13/13 in 3.5 minutes**, Chromium156.0.8078.4,
  GPU delegate label/120 no-person samples. It includes navigation away/back both
  during processing and after completion, all ten prior video cases, actual
  logging/reload/history, two-tab conflicts and 390px long-name layout. No human data.
- Fresh read-only critical review (`gpt-6-astra` requested, exact served identifier
  unavailable) independently passed **58 focused tests** and found one supported
  Medium/P2: revision increment could cross the JSON size cap after validation,
  save an oversized record and prevent later reads. Reproduced with a valid
  exactly1,000,000-character fixture; RED save incorrectly succeeded. Validate
  the final incremented snapshot; GREEN preserves the prior readable revision.
- Full **448 tests / 22 files**, lint and guarded mobile sync/build pass after the
  fix. No unresolved code finding; [review record](superpowers/specs/2026-11-04-workout-logging-code-review.md).
  Hosted jobs for pre-fix `5949c24` were browser run3 (`41971857025`) and native
  run10 (`41971857066`); final source must be verified before master integration.

### Earlier task evidence

### Prior Task 8 state before the Task 14 merge

Task 8 is ready for the coordinated phone session, with reviewed Task 13 merged
from master `a524387` (fifth preserved-history merge, after Tasks 9-12). No
runtime app behavior changes in Task 13; the maintained browser suite and
first-party fixtures are now available in this checkout. The merge resolves
README/HANDOFF/STATUS wording while retaining all phone evidence below. The
user will bring a trusted hotspot connection and video later; neither is ready
for acceptance now. No LAN listener, phone transfer, Safari case or human-video
processing has run. Local merge verification passes as recorded below.

The user has deferred a detailed future Q&A about Hevy, features and app
appearance (15-30 questions if useful) until after the current task. Recorded in
HANDOFF for provider continuity; no new feature/integration/design is specified.

### Post-merge automated checks

- [Master browser run 2](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41948751190),
  source `a524387`, completed successfully: 391 tests, lint/build and all 10
  real-browser cases in 5.6 minutes. Logs record browser 156.0.8078.4/GPU delegate
  label/120 no-person samples. Timing varies across hosts/runs; no phone or
  physical-GPU performance claim.
- [Native run 9](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41948751280)
  for `a524387` completed successfully: shared checks, Android debug APK, and
  iOS simulator build/visible startup all passed. This is automated prototype
  evidence, not physical-phone or native-video acceptance. Packages not downloaded.
- Documentation-only follow-up: recorded the user's deferred Hevy/design Q&A.
  Fresh process-local Node 22.23.2 checks: 391 tests / 18 files, lint/build pass,
  411 modules and unchanged app bundles. No phone, network/settings or human-media
  action. Keep the current validation gates open until actual evidence arrives.

### Task 8 merge of reviewed master (Task 13)

- Codex, 2026-11-04. Master `a524387` includes fresh design/code review and
  hosted Ubuntu browser run 41947939605: 391 tests, lint/build and 10 real-browser
  cases passed. The one Low documentation finding is resolved. Task 4 remains
  incomplete and unmerged; selected fixed non-human sources were ported only.
- Original checkout was clean before `git merge --no-commit master`.
  README, HANDOFF and STATUS conflicted. README keeps the current coordination
  wording, HANDOFF keeps phone testing next, and STATUS preserves both histories.
- Existing Vite listeners 5173/5193 are untouched. Install only the three missing
  pinned development packages with `npm install --ignore-scripts --no-audit
  --no-fund`; do not run destructive clean install against the locked checkout.
  A clean locked install is independently proven by the isolated setup/hosted CI.
- Installation added exactly 3 packages; no lockfile change beyond reviewed
  master. Process-local Node 22.23.2: **391 tests / 18 files**, lint/build exit 0,
  411 modules and unchanged app bundle hashes. Read-only `mobile:verify` passes
  11 files per platform, local model and six runtime files; no sync performed.
  Default `node --version` remains global v20.20.2. Non-Markdown diff against
  reviewed master is empty, so its fresh code review covers this merge's code.
- Verified temporary worktree path/branch/clean tracked state and its generated
  scratch inputs, then removed it with normal `git worktree remove`. No branch
  deleted. Existing Vite listener PIDs 67572/88812 remain; no test port remains.
- Master browser run 2 (`41948751190`) and native run 9 (`41948751280`), both
  source `a524387`, are in progress. Browser run 1 is the completed evidence.
  Task 8 remains open for user-coordinated phone testing and is not merged into
  master. Human video acceptance is still unverified.

### Task 13 Step 1: audit, clean setup and plan

- Codex inspected Claude's Tasks 10–12; a fresh read-only Codex reviewer found
  no material defects and ran 45 focused tests. Task 8 `4a752dd` equals master
  `1c44729` in all non-Markdown files; its eight prepared inputs match their
  recorded bytes/hashes. Neither audit proves phone or positive-pose accuracy.
- Native worktree creation rejected the renamed repo because this chat still
  points to `liftform`. Standard Git created sibling `GymBro AI-task13`, branch
  `feat/task13-browser-checks`; the original Task 8 checkout and existing ports
  5173/5193 remain untouched. This is a managed-by-Git checkout, not an app-managed
  worktree; use normal Git worktree cleanup when finished.
- Process-local Node 22.23.2, clean `npm ci --no-audit --no-fund`: 478 packages.
  Fresh **385 tests / 17 files**, lint and build exit 0; Vite 411 modules,
  identical app bundles. Existing uuid/recharts deprecation notices and stale
  Browserslist warning remain. No global Node change, native sync or LAN server.
- Wrote the bounded [design](superpowers/specs/2026-11-04-browser-smoke-design.md)
  and [plan](superpowers/plans/2026-11-04-browser-smoke.md). Fresh design review
  is ready with no blockers; actual H.264 decoding on Windows/Ubuntu is an
  explicit execution condition. Browser tooling has not been implemented yet. Exact served model
  identifier for this Codex session is unavailable.

### Task 13 Step 2: fixed-pattern smoke suite

- Exact development pin `@playwright/test` 1.64.1 adds three packages; runtime
  dependency versions and app source stay unchanged. `npm run test:browser`
  owns loopback 4179, one worker/no retries, 15-minute suite bound, 6-minute test
  bound, 10-second UI action and 30-second navigation bounds. Browser config and
  test sources are type-checked in the build; Vitest discovers only helper unit
  tests, not browser specs. New test directories have shared guidance/imports.
- Ported five first-party black/silent H.264 blobs byte-for-byte and adapted
  applicable tests from `34538e4`. No Task 4 merge, loader or human test. New
  regular-file/length/SHA-256 global setup refuses missing/replaced inputs.
  Preflight RED: four rejection tests failed against a no-op scaffold; GREEN:
  all six passed. Their modified bytes are explicitly invalid unit-test data.
- Initial smoke attempt processed real media but hit a copied selector encoded
  incorrectly by Windows Python text output (`0.5` speed label), then waited for
  the test deadline. Corrected UTF-8 and added short action bounds. Direct probes
  confirmed real 320x180/4-second decoding and GPU no-pose inference. The final
  full suite then passed **10/10 in 2.8 minutes**, Chrome for Testing/headless
  Chromium **156.0.8078.4**, **GPU**, first no-person result **120 samples**.
- Passed input rejection/decode recovery/keyboard focus, local model/WASM loads,
  no-pose output/zero coverage, actual pause/seek/rate/restart, revoked URL, new
  job identity, cancel/idle/replacement, and 160x240 portrait layout at 1280x800
  and 390x844. All checks enforce local read requests and no uncaught page errors.
- A second runner refused occupied 4179 before tests (expected nonzero), leaving
  the first runner intact. Playwright removed its server afterward. Captures are
  off, output not retained; the pinned automatic ARIA-snapshot switch is set in
  both config and worker because config environment changes may not propagate.
- Full **391 tests / 18 files**, lint and build pass. App bundle hashes remain
  identical, Vite 411 modules. Existing stale Browserslist and upstream missing
  MediaPipe development sourcemap warnings remain; no vendor edits. Next: hosted
  workflow execution and fresh whole-branch code review. These results do not
  validate a human lifter, rotation metadata, Safari, native/offline or a phone.

### Task 13 Step 3: hosted workflow and review

- Added `browser-checks.yml`: standard Ubuntu 24.04, Node from `.nvmrc`, locked
  install, unit tests/lint/build, pinned Chromium install and smoke command.
  Reuses the existing exact checkout/setup-node action SHAs, read-only contents,
  no persistent Git credentials/cache/artifact uploads, 25-minute job bound.
  Relevant pushes on Task 13/master trigger it; no repository setting changed.
- Local actionlint 1.7.12 accepts the workflow. Full local checks and the hosted
  job will be recorded after execution. Fresh whole-branch review is next.
- `ec5395f` pushed; [browser run 1](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41947939605)
  **passed** clean install, 391 tests/lint/build, browser installation and all
  **10 browser cases in 3.1 minutes** on Ubuntu 24.04. Browser 156.0.8078.4,
  GPU delegate label, 120 no-person samples; this does not establish physical
  GPU hardware or phone performance. The last full local checks before that commit
  again pass 391 tests/lint/build; no browser source changed since the ten-pass run.
- Fresh read-only whole-branch Codex review (`gpt-6-astra` requested, exact served
  identifier unavailable) independently passed 6 helper tests. No code blocker;
  a focused follow-up identified Low wording about "no attachments". Corrected
  guidance to distinguish transient error/source diagnostics from prohibited
  page/media/pose captures. The author's initial probe overclassified a diagnostic
  filename as a capture; inspecting its contents showed no page/media capture.
  Corrected intentional-failure probes both pass: no page/media snapshot with
  output preserved, and no diagnostic retained with tracked `preserveOutput:
  'never'`. See the [review record](superpowers/specs/2026-11-04-browser-smoke-code-review.md).
- Both design/code reviews and their supported dispositions are complete. No
  code blocker or deferred finding remains. Task 13 is complete; D-018 integrates
  the final reviewed branch to master after the final record's checks/push.
  Task 8 must incorporate that master before its coordinated phone session.
  Task 4 remains incomplete/unmerged; a human video is expected later, not yet
  accepted. No private media, native sync or network/settings action occurred.

### Prior Task 8 stage before the Task 13 merge

Task 8 (the phone plan's free Safari slice) is ready for the phone session on
`feat/task8-safari-phone-test`. It has merged reviewed master four times, each
with a merge commit keeping both published histories: Task 9, Task 10 (the
processing-time badge), Task 11 (build configuration type-check) and now
`1c44729` (Task 12, legacy code and template asset cleanup; screens unchanged).
The merged non-Markdown files equal master and the whole tests/lint/guarded sync
pass. The user reported **iOS 26.5.2**. Phone testing still needs the user for a
trusted private connection between the iPhone and the PC. No LAN listener, phone
transfer or Safari case has run. Safari, installed-native and real-bench
acceptance remain unverified.

### Task 8 merge of reviewed master (Task 12)

- Claude Code (Opus 5.5), 2026-11-04, under Node 22.23.2 (confirmed with
  `node -v`). `origin/master` was `1c44729` (Task 12 complete, fresh review
  resolved) and the Task 8 remote `398b5c0`. Merged with `git merge --no-ff
  master`: no rebase or force push; Task 4 not merged.
- Git merged every file except `HANDOFF.md` and `STATUS.md`. This file keeps every
  section from both branches, newest first (master's repeated Task 11 record
  heading appears once); HANDOFF keeps the phone session as the next action.
- Every non-Markdown path equals master `1c44729`, so Task 12's fresh review
  covers the merged code. **385 tests / 17 files** pass; lint exit 0;
  `npm run mobile:sync` exit 0 (411 modules; iOS and Android 11 shared files each
  verified). The phone session's screens match Task 10's; the built site no
  longer ships the two unused template SVGs.
- Native run8 (41938020495, master `1c44729`) passed shared checks, the Android
  debug APK and iOS simulator build/startup; packages were not downloaded.

### Task 12 record: legacy code and template asset cleanup, completed on master

Task 12 (D-028, legacy code and template asset cleanup) is **complete**: built on
`feat/task12-legacy-cleanup` from reviewed master `eaf87e1`, freshly reviewed and
fast-forwarded to master; chosen by the builder
under the user's request for continued work toward completion. Task 11 (D-027,
build configuration type-check) is complete on master; native run7
(41936252985, source `eaf87e1`) passed all three jobs. Task 8's phone test waits
for the user on its own branch (`398b5c0`: master `eaf87e1` merged, iOS 26.5.2
reported, S07/S08 inputs generated and reviewed); its branch records hold the
details. Safari, installed-native and real-bench acceptance remain unverified.

### Task 12 Step 1 decision and plan

- Claude Code (Opus 5.5), 2026-11-04. Branch created from `master` at `eaf87e1`,
  matching `origin/master`. Package files unchanged; no reinstall.
- Measured with `git grep` before any change: no importer of
  `ExercisePicker.tsx`; `EXERCISE_LIST`/`ANGLE_LIST` used only by it; no reference
  to `App.css`, `src/assets/{hero.png,react.svg,vite.svg}`, `public/favicon.svg`
  (a Vite logo) or `public/icons.svg` (social-media icons) from source, HTML, CSS
  or scripts; the analysis types after `ClipStatus` have no user outside
  `src/types/index.ts`. The store fixes bench/side/upload.
- Recorded D-028 and the [plan](superpowers/plans/2026-11-04-legacy-cleanup.md)
  (design section inside); updated HANDOFF and the docs/plans indexes.
- Step 1 checks under Node 22.23.2 (confirmed with `node -v`): 383 tests / 16
  files, lint and build (411 modules) exit 0; 63 relative links resolve.

### Task 12 Step 2 unreferenced files deleted

- Claude Code (Opus 5.5), 2026-11-04, Node 22.23.2 confirmed with `node -v`.
- Deleted `src/components/ExercisePicker.tsx`, `src/App.css`,
  `src/assets/{hero.png,react.svg,vite.svg}`, `public/{favicon.svg,icons.svg}`,
  `EXERCISE_LIST`/`ANGLE_LIST` in `src/core/exercises.ts`, and the
  `SquatIcon`/`DeadliftIcon`/`BenchIcon` components in `src/components/icons.tsx`,
  which only the picker imported (a small extension of the plan's file list,
  recorded in the plan). No test needed changing: deleting unused code has no
  behavior to observe, so the evidence is the type-check, the unchanged suites and
  the build output.
- **383 tests / 16 files** pass unchanged; lint exit 0; `npm run mobile:sync` exit
  0 with Vite still transforming **411 modules** (the deleted files were never
  imported). `dist/` dropped from 13 to 11 files (no SVG); the verifier now
  reports 11 shared files per platform, and each native copy holds 13 files
  (those 11 plus Capacitor's two permitted empty Cordova stubs), with no SVG.
- `git grep` finds no remaining reference to any deleted file or export outside
  the decision/plan/status records and the HANDOFF description.

### Task 12 Step 3 contracts narrowed

- Claude Code (Opus 5.5), 2026-11-04, Node 22.23.2 confirmed with `node -v`.
- RED: new `src/core/exercises.test.ts` (2 cases) failed because `EXERCISES` still
  had squat/deadlift entries with tagline/focus fields and `ANGLES` still had
  front/45° entries with descriptions.
- GREEN: `EXERCISES` = `{ bench: { id, name: "Bench Press", accent: "#f472b6" } }`,
  `ANGLES` = `{ side: { id, name: "Side" } }`; `Exercise = "bench"`,
  `CameraAngle = "side"`, `ClipSource = "upload"`. Deleted the unused `RepPhase`,
  `MetricSample`, `FlagSeverity`, `FormFlag`, `Rep`, `ClipAnalysis`,
  `AngleCapabilities`, `MetricDisagreement`, `SessionReport`, `ExerciseAnalyzer`
  and `AnalyzerInput`. Rewrote the header and `WorldLandmark` comments (inferred
  model estimate, unused by measurements) and removed `App.tsx`'s now-stale
  tagline comment.
- **385 tests / 17 files** pass with no existing test file changed (the App and
  VideoStage tests render the names and accent); lint exit 0; `npm run mobile:sync`
  exit 0 (411 modules; 11 verified files per platform). The built JavaScript no
  longer contains "Back Squat", "Deadlift", "knee cave" or "Bar path"; it still
  contains "Bench Press" and `#f472b6`. Type/core/architecture guides, AGENTS and
  README counts updated; D-002 notes the removal.

### Task 12 Step 4 browser check

- Production preview bound to `127.0.0.1:5194` only (Playwright Chromium; the
  ignored `build/fixtures/no-person.mp4` copied into ignored `.playwright-mcp/`).
  Chips read exactly "On-device processing", "Bench Press", "Side view",
  "Bench Press · Side view", "GPU", "Sampling target: 30 samples/s", "0% of
  sampled positions with a pose", "Processing took 2.9 seconds on this device".
  The 1280-px screenshot matches Task 10's `build/task10-wide.png`; no horizontal
  overflow at 1280 or 390 px (`build/task12-wide.png`, `build/task12-narrow.png`,
  ignored).
- Requests: only the page, its JS/CSS, the clip's object URL and the local
  runtime/model. Console: the pre-existing `favicon.ico` 404 and MediaPipe start-up
  logs only. The CSS file hash changed because Tailwind no longer generates the
  deleted picker's classes; the rendered screens are unchanged.
- The server was stopped and port 5194 confirmed free; `[::1]:5173` and
  `127.0.0.1:5193` were left running.

### Task 12 Step 4 fresh review

- Fresh read-only review (Claude Code subagent, Opus 5.5, no builder
  conversation) of D-028, the plan and `eaf87e1..86a71b0`, under Node 22.23.2:
  385 tests / 17 files, lint and build (411 modules) exit 0. Whole-repository
  `git grep` for every deleted path/export/type found only records of the
  removal; Tailwind scans only `index.html` and `src/**/*.{ts,tsx}`; no tracked
  native file, CI step, verifier or `resources/logo.svg` input refers to a
  deleted file. It rebuilt master from `git archive` and compared CSS: only 15
  picker-only utility rules disappeared, and no remaining class name is built
  from fragments. No persisted data can carry other lift/view/source values. The
  new test fails on the old metadata; the `WorldLandmark` comment is accurate.
- No Blocker/High/Medium. Six Low documentation findings, all fixed: README and
  ARCHITECTURE's types row no longer describe deleted analysis types;
  ARCHITECTURE's layout no longer lists SVGs in `public/`; `src/AGENTS.md` and
  `src/components/AGENTS.md` no longer describe removed declarations/choices;
  HANDOFF is current; and the `src/core/math.ts` header (outside D-028's literal
  scope, comment-only) no longer claims analyzer use or view invariance.
- One review statement was wrong and was caught before commit: it said nothing
  imports `math.ts`, but `elbowAngles.ts` imports `angleAt` (applied to 2D
  image-pixel points). The new header says so; only the other helpers lack a
  consumer. Rechecked under Node 22.23.2: 385 tests / 17 files, lint and
  `npm run mobile:sync` (411 modules, 11 verified files per platform) pass.

### Task 8 merge of reviewed master (Task 11)

- Claude Code (Opus 5.5), 2026-11-04, under Node 22.23.2 (confirmed with
  `node -v`). `origin/master` was `eaf87e1` (Task 11 complete, fresh review
  resolved) and the Task 8 remote `9c06492`. Merged with `git merge --no-ff
  master`: no rebase or force push; Task 4 not merged.
- Git merged every file except `HANDOFF.md` and `STATUS.md`. This file keeps every
  section from both branches, newest first; HANDOFF keeps the phone session as
  the next action.
- Every non-Markdown path equals master `eaf87e1`, so Task 11's fresh review
  covers the merged code. **383 tests / 16 files** pass; lint exit 0;
  `npm run mobile:sync` exit 0 (411 modules; iOS and Android 13 files each
  verified). The build output for the phone session is unchanged by Task 11.

### Task 11 record: build configuration type-check, completed on master

Task 11 (D-027, build configuration type-check) is **complete**: built on
`feat/task11-config-typecheck` from reviewed master `aec3cb2`, freshly reviewed
and fast-forwarded to master; chosen by the
builder after the user, still away, asked for continued work without frequent
questions. Task 10 (D-026, observed processing time) is complete on master and
verified by native run6. Task 8's phone test waits for the user on its own branch
(`9c06492`: master `aec3cb2` merged, iOS 26.5.2 reported, S07/S08 inputs
generated and reviewed); its branch records hold the details. Safari,
installed-native and real-bench acceptance remain unverified.

### Task 11 Step 1 decision and plan

- Claude Code (Opus 5.5), 2026-11-04. Branch created from `master` at `aec3cb2`,
  matching `origin/master` after a fetch. Package files unchanged; no reinstall
  (servers on `[::1]:5173` and `127.0.0.1:5193` still hold `node_modules` files).
- Measured before any change (the first two commands under Node 22.23.2, the
  `tsconfig.app.json` check under Node 20; see the correction below):
  `tsc -p tsconfig.node.json --noEmit` exit 0 (it lists only `vite.config.ts` and
  nothing runs it); a hand check of `vite.config.ts` and `vitest.config.ts` with
  strict ES2022/bundler/Node types exit 0; `tsc -p tsconfig.app.json --noEmit`
  fails on the real source with TS2307 for every `@/` import, because the template
  file has no `paths` alias (it also omits strict mode). Nothing references
  `tsconfig.app.json`.
- Recorded D-027 and the [plan](superpowers/plans/2026-11-04-config-typecheck.md)
  (its design section replaces a separate design document for a two-file
  configuration change); updated HANDOFF and the docs/plans indexes.
- **Correction (recorded in Step 2):** Step 1's commit `3f01ac9` and the line
  above say its tests/lint/build ran under Node 22.23.2. Only the first
  measurement command did; later commands prepended the nonexistent
  `%APPDATA%\nvm\v22.23.2`, so 381 tests, lint, build and the
  `tsconfig.app.json` failure ran under global Node 20.20.2. Step 2 reran
  everything under the real `%NVM_HOME%\v22.23.2` (below). Published history is
  not rewritten; HANDOFF now names the exact path and a `node -v` check.

### Task 11 Step 2 wiring and test

- Claude Code (Opus 5.5), 2026-11-04, under Node 22.23.2/npm 10.9.8 (confirmed
  with `node -v`).
- RED: new `scripts/build-config.test.mjs` (Node environment, 2 cases) failed for
  the intended reasons on the Step 1 files: the build has no
  `tsc --project tsconfig.node.json` step (index -1), and the compiler's
  `--listFilesOnly` output lacked `vitest.config.ts`. The second case also
  requires Node types and rejects `@types/react` and `lib.dom.d.ts`; the old
  config loaded every installed `@types` package, React included.
- GREEN: `tsconfig.node.json` includes both config files with `"types": ["node"]`;
  the build runs `tsc --project tsconfig.node.json` before `vite build`;
  `tsconfig.app.json` deleted. Both cases pass.
- Mutation checks, each reverted with `git restore`: a `string`-to-`number`
  assignment in `vite.config.ts` and in `vitest.config.ts` (TS2322), and
  `document.title` in `vite.config.ts` (TS2584, no DOM library), each make
  `npm run build` exit 2. With the first mutation the old three build steps all
  exit 0 (Vite strips types without checking them), so the check is new coverage.
- Whole **383 tests / 16 files**, lint exit 0, `npm run mobile:sync` exit 0
  (411 modules, unchanged; iOS and Android 13 files each verified). No application
  source, dependency or Vite/Vitest behavior changed.

### Task 11 Step 3 fresh review

- Fresh read-only review (Claude Code subagent, Opus 5.5, no builder conversation)
  of D-027, the plan and `aec3cb2..fa4fc19`, under Node 22.23.2: 383 tests, lint
  and build (411 modules) exit 0; it did not run `mobile:sync` (writes native
  copies). It repeated the three mutations, added `window`/`HTMLElement` in
  `vitest.config.ts` (TS2304, exit 2) and `environment: 123` (TS2769, so the
  `test` key stays typed through the `vitest/config` import), and showed the new
  test fails when `"types": ["node"]` or `vitest.config.ts` is removed (the build
  alone still passes without the types line). No reference to `tsconfig.app.json`
  outside documents, including `.github/`. CI runs `npm test` on Ubuntu only;
  path handling is portable there.
- No Blocker/High/Medium. Four Low documentation findings, all fixed: the plan's
  Step 1 box and STATUS's Step 1 measurement line now say which Node ran;
  HANDOFF describes the old behavior in the past tense; the older known-finding
  about the unchecked config is marked resolved; README mentions the new check.
- Speculative concerns: (1) the Windows drive-letter case could differ between
  the compiler and the file URL; adopted cheaply by comparing lower-cased paths.
  (2) `capacitor.config.ts` also runs in Node but `tsconfig.mobile.json` checks it
  with the root DOM settings; pre-existing, recorded as a follow-up, not changed.
  (3) ESLint applies browser globals to the config files; pre-existing, the
  compiler now rejects DOM use. (4) The reviewer could not reproduce the
  `tsconfig.app.json` TS2307 failure from a scratch copy (the copy lost the
  package context); the builder's in-repository run showed TS2307 on `@/`
  imports, and the file is unreferenced either way.
### Task 8 merge of reviewed master (Task 10)

- Claude Code (Opus 5.5), 2026-11-04. `origin/master` was `aec3cb2` (Task 10
  complete; native run6 green at its source commit `2fbafce`) and the Task 8
  remote `3d8230a`. Merged with `git merge --no-ff master`: no rebase or force
  push; Task 4 not merged. A first attempt before Task 10's final documentation
  commit was aborted uncommitted, so only this merge exists.
- Git merged every file except `HANDOFF.md` and `STATUS.md`. This file keeps every
  section from both branches, newest first; HANDOFF was rewritten so the phone
  session stays the next action and the badge is mentioned.
- Every non-Markdown path equals master `aec3cb2`, so Task 10's fresh code review
  and run6 cover the merged code. Process-local Node 22.23.2: `npm ls --depth=0`
  exit 0; **381 tests / 15 files** pass; lint exit 0; `npm run mobile:sync` exit 0
  (411 modules; iOS and Android 13 files each verified). All nine files in
  `build/fixtures/` still match their recorded SHA-256 values.
- The phone session can now also read the badge, "Processing took N seconds on
  this device", as the plan's elapsed-time observation; it is one run's value,
  and whether iOS keeps counting during suspension is unverified.

### Task 10 record: observed processing time, completed on master

Task 10 (D-026, observed processing time) is **complete**: built on
`feat/task10-processing-time` from reviewed master `3209025`, chosen by the
builder after the user, away from the PC, asked for PC-side work, freshly
reviewed, fast-forwarded to master and verified by native run6. Task 8's phone
test waits for the user on its own branch (`3d8230a`: master merged, iOS 26.5.2
reported, S07/S08 inputs generated and reviewed); its branch records hold the
details. Safari, installed-native and real-bench acceptance remain unverified.

### Task 10 Step 1 baseline and design

- Claude Code (Opus 5.5), 2026-11-04. Branch created from `master` at `3209025`,
  matching `origin/master` after a fetch; `package.json` and the lockfile are
  unchanged since Task 9's clean `npm ci` (478 packages), and `npm ls --depth=0`
  passed on identical package files earlier today. No reinstall: running Vite
  servers on `[::1]:5173` (unrelated project) and `127.0.0.1:5193` hold
  `node_modules` files and were left running.
- Recorded D-026, the [design](superpowers/specs/2026-11-04-processing-time-design.md)
  and [plan](superpowers/plans/2026-11-04-processing-time.md); updated AGENTS.md,
  docs/README and the specs/plans indexes. The builder chose this feature because
  the phone plan asks for elapsed time "if observed" and iPhone Safari has no
  console without a Mac.
- Fresh read-only design review (Claude Code subagent, Opus 5.5, no inherited
  builder conversation) inspected the design/plan/D-026, AGENTS, D-013/D-024/
  D-025, PRODUCT_BRIEF, spec.md, the newest phone plan on the Task 8 branch and
  the store/types/VideoStage/PoseEngine code. No blockers. Three material
  questions, all adopted: (1) "late result after replacement" cannot occur,
  because the store refuses a new clip until the old job settles, so tests now
  cover a late result after removal and a later clip's own interval; (2) the
  same-update rule needs a store-subscription test, since a final-state check
  cannot catch a separate later patch; (3) Task 10 must not delay the phone
  session. Six suggestions adopted: neutral D-026 wording (no "wall-clock";
  iOS-suspension behavior unverified), the interval explicitly includes model
  start-up, the start reading precedes resource creation, throwing readings
  count as invalid, `toFixed(1)` rounding with "seconds" written in full, and a
  narrow-width browser check. The reviewer ran no tests/builds/browsers.

### Task 10 Step 2 measurement and badge

- Changed: `src/types/index.ts` (optional `Clip.processingMs`),
  `src/store/useSessionStore.ts` (`SessionDeps.now`, default `performance.now()`;
  one guarded `readClock`; start read before engine/URL creation and kept on the
  job; `processingMs` set in the same patch as a `ready`/`no-pose` result when
  both readings are valid and the difference is not negative),
  `src/components/VideoStage.tsx` (one chip in `CoverageBadges`), their tests,
  and the store/components READMEs, AGENTS/README counts and ARCHITECTURE rows.
  No engine, limit, dependency, storage or native change.
- RED: the first store test (ready 1000→5123.4 ms and no-pose 20→20 ms) failed
  because the result had no `processingMs`; the other 12 store tests passed. The
  minimal implementation was written together with its clock guards, so the
  guard cases could not show a natural RED first. Instead, after the 9 store
  timing cases passed, a scratch script applied five mutations one at a time and
  restored the file (hash unchanged): no finite check, no throw guard, no
  backwards check, time in a later patch, and start read after URL creation.
  Each mutation failed at least one test (1, 2, 1, 1 and 1 failures). The three
  badge-text cases failed against the old player (no badge text), then passed;
  the absence case passed before and after, as expected for current behavior.
- Merged test changes: 9 store cases (ready/no-pose times, same-update
  subscription, failed job, late result after removal plus a later clip's own
  50 ms interval, non-finite start/end, backwards and throwing end readings, a
  throwing start reading that still admits, creates one URL and revokes it) and
  4 player cases (4123.4/0/123456 ms → 4.1/0.0/123.5 seconds; no badge when absent).
- Whole **379 tests / 15 files** pass, lint exit 0, `npm run mobile:sync` exit 0
  (build and config type-check, 411 modules, iOS and Android 13 files each
  verified). No tracked file changed by sync. Node 22.23.2 process-local.

### Task 10 Step 3 browser evidence, review and fix

- Browser check: a temporary production preview of the `e1a0e79` build bound to
  `127.0.0.1:5194`, driven by the Playwright MCP Chromium browser with the real
  local model (no mocks). `no-person.mp4` processed on the GPU delegate to the
  no-pose result, and the badge read **"Processing took 3.2 seconds on this
  device"**; the harness's own timer from file selection to badge measured
  3,256 ms, consistent with it. No badge before processing; removal cleared it.
  No horizontal overflow at 1280x900 or 390x844; at 390 px the badge wraps onto
  its own line in the chip style. Both non-human UI screenshots were inspected
  and kept in ignored `build/task10-wide.png` and `build/task10-narrow.png`.
  No request left the preview origin except in-memory `blob:` URLs; console had
  the known `favicon.ico` 404 and MediaPipe's OpenGL notice. Preview process
  87140 was stopped and port 5194 confirmed free. This is desktop evidence, not
  a phone, Safari or benchmark result.
- Fresh read-only whole-feature review (Claude Code subagent, Opus 5.5, no
  inherited builder conversation) of `3209025..e1a0e79` ran 39 focused and the
  full 379 tests (all pass), read every changed file and ran its own mutations
  on a scratch copy outside the repository. No Critical/High/Medium finding.
  Three Low findings, all fixed in the review-fix commit:
  1. The start-before-resources ordering was untested. **Correction to the
     Step 2 record above:** its "start read after URL creation" mutation also
     removed the guard, so the failure it reported came from the throw guard,
     not from ordering; the reviewer's guarded-ordering mutation passed all 21
     tests. A call-order test now asserts the start reading precedes
     `createEngine` and `createObjectURL`; the guarded-ordering mutation fails it.
  2. HANDOFF quoted the badge as "N s"; it now matches the code ("N seconds").
  3. The default clock was untested; a new test spies on `performance.now()`,
     and a mutation to `Date.now()` fails it.
  The reviewer did not run lint/build/sync or any browser check.
- After the fix: **381 tests / 15 files** (23 store cases), lint and guarded sync
  pass; review fix `2fbafce` committed/pushed. The fix adds two tests and docs
  only, so no repeat whole review was run.
- Integration: `origin/master` `3209025` was an ancestor; fast-forwarded master
  `3209025..2fbafce` and pushed. Native
  [master run6](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41913320712)
  at `2fbafce` finished **success** in all three jobs: shared checks
  126866303879 (21:08:59–21:09:40 UTC), Android debug APK 126866720563
  (21:09:42–21:11:21) and iOS simulator build and startup 126866720990
  (21:09:43–21:21:31). Artifacts: Android `GymBroAI-android-debug-6`
  (13364016806, 24,698,796 bytes, sha256 `d89d0b5d…c5d0`) and iOS
  `GymBroAI-ios-simulator-6` (13365275347, 20,996,418 bytes, sha256
  `4c4c70e2…0c95`), as reported by GitHub's public API. Run status was read via
  the unauthenticated public API (no `gh` CLI here). The artifacts were **not
  downloaded or compared** with local `dist/`, because GitHub requires a signed-in
  account to download them and adding credentials is an account action. The
  simulator startup does not exercise the new badge or native video inference.
- Task 10 is complete. The feature branch is retained. Task 8 merges this master
  next, before its phone cases; Task 4 stays unmerged.
### Task 8 generated S07/S08 inputs

- Claude Code (Opus 5.5), 2026-11-04. The plan's S07 needs a zero-byte MP4 and a
  file over 100 MiB, and S08 a nonempty corrupt MP4; the five exported fixtures
  and Task 4's `tests/fixtures/` (checked at `34538e4`) contain none of them.
  Builder-proposed plan amendment: generate `zero-byte.mp4` (0 bytes; first
  generated as `empty.mp4` and renamed after review, same bytes and hash),
  `corrupt.mp4` (68 ASCII bytes) and `over-size.mp4` (104,857,601 zero bytes)
  into ignored `build/fixtures/`. A Python script wrote raw bytes, refusing to
  overwrite; the printed SHA-256 values are in the plan table. `git check-ignore`
  confirms `build/` is ignored. The folder now holds those nine files only.
- PC behavior check, desktop only: a temporary production preview bound to
  `127.0.0.1:5194` served the Task 8 tip's build (source identical to master
  `3209025`) to the Playwright MCP Chromium browser. Inputs were set on the real
  file input. The zero-byte input (then named `empty.mp4`) showed alert "Video not accepted — This file is empty.
  Choose a recorded video."; `over-size.mp4` showed "This video is larger than
  100 MiB…". Neither created a video element; Choose video stayed enabled.
  `corrupt.mp4` was admitted and ended in alert "The video could not be read —
  The browser could not load this video. Remove the clip to try another.", not a
  no-pose result; Choose video was disabled and Remove present. After removal,
  `no-person.mp4` processed to the no-pose result in about 4 s, with the old
  filename gone. No request went anywhere except the preview origin and
  in-memory `blob:` URLs for the selected files. Console: one
  `favicon.ico` 404 (the app ships no favicon; cosmetic) and MediaPipe's OpenGL
  notice. Preview process 50072 was stopped and port 5194 confirmed free; upload
  copies in ignored `.playwright-mcp/` were deleted.
- This shows the inputs reach the intended code paths in desktop Chromium. It is
  not a Safari, iPhone Files-provider or native result; the phone may filter,
  rename or refuse to download a zero-byte file, which S07 records as observed.

- Fresh read-only review (Claude Code subagent, Opus 5.5, no inherited builder
  conversation; read only Git objects and `build/fixtures/`) of `fedc7e2..e10cc93`
  found no Critical/High/Medium issue. It recomputed all three inputs' bytes and
  SHA-256 from the files and from the plan text alone, confirmed `build/` is
  ignored with nothing tracked, matched every quoted alert to `clipPolicy.ts`,
  `video.ts` and `VideoStage.tsx`, and found the iOS record consistent. It ran no
  tests/builds/servers and could not see the Chromium run or phone behavior.
- Three Low findings, all fixed in the following commit: (1) the name
  `empty.mp4` could be confused with the plan's "known empty clip"
  (`no-person.mp4`), so the input is now `zero-byte.mp4` and S08 names
  `no-person.mp4`; (2) the plan claimed a review "recorded in STATUS" before
  one existed, now this record; (3) "Only `blob:` requests left the preview
  origin" was reworded, because `blob:` URLs never leave the page.
- Two unverified concerns, addressed in the plan: the text-file `corrupt.mp4`
  exercises only the earliest (metadata) failure, now stated, and a timeout
  message with removal guidance also counts as S08's actionable failure;
  phone Safari may play rather than download an `.mp4` link, so the transfer
  step now says to long-press and choose "Download Linked File". The reviewer's
  minor note is also adopted: the amendment repeats "verify each SHA-256".
- Commit hygiene note: commit `e10cc93`'s subject begins with an invisible UTF-8
  byte-order mark, written by Windows PowerShell 5.1 into the message file. The
  commit's content is correct; the published history is left unchanged. Later
  message files are written fresh without one.

### Task 8 iOS version

- On 2026-11-04, while away from the PC, the user reported the iPhone 12 Pro Max
  runs **iOS 26.5.2**, read from Settings. This is user-reported, not observed by
  an agent; Safari's frozen user-agent string was not used. The phone plan's
  resource table and Step 1 record it. LAN reachability is still unchecked, and
  no phone, network or settings action was taken.

### Task 8 merge of reviewed master (Task 9)

- Done by Claude Code (Opus 5.5) on 2026-11-04 at the user's request. A fetch
  showed `origin/master` at `3209025` and the Task 8 remote at `7198ec1`; their
  merge base is `26a831f`. Merged with `git merge --no-ff master`: no rebase, no
  force push, no published-history rewrite. Task 4 (`34538e4`) was not merged.
- Task 8's three commits changed only Markdown; master changed source and docs.
  Eight documents changed on both sides. Git combined `AGENTS.md` (now identical
  to master) and `README.md` (master's text plus Task 8's D-024 first-message
  block, which master still lacked); `WORKFLOW.md` was already identical. In the
  conflicts, `DECISIONS.md` took master's side (it adds D-025; D-024 was identical
  on both). The phone plan and plans index keep each side's more precise wording
  and record this merge. This file keeps every section from both branches, newest
  task first. `HANDOFF.md` was rewritten for the merged state.
- Every non-Markdown path in the merged tree is identical to master `3209025`
  (`git diff master -- . ':(exclude)*.md'` is empty). Task 9's fresh code review
  therefore covers the merged code; the merge adds no application code to review.
  Only `README.md`, `HANDOFF.md`, `STATUS.md` and the two plan files differ.
- Process-local Node 22.23.2 / npm 10.9.8; global Node 20 untouched. No reinstall:
  `package.json` and the lockfile are unchanged on both branches, and
  `npm ls --depth=0` exits 0. A clean `npm ci` was not run because two running
  Vite servers hold files open: an unrelated project on `[::1]:5173` and this
  checkout's dev server on `127.0.0.1:5193`. Both were left running. Task 9's clean
  install remains the latest reinstall evidence.
- Merged tree: `npm test` **366 passed / 15 files**, exit 0; `npm run lint` exit 0;
  `npm run mobile:sync` exit 0 (build/config type-check, 411 modules, `cap sync`,
  then verification of iOS and Android: 13 files each, local entrypoints, model and
  six runtime files). The existing Browserslist warning remains. No tracked file
  changed.
- All 13 rebuilt `dist/` files match the web assets inside the ignored run5 APK
  (`build/artifacts/run-5/GymBroAI-android-debug.apk`) byte-for-byte, so master
  run5's native compile/launch evidence describes this branch's web bundle. Pushing
  this branch does not trigger the workflow, which runs only on
  `feat/task6-mobile-app` and `master`; no new cloud run was made.
- `build/fixtures/` still holds exactly the six exported files; all five fixture
  SHA-256 values match the plan and the README hash matches the Step 1 record.
- Read-only network check: still Ethernet UWNet, Windows category **Public**. No
  listener was started, no setting was changed and no phone action was taken.
- Next, with the user: record the iOS version, choose home Wi-Fi or Personal
  Hotspot, re-detect the private address, bind 5195/5196 only to it, verify phone
  reachability, transfer the fixtures, then run Step 2's Safari cases. Task 8
  stays unmerged into master until its acceptance and review are resolved.

### Task 9 record: observed elbow summary, completed on master

Task9 PC development ran on `feat/task9-elbow-summary` from reviewed
master26a831f. The user requested PC work while phone testing waits; D-025
records the builder-selected observed-elbow summary. **Task9 is complete**:
reviewed source is integrated in master9e34ec4, local366 tests/lint/build/sync
and all three native run5 jobs pass. Final documentation follows that source;
check Git for current tips. Phone/Safari/native-video/bench gates remain open.
D-024 guidance was carried from Task8's accepted
user instruction; Task8 itself stays open at7198ec1 and is not merged here.

### Task9 Step1 baseline and design

- Clean Node22.23.2/npm10.9.8 `npm ci --no-audit --no-fund` succeeds:478 packages,
  with existing uuid/Recharts deprecations. No package/lock changes or new dependencies.
- Whole320 tests/13 files, lint and build/config type-check exit0;409 modules,
  existing Browserslist warning. Own loopback dev server5193 starts before feature
  code. Global Node20 is preserved. No public/LAN binding or phone action.
- Existing single-writer feature checkout is retained under established project
  workflow. Independent reviewers read only. If separate isolation becomes
  necessary, changes must be transferred; no worktree cleanup or branch deletion.
- Task8 at7198ec1 preserved fixtures/desktop preflight evidence. Its phone cases
  remain unrun, pending user return/iOS/private-network coordination. Task4 at34538e4
  still lacks permitted bench footage and remains unmerged.
- Own dev5193 returnsHTTP200. Fresh independent read-only Codex builder review
  (`elbow_summary_design_review`, no inherited conversation; model not exposed)
  found no significant findings/material questions. It inspected source/design/
  plan/scoped rules and the player contract, ran no builds/tests and changed no
  files. The identified stale HANDOFF was updated. Step1 is complete; Step2's
  application behavior will be written only after observed failing tests.

### Task9 Step2 implementation and verification

- Added pure `elbowSummary.ts` and small `ElbowSummaryPanel.tsx`; integrated
  once-per-pose derivation in ElbowTimeline's existing fallback and onSeek path.
  Counts/extrema use observed values and raw media times only. No engine/store,
  runtime dependency, input limit, persistence or native configuration changes.
- RED: initial missing module was resolved with an empty contract file; then the
  actual first test failed because summarizeElbows was absent. Minimal aggregation
  made it pass. Expanded34 cases then had22 expected validation failures before
  guards; all34 now pass. New timeline cases first failed3/12 because summary was
  absent; panel cases failed7/7 against the empty scaffold. Implemented presentation/
  integration, then all53 focused cases across3 files passed.
- Whole **364 tests/15 files**, lint and `mobile:sync` (including build/config
  type-check) exit0. Vite transforms411 modules; existing Browserslist warning
  remains. Both platforms'13 shared files and local model/six runtime files pass
  byte/config checks. This is sync evidence, not new native compilation.
- Isolated headless desktop Edge156.0.4314.58 at loopback dev5193 passed5 browser
  cases: real no-person processing yields0 of120 measurable samples on each side,
  four unavailable/disabled jumps and paused replay; supplied synthetic geometry
  yields independent3/4 and4/4 counts and evidence jumps that actually update
  paused video time/angle (0°,180°,90° at real target times); wide1280x900 and
  narrow390x844 layouts have no horizontal overflow; removal clears summary and
  restores admission. No external app-origin requests or page errors observed.
- Positive geometry was explicitly supplied through the development store after
  real empty-clip inference, with the clip labeled synthetic. It is not positive
  model/bench evidence. Browser scratch script/results and three non-human PNGs
  remain ignored in `build/task9-*`; all images were manually inspected. The
  real inference delegate was not separately captured in this run. No physical
  phone, actual private-LAN transport, bench accuracy or performance claim follows.
- Source READMEs/root counts/architecture/plan/handoff updated. Final fresh
  whole-feature review remains Step3 before integration. Task8/Task4 stay open.
- Evidence correction: Step2 commitde63196's body overstates the RED count by
  saying all34 core cases were observed failing. Actual record above is the
  first API case failing, then22/34 expected validation failures while12 already
  passed the minimal aggregation. All7 panel and3 new integration cases did fail
  before their UI/integration implementation. Published history is preserved;
  this correction, not the shorthand commit body, is the verification record.

### Task9 Step3 critical review and supported fix

- Fresh read-only Codex review (`elbow_summary_code_review`, explicitly selected
  gpt-6-astra/high, no inherited builder conversation) inspected26a831f..de63196
  against D-025/design/plan/source. Independently passed67 focused tests across
  core/panel/timeline/player and mobile:verify13 files per platform. No authored
  files/builds/sync/branches changed by the reviewer; no delegated subreview.
- One Medium accessibility defect: aria-label replaced the button's visible
  angle/time with only action/side, so tabbing screen-reader users could not hear
  the evidence before activating. Reviewer reproduced the actual component in
  isolated Edge and its computed accessibility tree. No other significant finding;
  Declined to judge: none. Reviewer did not repeat full build/inference/native work.
- Verified source/effect and fixed in one pass. Two new panel tests first failed
  for missing description associations/unique IDs. React useId now links each
  button to its visible value/time or Unavailable; replacement updates description
  text and multiple panels cannot collide. All9 panel tests pass.
- Fresh whole **366 tests/15 files**, lint and guarded sync/build pass:411 modules,
  13 shared files on each platform. The existing Browserslist warning remains.
- Repeated browser checks for the new accessibility behavior: **six cases pass**,
  including actual computed AX descriptions for unavailable and synthetic0°/180°
  evidence values/times, plus real no-person inference, actual paused jumps,
  narrow/wide layout and removal. No external app-origin requests/page errors.
  This is browser accessibility-tree evidence, not a physical screen-reader test.
  Phone/LAN/native/bench gates remain unverified. Review is resolved; integration
  and new native CI evidence follow below.
- Review fix9e34ec4 was committed/pushed after green366 tests/lint/build/sync.
  Fast-forwarded master26a831f..9e34ec4; reran the whole366 tests/15 files,
  lint and guarded sync/build on the merged tree, all exit0. Working tree stayed
  clean and own dev5193 returnedHTTP200. Pushed master and retained feature branch.
- New native [master run5](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41901984826)
  at9e34ec4 finalized **success** in all three jobs: shared126826538964,
  Android126826848597 and iOS126826848662. Shared checks pass366 tests; Android
  build succeeds and matches13 compiled web files. iOS Xcode26.6/17F113 build and
  13-file comparison pass, negative splash is rejected, and foreground launch
  PID14141 eventually shows actual GymBro/bench UI at20:08:06UTC after an initially
  incomplete capture. iPhone17Pro/iOS26.4; WebView loaded. Matching fresh App
  crash reports0 is not general stability evidence. No Apple team/signing secrets.
- Downloaded both artifacts and verified outer SHA-256 against GitHub metadata:
  Android `13a2919e4cf0b7ff9aa01801eefd1bb86984479d8383fc5170861bb6b5029ddd`;
  iOS `dd0b2bb07c4b73738c491607a09ebcddab5724c3f725ac25de3aae45955f6609`.
  Root independently compared all13 dist files inside each downloaded package
  byte-for-byte. Manual image inspection confirms the real empty app interface.
  The new summary is bundled but not exercised by this startup-only image.
  Ignored `build/artifacts/run-5/` retains APK24,698,528 bytes,
  SHA-256 `91a0a19de40a5616a90f8776fd9d52dcde925699d63a87982217c55447bed9c9`;
  iOS App.app ZIP19,895,594 bytes and PNG1,105,405 bytes. Artifact IDs Android
  13358772029/iOS13359342876; one-day retention. Older run4 retained separately.
- Implementation was by the current Codex session (model identifier not exposed);
  review model gpt-6-astra/high was explicitly selected as recorded above. No
  new human footage, private media, native device install, signing or release.
- Task8 remains at7198ec1 with the earlier source. When resuming, merge reviewed
  master into its branch, retain both histories and redo checks/build/sync before
  phone cases. Preserve its factual preparation/evidence in conflict resolution.
  No published-history rewrite or Task8 merge into master is implied. Phone steps
  remain deferred until the user is home; Task4 still lacks permitted bench media.
- Final documentation verification:75 Markdown files,204 relative links/anchors
  and all19 CLAUDE imports resolve; diff formatting passes. Fresh precommit
  **366 tests/15 files**, lint and build/config check exit0,411 modules. Source
  bundle hashes match the verified run5 packages. All Task9 steps are complete;
  no acceptance-blocking review finding remains. Feature branch is retained.

### Task 8 Step 1 preparation

- Done by Claude Code (Opus 5.5) on 2026-11-04 after the user approved the
  explanation; the user then waived routine "Is this clear?" stops (D-024).
  Branch `feat/task8-safari-phone-test` created from master `26a831f`, which
  matched `origin/master` after a fetch.
- Node: `C:\nvm4w\nodejs` (global, v20.20.2) was left unchanged. Each command
  prepended the nvm folder for v22.23.2 to `PATH`; `node --version` reported
  v22.23.2 and npm 10.9.8. `nvm use` was not run, because it switches the global
  link.
- Baseline under Node 22.23.2: `npm test` **320 passed / 13 files**, exit 0;
  `npm run lint` exit 0; `npm run build` exit 0, 409 modules. Working tree clean.
- Fixture export from `34538e417a724ebceb0971bd2b632a376a7e739e:tests/fixtures/`
  with `git cat-file blob` (raw stored bytes, no line-ending or text filters;
  equivalent to the plan's binary-safe archive/extraction) into ignored
  `build/fixtures/`, which did not exist beforehand:

  | File | Bytes | SHA-256 vs plan | Git object ID matches tree |
  | --- | --- | --- | --- |
  | no-person.mp4 | 4,890 | OK | `ee7fdd4` OK |
  | no-person-portrait.mp4 | 3,216 | OK | `b59102c` OK |
  | over-duration.mp4 | 52,626 | OK | `83baafa` OK |
  | over-long-edge.mp4 | 2,391 | OK | `5b823db` OK |
  | over-pixels.mp4 | 2,374 | OK | `4c917f3` OK |
  | README.md (provenance) | 2,631 | not in plan; SHA-256 `aac2cdac1d5cc213208d869c3678abb4dad3267ba7accae511e86bea357e7d00` | `5ef78be` OK |

  The directory holds exactly these six files. The README's relative links point
  to files beside its original Task 4 location and do not resolve in the copy.
- Environment observed (read-only) for the LAN step: Python 3.12.10 available;
  ports 5195 and 5196 free; this session's earlier servers are gone, an older
  dev server still listens on 127.0.0.1:5176 and another on 127.0.0.1:5193
  (both left alone). The PC's only connected network is Ethernet "UWNet",
  Windows category **Public**; NordVPN adapters (NordLynx, OpenVPN) are present;
  Wi-Fi is disconnected. Enabled inbound firewall rules already allow
  `node.exe`/`python.exe` on the Public profile (rule program paths were not
  inspected). A campus network is not the plan's trusted private network and may
  block device-to-device traffic, so the recommended route is the iPhone's
  Personal Hotspot with both servers bound only to the hotspot address.
- Claude's inspection did not identify secure-context-only features in the
  selected processing path. This was an expectation about plain HTTP, not a
  Safari result; model startup on an actual phone LAN origin remains unverified.
- Not done by Claude: binding the preview/fixture servers, phone transfer, opening the
  page in Safari, and the iOS version. No server has been started, no file has
  been sent to the phone, and no Step 2 case has run.

### Task 8 Codex continuation: PC runtime preflight

- On 2026-11-04 the user asked Codex to inspect Claude's work and resume. Git was
  clean at `10524e9`, matching its remote; fetch left master at `26a831f`. The
  two Claude commits (`49538b2`, `10524e9`) change documentation only, including
  the user's D-024 waiver. App/native/package/tooling source is unchanged.
- Fresh read-only Codex review (`claude_task8_review`, no inherited conversation;
  model identifier not exposed) found no acceptance-blocking issue. All six
  ignored fixture files, sizes, SHA-256 and Git blob IDs match immutable
  `34538e417a724ebceb0971bd2b632a376a7e739e`, with no hidden extras/directories.
  Their README documents internally generated black/silent H.264 and permitted
  redistribution. The reviewer ran no tests/builds/servers/device actions.
- One supported low-severity finding was corrected: WORKFLOW's new-session
  paragraph and the phone plan's combined Step1 checkbox still mandated routine
  understanding stops, contradicting D-024. Current instructions now distinguish
  explain-and-proceed from actual user phone/settings coordination. Task7's
  approval language below is historical; Task8 now authorizes preparation.
- The user then postponed only the phone portion until returning home, about
  six hours later. No phone/network-setting action was attempted. Read-only
  network inspection still found Ethernet UWNet on the Public profile. Unlike
  the earlier Claude snapshot, ports5176/5193 had no listener at Codex's check;
  no existing server was stopped. No campus-bound or all-interface listener ran.
- Fresh Node22.23.2 verification: **320 tests/13 files**, lint and build/config
  type-check exit **0**, 409 modules; existing Browserslist warning remains.
  No dependencies installed or native build/sync needed for unchanged sources.
- A temporary Vite production preview bound only to **127.0.0.1:5194** was used
  with an isolated headless desktop **Edge156.0.4314.58** context. Existing
  Playwright1.64.1 was reused from the ignored clean-Task4 cache; no Task4 app or
  unfinished test tooling was merged. The real production UI/decoder/local model
  ran with no inference mocks or seeded poses. Seven scratch preflight cases passed:
  startup; landscape and portrait empty-clip GPU processing with no-pose/0%
  coverage/unavailable elbow values, actual playback progression, pause/seek
  control actions and narrow layout;
  all three over-limit metadata rejections; active cancellation and successful
  replacement without the previous filename returning. The narrow viewport is
  desktop Edge layout evidence, not iPhone/WebKit emulation or acceptance.
- No external app-origin requests, page errors or console errors were observed
  in that context. A non-human full-page result image was manually inspected.
  Scratch script/results/image remain ignored at `build/task8-pc-preflight.mjs`,
  `build/task8-pc-preflight-results.json`, `build/task8-pc-no-person.png`. These
  are local manual evidence, not seven new npm tests or committed CI tooling.
  They do not establish bench accuracy, native behavior or a general privacy audit.
  Pause and slider actions were exercised but the scratch harness did not assert
  the resulting paused/seek state; do not promote these actions to verified seeking.
- A separate scratch HTTP-origin check passed on the same desktop Edge:
  `http://gymbro.test` reported **isSecureContext=false**, completed real GPU
  processing of the empty fixture, and displayed no-pose/0%/unavailable angles.
  Browser request interception forwarded exact production responses from the
  loopback preview, with no inference replacement. No external requests/page
  errors were observed. Script/results are ignored at
  `build/task8-http-preflight.mjs` and `build/task8-http-preflight-results.json`.
  This narrows the secure-context concern for Edge only; interception is not an
  actual LAN connection and cannot verify iPhone Safari or hotspot routing.
- Temporary loopback previews were stopped after checks. One immediate stop
  probe still reported a listener; a subsequent independent query found neither
  port5194's listener nor its preview process. No older process was stopped.
  Global Node20.20.2 was rechecked and preserved; no LAN listeners were started.
- Targeted follow-up by the same read-only reviewer confirmed the D-024 fix,
  phone deferral and PC/forwarded-HTTP evidence boundaries. It identified the
  pause/seek assertion limitation above; claims were narrowed accordingly.
  No remaining acceptance-blocking finding; Task8 remains incomplete for the phone.
- All Safari/physical-phone cases remain unrun. Resume when the user returns:
  obtain iOS version, coordinate a trusted private connection, bind narrowly to
  its actual address and check phone reachability before transferring fixtures.
  Keep Task8 open/unmerged until its acceptance/review is resolved.

### Earlier Task7 planning record

Task 7's [phone/video acceptance plan](superpowers/plans/2026-11-04-phone-video-acceptance.md)
is complete as a planning-only deliverable, developed on
`feat/task7-phone-test-plan` from clean reviewed master `e38cc4b`. The user
approved **planning only** with "clear" on 2026-11-04 and reports iPhone12ProMax,
no Android phone and no Apple Developer Program membership. iOS version and
temporary Mac access remain unreported. D-023 records these facts separately
from the builder's proposed free Safari-on-Windows-LAN first slice. No phone
tests, fixture exports, listeners, product changes or signing actions have run.
Fresh independent plan review found no significant findings; authoring checks
pass. Execution is not approved. Check Git for the final documentation commit.

### Task 7 planning evidence and review

- Planning only: added the phone/video protocol and D-023; refreshed HANDOFF and
  documentation/plan indexes. No product/native/workflow/test code changes.
- Read official Apple/Capacitor documentation on 2026-11-04: free Xcode Personal
  Team device testing, seven-day provisioning limits, macOS/Xcode26+/iOS15+
  requirements, Developer Mode and paid distribution prerequisites. Sources are
  linked beside the plan's claims. No enrollment, credential, signing or store
  operation was performed. Paid membership is not recommended for the first slice.
- Root read the immutable Task4 fixture README at
  `34538e417a724ebceb0971bd2b632a376a7e739e`: five internally generated black,
  silent H.264 patterns have explicit project redistribution permission. Only
  exact-blob export to ignored local fixtures is proposed later. No branch merge
  or export occurred. Empty content cannot pass real-bench acceptance.
- Read-only Codex source audit (`device_plan_contract_audit`, no inherited
  conversation; model identifier not exposed) mapped actual file admission,
  limits, player, cancellation/cleanup, native lifecycle and memory-only session
  behavior. It ran no builds/tests/device actions and changed no files. Root
  incorporated its supported distinctions: picker cancel has no exact-message
  contract, native reset is absent in Safari, and process death loses results.
- Fresh Goldfish/builder review (`phone_plan_goldfish`, no inherited builder
  conversation; model identifier not exposed) found **no significant findings or
  material unanswered questions**. Independently checked all five immutable
  fixture blobs' sizes/hashes and provenance, actual UI/lifecycle contracts, and
  the primary Apple/Capacitor requirements. Explicit conditional native/Android/
  bench prerequisites do not block planning or falsely pass those gates. No edits,
  tests/builds, exports, listeners, signing or device checks ran in this review.
- Read-only documentation audit (`mobile_handoff_audit`, model identifier not
  exposed) found **no material findings**: all **196 relative links/anchors** in
  73 project Markdown files resolve; all 19 CLAUDE imports remain valid; no new
  directory needs guidance. Scope/hardware/authorization statements agree and
  diff formatting passes. This was a continuity audit, not a fresh-context
  product-code review. No files or runtime state changed by the auditor.
- All physical-phone cases remain **not run**. Native installation, Android
  device access and permitted bench footage remain conditional/blocked as
  specified. Next checkpoint covers only preparing the free Windows-LAN Safari
  slice with verified synthetic fixtures; no paid/signing action is implied.
- Required authoring verification under process-local Node22.23.2/npm10.9.8:
  **320 tests/13 files**, lint and build/config type-check all exit **0**; Vite
  transforms409 modules with the existing stale Browserslist warning. Own
  dev5193 returnsHTTP200; global Node remains20.20.2. No dependencies installed,
  native recompilation/sync or new tests were necessary for Markdown-only work.
  Self-review covered source/fixture contracts, each proposed case and prerequisite,
  explicit execution gates and plan scope. Fresh review is resolved; D-019 applies
  to integration of this documentation task, not execution of its future protocol.

### Completed Task 6 baseline

Task 6's bounded mobile prototype is complete. The reviewed feature was integrated
into local/remote `master` at `ed5f1b3`; later commits finalize documentation.
`feat/task6-mobile-app` is retained. It was based on reviewed master `f0e9118`.
D-022 authorizes both native prototypes, prioritizing iPhone, from Windows
without a MacBook.
The user confirmed the mobile packaging explanation, then replied "ok cool" to
Step 2's dependency/native-generation understanding checkpoint. The user then
answered "clear" directly to Step 3's background/layout/offline explanation.
The user then answered "clear" to Step 4's cloud-build explanation, and on
2026-11-04 answered "clear" to Step 5's whole-feature review/integration
explanation. All five steps are complete; the next planning checkpoint was then
approved as Task 7 above, while test execution retains its own checkpoint.
Read the [mobile design](superpowers/specs/2026-11-03-mobile-prototype-design.md)
and [plan](superpowers/plans/2026-11-03-mobile-prototype.md). Capacitor 8.6.0,
App plugin 8.1.2 and assets tool 4.0.0 are pinned. iOS/SPM and Android native
projects are generated with `com.gymbroai.app` / GymBro AI identity and version
0.1.0. **Run3 passes both native builds and visible iOS startup**, after earlier
blank/home-screen failures exposed insufficient launch verification. The final
screenshot was downloaded/hash-verified and manually inspected. Step 4 is
complete; Step 5's fresh review found no significant implementation issues.
Merged-tree local checks and all three jobs in master run4 pass. Both run4
downloads were hash-verified and matched against dist, and its actual-interface
screenshot was manually inspected. This completes the prototype, not M1 bench
acceptance or production readiness.
No Apple signing credentials or physical-device tests have been used.

Task 6 Step 1 verification on 2026-11-03: process-local Node 22.23.2 / npm 10.9.8;
working-tree tests **287/287** in ten files, lint and production build exit **0**,
403 modules. Existing stale Browserslist warning remains. Own Node-22 dev server
5193 returns HTTP 200. Separate ignored clean install completed with 338 packages
(existing Recharts 2 deprecation warning); clean-source tests **287/287**, lint
and build also exit **0**, with 403 transformed modules. Fresh read-only Codex
design review (`mobile_design_review`, model not exposed) found no significant
issues after inspecting the plan, store/engine ownership, file admission and local
asset contracts. It ran no builds and changed no files. Step 1 is complete and
pushed as `75cda7d`. Java 21 exists locally; Android SDK/emulator and Xcode do
not. Earlier server 5176 is untouched. No physical-device or bench-video
validation follows from these checks.

### Task 6 Step 2 verification

- Package installation and both `cap add` commands exited 0. All existing lockfile
  package objects remain unchanged; only native-tooling dependencies were added.
- Whole `npm test`: **287 passed** in ten files. `npm run lint`: exit **0**.
  `npm run mobile:sync`: exit **0**, including `npm run build`, the new mobile
  config TypeScript check, 403 Vite modules, both platform asset copies and App
  plugin references. No macOS/Xcode or Android Gradle compilation was performed.
- Manual SHA-256 checks matched all seven model/runtime files in each native
  copy; both indexes exist, both copied configs have the expected identity/local
  webDir with no server override, and copied web assets contain no Markdown.
- Pinned asset generation exited **0**: 74 Android and seven iOS assets generated.
  Visually inspected the iOS icon, Android legacy icon and iOS splash. Removed
  newly generated unused template iOS splash files and Android arithmetic/wrong
  package-name example tests; those do not validate GymBro AI.
- Copied bundles/config, native builds/caches, local SDK paths and signing files
  are ignored. Added scoped shared guidance and cross-platform commands. No
  behavior-mirroring tests were added for generated/configuration files; real
  sync/type-check/hash checks verify this step. Lifecycle/packaging behavior and
  associated tests belong to Step 3; native builds belong to Step 4.
- Fresh read-only Codex setup review (`native_setup_review`, model not exposed)
  found no significant issues. It inspected dependency/native references,
  config/ignores/scripts/branding and independently matched all seven assets
  against both native copies. It changed no files and compiled no native binary.
  Preserve executable mode on `android/gradlew`. No phone/inference/offline
  startup claim is made: existing remote fonts are removed in Step 3.

### Task 6 Step 3 implementation and evidence

- Added native-only App listener ownership and App composition integration.
  Background events pause attached videos, reset only processing/cancelling
  sessions, and reuse existing abort/lease cleanup. Completed clips stay in
  memory; foreground events never auto-resume. Cleanup handles late registration,
  queued events, idempotent disposal and rejected/synchronous bridge operations.
  Failures emit fixed diagnostics without private error/video details.
- Red/green: lifecycle stub failed eight of ten cases, then ten passed; App wiring
  initially failed its StrictMode/native integration case, then both cases passed.
  The bridge and media APIs are faked; cancellation uses the real session store.
  These checks do not prove native background delivery or interrupt synchronous
  MediaPipe inference before it returns.
- Packaging stub initially failed 19 of 20 cases; implementation passed 20. The
  real verifier then caught existing Google Fonts requests. Removed remote font
  links and use system-font fallbacks. Safe-area CSS consumes native variables
  or environment values; Android MainActivity enables edge-to-edge rendering.
  Android source compilation remains unrun until Step 4.
- First guarded full sync exposed two extra zero-byte files written by the pinned
  Capacitor CLI (`cordova.js` and `cordova_plugins.js`, confirmed in its source).
  A realistic fixture failed before the fix. The verifier permits only their
  exact empty contents; a new case rejects nonempty stubs. No other extra file
  is exempted. Real Cordova plugins would need a separately reviewed change.
- Whole suite now **320/320** in 13 files: 287 preceding, ten lifecycle, two App
  integration and 21 packaging cases. Lint and build pass (409 modules). Guard
  checks 13 shared web files per platform plus permitted stubs, both runtime
  configs/native bundle IDs, local entry resources and the model/six runtime
  copies. Public WASM must match the installed package; stale/missing/extra files,
  remote entry/CSS resources and obvious served media/signing/Markdown fail.
  It is not a general secret scanner or arbitrary-JavaScript network audit.
- Real Edge **156.0.4314.58**, production preview 5194: 390x844 portrait with
  injected top47/bottom34, 844x390 landscape left/right47 and bottom21, and
  1280x900 desktop zeros. Computed top/side padding matched; bottom padding was
  130/117/96 px. No horizontal overflow, external startup requests, or page/console
  errors. Portrait/landscape screenshots inspected; empty app only, no footage.
  This tests CSS/browser startup, not native notch/background handling, iPhone
  file selection, offline inference, performance or real bench accuracy.
- Final whole **320 tests**, lint and guarded `npm run mobile:sync` exit **0**,
  including source/config type-check, 409-module build, both copies and verifier.
  Fresh read-only Codex review (`mobile_behavior_review`, model not exposed) found
  no significant issues; independently passed 100 focused lifecycle/App/guard/
  store/engine tests and `mobile:verify`. It changed no files and compiled no
  native binary. Preview 5194 was stopped after verifying its process identity;
  port confirmed free. Own dev 5193 and earlier 5176 were left alone.
  Step 3 is complete; Step 4 awaits its teaching checkpoint. No native compilation,
  simulator launch, signing or physical-device test yet.

### Task 6 Step 4 preparation

- Added `.github/workflows/mobile-builds.yml` and scoped shared guidance/READMEs.
  Shared checks gate Android debug APK compilation on Ubuntu 24.04/Java21 and
  iOS simulator compilation on macOS26/Xcode, with final package asset comparisons.
  iOS plans an available iPhone simulator boot/install/launch and empty-shell
  screenshot; no human media is imported. Native results are still pending.
- Repo public confirmed through GitHub metadata. Standard public runners are
  free for compute per official GitHub billing documentation; larger runners are
  excluded. Artifacts have one-day retention, explicit prototype/screenshot paths;
  repository token is read-only contents, checkout credentials are not persisted,
  npm automatic caches disabled. No signing credentials, release or paid service.
- Official action release commits verified through GitHub Git refs: checkout
  v7.0.1, setup-node v7.1.0, setup-java v6.1.0, upload-artifact v7.0.2. Actionlint
  **1.7.12** downloaded to ignored scratch, SHA-256 matched official checksums;
  workflow validation exit **0**. Local whole **320 tests**, lint and guarded
  sync/build/config check exit **0**. Fresh read-only Codex workflow review
  (`mobile_ci_review`, model not exposed) found no material findings and
  independently passed `mobile:verify` and diff checks. No files changed by the
  reviewer; no native compile/startup result before the first workflow push.
- Relevant code/config pushes trigger on the mobile feature branch and master;
  Markdown-only changes do not. Manual dispatch is defined but its UI requires
  the workflow on the repository default branch, still `feat/gymbro-video-landmarks`.
  No repository setting was changed. GitHub connector fetch supports push-run
  metadata, while its dedicated commit-workflow helper filters to PR runs.

- Initial workflow commit `b126748` pushed successfully. GitHub connector reports
  [run 1](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41774153219),
  `41774153219`, at that exact head. Shared job passed on Ubuntu24.04.5 with
  Node22.23.2/npm10.9.8: clean install, **320 tests/13 files**, lint and guarded
  sync all succeeded. Android job `126390685905` passed: Gradle reports
  **BUILD SUCCESSFUL in 1m30s**, and final APK contains all 13 shared web files
  byte-for-byte. iOS job `126390685793` passed Xcode **26.6 / 17F113** compilation
  (`BUILD SUCCEEDED`) and package verification on `macos-26-arm64`; simulator
  iPhone17Pro boot/install/launch and screenshot steps exited 0. Startup took
  6m17s. No rendered-UI or physical-device/inference claim follows. In-progress iOS logs were unavailable
  through the connector (404 pending finalized log blob); wait for the job result.
- Android artifact `13296546282` (`GymBroAI-android-debug-1`) is 24,697,556 bytes
  and expires after one day. Downloaded through GitHub connector to ignored
  `build/artifacts/run-1/`; ZIP SHA-256 matches GitHub metadata:
  `c1ba4f4e13663bec784324f185425ee8601ce412c6e4b063a48c531e8b667f0e`.
  Extracted only the expected `app-debug.apk` to `GymBroAI-android-debug.apk`
  (24,697,416 bytes), SHA-256
  `9d82a4922d6d6b387144c337d9f46bf1b82c0b6560040f1e12e69894e9e85c66`.
  No artifact/build output is staged or committed. An APK is not an Android
  device test; simulator app delivery is not a signed iPhone installation.
- Run1 completed **success**, but visual inspection found a **blank dark iOS
  screen with status bar only**, not GymBro AI's interface. This is an acceptance
  failure; a green process-launch check is insufficient. iOS artifact
  `13296457592` (19,967,925 bytes) downloaded through connector; ZIP hash matched
  `dd9ef95de2e743e5a35214a36337148fe2dd631fb6cce58b5dc87daf44e23646`.
  Extracted only simulator ZIP (19,894,745 bytes) and empty startup PNG (72,872
  bytes) into ignored `build/artifacts/run-1/`. No human footage. Local APK
  independently matched all 13 web files against dist after download.
- Diagnostic/readiness change: new macOS-only local Vision text-recognition CLI
  must reject the first-party splash, then require visible GymBroAI/bench-press
  labels in bounded simulator screenshot retries. Capture native App console and
  recent system logs in CI output, and record selected runtime. No paid service,
  no workout images, no speculative app-code changes. Actionlint passes; actual
  Swift compilation/negative check/positive UI remain pending on macOS CI.
- Diagnostic follow-up review found one supported P2: file-backed stdout can
  buffer Capacitor's `Swift.print` startup errors, and reading before termination
  can miss them. Verified local CAPLog implementation and Apple's terminal/
  buffering documentation. Changed launch to `--console-pty`, terminate App,
  allow a bounded five-second logger drain, stop/reap that owned logger, then
  print captured output. System-log collection is supplemental. No other material
  review findings; Swift/console behavior must still be exercised in CI.
- After diagnostic changes, local **320 tests**, lint, build/config check and
  guarded sync pass; actionlint and diff checks pass. This does not validate the
  macOS-only Swift helper on Windows. The next CI run will compile it, check the
  splash rejection and require the real empty-shell interface to become visible.
- Diagnostic commit `99c7f21` pushed; [run 2](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41776005380)
  (`41776005380`) passed shared checks and both native compilers. The new macOS
  Swift guard compiled, and the first-party splash was correctly rejected with
  expected exit1. Bounded real simulator startup is in progress; visible UI and
  native diagnostics remain pending. No product startup fix is claimed.

- Run2 finished with **iOS UI gate failure**, while shared/Android/native iOS
  compilation and the splash negative check passed. All 12 actual screen reads
  showed the simulator home screen (including app icon label OCR "GymBro Al")
  without bench-press UI. The captured console contained only the launched PID;
  no Capacitor/JavaScript error or App unified-log entry established a cause.
  The asynchronous console-attached launch may race capture, or the app may
  fail early; neither is proven. No speculative product code change.
- Revised diagnostic flow uses foreground `simctl launch` before UI retries,
  explicit child unbuffered I/O and SDK stdout/stderr destinations under guest
  `/tmp`, collected through the selected device data directory. Qt Creator's
  primary launcher implementation documents simctl's path rewriting; reading a
  guessed host temp path is unreliable. Capture at most three fresh matching App
  crash reports, bounded 50k characters each, without treating .ips as a single
  JSON object. The startup step is bounded at 15 minutes including slow boot,
  foreground launch, retries and diagnostic collection. No human media or new service.
- OCR now requires the unambiguous `gymbro` fragment **and** `benchpress`, avoiding
  the observed I/l confusion while still rejecting the labeled home screen.
  Reviewer inspected the actual replacement: no material issues; actionlint and
  diff checks independently pass. Local consumer checks validate all five Bash
  blocks and embedded Python/JavaScript syntax. Full local checks are being
  passed (**320 tests**, lint, build/config check, guarded sync) before another
  push. Signing metadata/dylib dependencies will also be printed read-only;
  no actual startup repair is claimed.
- Foreground-launch/crash diagnostic commit `76dd71c` pushed. [Run 3](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41778715047)
  (`41778715047`) passed shared checks and is compiling Android/iOS. Native
  startup logs/crash reports and rendered screenshot remain pending.

### Task 6 Step 4 final result

- [Run 3](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41778715047) at
  `76dd71c` completed **success**: shared checks, Android debug APK and iOS
  simulator compile/package/UI checks. Swift guard compiles and correctly rejects
  the first-party splash. Both final packages contain all 13 shared web files.
- iPhone **17 Pro / iOS 26.4** simulator, Xcode **26.6 / 17F113**, standard
  macOS26 ARM64: foreground launch returned PID13285; first capture lacked the
  interface, next capture recognized actual GymBro/bench-press text. The final
  downloaded 1206x2622 screenshot was manually inspected: header, safe top spacing,
  hero, recording guidance and supported-workflow labels render correctly.
  Console reports **WebView loaded**; no fresh matching App crash report found.
  Absence of a crash report is not a general stability result.
- Foreground launch plus bounded visible-text retries resolves the verification
  failure without changing application code. This does not isolate one production
  defect or measure phone startup/performance; cold shared simulators are slow.
  Retain the guard, separate stdout/stderr and scoped crash diagnostics.
- Signing metadata shows `Signature=adhoc`, `flags=0x20002(adhoc,linker-signed)`,
  `TeamIdentifier=not set`, despite `CODE_SIGNING_ALLOWED=NO`. No Apple identity,
  credentials or provisioning were used. This is a simulator package, not an IPA
  installable on a physical iPhone. Earlier "unsigned" shorthand is superseded.
- Downloaded both current artifacts to ignored `build/artifacts/run-3/`; outer
  ZIP digests match GitHub metadata. Android artifact `13297429135`, 24,697,556
  bytes, SHA-256 `d12dc6377297143f57f67ff95a42cdfe327f6bc8ebd0a0f0ba47c6aab59fd24e`.
  iOS artifact `13298088997`, 20,996,498 bytes, SHA-256
  `768af2609e771b82f87832fb4195bc7fc193d26b5510b46fa0df662e6ae16590`.
  Only expected entries were extracted. APK payload is 24,697,416 bytes, SHA-256
  `06f11dbc5b80a21a5f366db28983eb5033732a7deccdb0cfb6c55bec07b42e32`;
  simulator ZIP is 19,894,745 bytes; visible startup PNG is 1,101,445 bytes.
  Both downloaded package payloads independently match all 13 dist files by
  SHA-256. Artifacts remain one day on GitHub; local ignored copies are retained.
- No actual phone installation, native file selection/background test, offline
  inference, video processing or bench calibration occurred. Android compilation
  does not establish Android UI/device performance; iOS startup proves no pose
  accuracy. M1/Task4 footage acceptance remains incomplete. No store release.

### Task 6 Step 5 whole-feature review and integration

- Authorized on 2026-11-04 by the user's "clear" response to the complete review
  and reviewed merge explanation. Started on clean `feat/task6-mobile-app` at
  `eabf55e`; fetch confirmed local/remote master both `f0e9118`, the branch's
  merge base. D-019 already authorizes fast-forward integration and branch retention.
- Fresh read-only Codex code review (`mobile_whole_feature_review`, no inherited
  builder conversation, model not exposed) examined `f0e9118..eabf55e` against
  D-022/design/plan and scoped rules. **No significant implementation findings.**
  It checked native listener/store ownership, safe-area/vendor behavior, local
  resources/identities, package guard and failure cases, CI final-package and
  visible-startup checks. Independently passed **33 focused cases** in three
  files under Node22.23.2, matched all 13 dist files against each retained native
  package, verified packaged configs/no server overrides and the APK hash, and
  inspected the retained visible iOS screenshot. No native build/device/inference
  test was performed by this reviewer; no files changed.
- Independent read-only Codex documentation audit (`mobile_handoff_audit`, fresh
  context, model not exposed) verified 72 tracked Markdown files, 187 relative
  links/anchors, all 19 CLAUDE imports and authored-directory guidance coverage.
  It found two stale current claims: README privacy still mentioned external
  fonts, and architecture still treated native compilation as future work.
  Both were independently confirmed and corrected. A low-priority index label
  now distinguishes the original M1 plan from the mobile plan. No readiness
  overclaim or unresolved link issue was found. No files changed by the auditor.
- Fresh whole local suite: **320 tests/13 files**, lint and guarded sync/build/
  config check exit **0** (409 modules). Dev server5193 returned HTTP200. Existing
  Browserslist warning remains. Source behavior and native project inputs are
  unchanged by these documentation corrections; run3's native evidence remains
  applicable. Review is resolved.
- Review/documentation correction commit `ed5f1b3` passed whole tests/lint/build,
  actionlint 1.7.12 and staged diff checks before commit/push. Follow-up audit
  found no material issues and verified all 188 relative links/anchors.
- Fast-forwarded local master `f0e9118..ed5f1b3`, then independently reran
  **320 tests/13 files**, lint and guarded sync/build on that merged tree: all
  exit **0**. Working tree stayed clean. Pushed master successfully and retained
  the feature branch; all four local/remote pointers matched `ed5f1b3`.
- Master [run4](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41794275180)
  at `ed5f1b3` finalized **success** in all three jobs: shared `126454557698`,
  Android `126454766976`, iOS `126454766779`. Android logs report successful
  native compilation and all 13 compiled APK files matching dist. iOS logs show
  Xcode26.6/17F113, iPhone17Pro/iOS26.4, all 13 simulator files matching, negative
  splash rejection and foreground launch PID22487. Actual GymBro/bench text was
  recognized at 07:55:12 UTC; native stdout reports WebView loaded. No matching
  fresh App crash report was found; this is not a general stability result.
- Root fetched the completed-success run result, downloaded both run4 artifacts
  and verified outer SHA-256 against GitHub metadata:
  Android `a9bda97c4567acb247e932db3b1419186d7f51326101e224020cf9a8a36355a1`,
  iOS `251676d7f2368a25d8d55e5b76ad89984b61dd8d93fd417534274a81b82bfbc8`.
  Root independently matched all 13 dist files in each downloaded package and
  manually inspected the 1206x2622 screenshot: the real GymBro bench interface
  is visible, with no human footage. Latest payloads are retained in ignored
  `build/artifacts/run-4/`; old run3 evidence is retained separately.
  APK: 24,697,416 bytes, SHA-256
  `a8bdc00bd80188bbdeb8bd3a1b66ea108a8be6fec69d01b943abba38535a2918`.
  iOS App.app ZIP: 19,894,745 bytes; screenshot: 1,094,538 bytes.
  Artifact IDs Android `13305216402`, iOS `13305681152`; one-day retention,
  expiring 2026-11-05 07:46/07:55 UTC respectively. No signed phone IPA or device
  inference result is implied. No artifacts, logs or screenshots are committed.
- Final documentation-only changes also pass **320 tests/13 files**, lint and
  build/config type-check (409 modules). Global Node remains20.20.2; process-local
  verification uses22.23.2. Own dev5193 still returnsHTTP200. All five prototype
  steps are complete. Next: explain and obtain understanding for the physical-
  device/video acceptance planning task; no paid/signing/store action is approved.
- Implementation rulings retained from the plan's scratch ledger: use the
  existing task-specific branch/shared checkout with one writer, matching the
  established workflow (if separate isolation becomes necessary, native changes
  must be transferred); permit only Capacitor's two exact zero-byte compatibility
  stubs, which the pinned CLI writes even without Cordova plugins (adding real
  plugins requires an explicit verifier change). No deferred review findings.

### Earlier milestone context

The current product is **GymBro AI** (`gym-bro-ai`). The user approved the [implementation plan](superpowers/plans/2026-11-02-video-landmarks.md), then changed the first exercise to **bench press** before feature edits began; see [D-013/D-014](DECISIONS.md#d-013-execute-the-reviewed-first-milestone-plan). Tasks 1–3 are complete and reviewed. Whole `npm test` is **236 passed / 236 total**, exit **0** (58 media-helper, 55 engine, 22 selection, 12 store, 11 dropzone, 56 display calculations, 10 overlay, 12 player). Lint and build pass. Task 3 was developed on `feat/task3-overlay-playback`; D-019 integrates the reviewed tip into `master` by fast-forward and push. Check Git for current branch pointers. Task 4 is next, after its teaching checkpoint and permitted fixture gate. The [bench-specific Goldfish review](GOLDFISH_BENCH_REVIEW.md) is complete, with its two acceptance clarifications adopted in the specification. Execution follows the user's explanation-and-understanding checkpoint before each meaningful step.

The working folder is now `D:\Programming\summer 2026 projects\GymBro AI`; older folder paths in historical records are not the current working directory.

## Observed implementation

- React/TypeScript/Vite application with Zustand state and a video-centered UI.
- Local video selection, browser decoding, MediaPipe pose estimation, timestamped observations, progress/errors, and GPU-to-CPU initialization fallback.
- Playback, scrubbing, slow motion, and a canvas landmark overlay.
- Locally bundled pose model and vision WASM runtime.
- Standalone metadata, seek, and duration-recovery helpers with bounded event-driven waiting, invalid-value rejection, drawable-frame checks, cancellation, typed errors, and cleanup; 58 simulated-browser tests pass. The engine uses them, and the store relies on the engine for decoding and metadata.
- A one-clip session store: admission through `validateSelection`, a fresh engine and job token per clip, cancellation on removal/reset, a `cancelling` state that blocks admission until cleanup, and leased object URLs revoked once; 12 store tests pass with the real engine and a mocked SDK.
- A bounded pose engine: metadata limits before model work, one shared initialization budget, per-job detector ownership, busy rejection, seek/total deadlines, cancellation, forward-only sample times, and copied, validated landmarks; 55 mocked-SDK contract tests pass. See [ARCHITECTURE.md](ARCHITECTURE.md#pose-engine-lifecycle).
- Geometry and smoothing helpers plus provisional analysis types.

These are source-inspection observations. They do not establish that real-video pose alignment, accuracy, mobile performance, or every failure path has been tested successfully.

## Not implemented or not demonstrated

- Verified first-milestone result on a real, permitted side-view bench-press clip.
- Rep detection/counting, descent/bottom/ascent segmentation, validated anatomical-angle/depth/tempo measurements, or technique findings. Task 5 separately implements limited image-space elbow estimates and explicit missingness; it does not establish those biomechanical capabilities.
- Saved sessions, comparisons, authentication, backend services, or a database.
- Compiled/installed mobile build, device performance results, or store submission.
- Complete real-browser acceptance tests, fixture manifest, evaluation dataset, or measured accuracy benchmarks. The passing unit/component checks are described below.

## Known inspection findings

- Resolved in the engine on 2026-11-02 (mocked tests only): unbounded `seekTo`, the shared detector across clips, unsequenced detector timestamps, and missing duration/dimension bounds. The file-size bound is checked at admission, which Task 2 adds.
- Resolved in the store on 2026-11-03 (mocked tests only): the pending legacy metadata wait, no cancellation on removal/reset, the shared engine across clips, and immediate URL revocation while still in use.
- One detected frame can currently mark a whole clip ready.
- `SkeletonOverlay.tsx` uses bounded display interpolation without modifying raw observations. Legacy `math.ts` gap filling has no current analyzer consumer and must not be mistaken for measured evidence.
- Resolved on 2026-11-03: the UI no longer offers exercise/angle choices and its copy no longer claims coach-grade analysis, measurements, or bar tracking. Future analysis types (not rendered) still include arbitrary score fields and lack the required finding-evidence contract.
- The build's TypeScript check includes application source, but does not reference `tsconfig.node.json` or type-check `vite.config.ts` through that configuration. `@types/node` is now installed for the planned test setup. Wiring a configuration check remains separate work. Resolved on 2026-11-04 by Task 11 (D-027): the build checks both Vite config files through `tsconfig.node.json`.
- Unit/component checks cover media helpers, engine, selection, store, dropzone, display helpers, overlay, and player. Full real-browser bench-press acceptance remains pending.

These findings need targeted reproduction and verification during implementation. Do not silently promote them into measured failure rates.

## Verification evidence and limits

### Initial environment baseline, before tooling repair

The initial environment check on 2026-11-02 used a temporary directory containing the authored project files, excluding Git internals, installed dependencies, build output, and TypeScript build caches. That initial verification did not replace the working repository's packages or installed dependencies.

- Runtime: Node **20.20.2**, npm **10.8.2**. Locked tooling: Vite **6.4.2**, TypeScript **5.9.3**, MediaPipe Tasks Vision **0.10.35**. This is a verified machine baseline, not a newly imposed version policy.
- `npm ci --no-audit --no-fund`: exit **0**, installed 180 packages from the lockfile. Dependency security auditing was not performed by this command.
- `npm run build`: exit **0**, TypeScript application-source check and Vite production build passed. This does not establish coverage of the inactive configuration type-check noted above.
- `npm run lint`: exit **1**, Windows reported that `eslint` is not recognized. The clean copy has no local ESLint executable and none of the six lint packages is locked.
- `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort`: started successfully. HTTP checks returned **200** for the page, transformed `/src/App.tsx`, bundled pose-model path, and WASM path; the page contained the correct brand. Model/WASM checks used HEAD requests and do not prove initialization or inference. The temporary server was stopped after verification.
- Shutdown was verified specifically at `127.0.0.1:5174`; another project's listener on a different local address was left untouched. Automatic approval review rejected removal of the temporary directory with "blocked by policy," so `%TEMP%\spotter-ai-env-aae48875eda94988b6ca8fbb58cd2818` remains. Do not bypass that policy block with another deletion mechanism.
- Nonblocking upstream messages: the locked Recharts 2.x release reports deprecation, Browserslist data is stale, and the MediaPipe bundle references an absent source map. No package upgrades or suppression changes were made; these messages are not evidence that pose inference failed.
- No browser-rendering test, real-video inference, network/privacy audit, phone benchmark, or scientific accuracy evaluation was performed. No test script exists yet.

### Latest verification, after tooling repair

The authorized repair added these six development dependencies and updated the lockfile: ESLint **10.14.0**, `@eslint/js` **10.0.1**, `globals` **17.14.0**, `eslint-plugin-react-hooks` **7.1.1**, `eslint-plugin-react-refresh` **0.5.7**, and `typescript-eslint` **8.72.1**. The working repository's installed tooling was updated accordingly. ESLint 10 was selected after checking the maintained release line and plugin/runtime compatibility; no lint configuration or rule was changed.

- Reused the retained verification directory, refreshed its authored files and final manifest/lockfile, and ran `npm ci --no-audit --no-fund`: exit **0**, installed **273** packages.
- Clean-copy `npm run build`: exit **0**, TypeScript application-source check and Vite build passed; **396** modules transformed. The separate inactive configuration type-check remains outside this repair.
- Working-repository and clean-copy `npm run lint`: exit **1**, exactly **one error and zero warnings**, both at `PoseEngine.ts:161:11` for `no-useless-assignment`. The missing-executable defect is resolved; whole-project lint is not yet passing.
- Clean-copy `npm ls eslint @eslint/js eslint-plugin-react-hooks eslint-plugin-react-refresh typescript-eslint --all`: exit **0**, compatible resolved peer tree with ESLint 10.14.0.
- Before/after comparison against pre-repair snapshots: exactly six `devDependencies` added; all existing dependency specifications and locked package objects unchanged. There are **93** new locked package entries, all development-only.
- Application source, public assets, ESLint configuration, Vite configuration, and TypeScript configurations remain byte-for-byte unchanged by this repair. Build output was generated only in the temporary copy.
- No test framework, new application behavior, server, mobile scaffold, or real-video test was introduced. Prior upstream messages and verification limits remain applicable.

### Independent repair review

A fresh reviewer compared pre-repair manifest/lock snapshots with the final files and inspected resolved package metadata and unchanged source/configuration. Verdict: **no significant findings in the dependency repair; technically sound on Node 20.20.2 / npm 10.8.2**. It independently confirmed that new dependency/peer ranges resolve compatibly and newly added Node engine requirements accept the verified runtime.

The reviewer classified the redundant `result` initialization as a **low-severity existing source issue**, separate from the dependency repair; it blocked a green lint command at that stage. No source change or rule suppression was made during the dependency repair. The reviewer inspected files and metadata but did not rerun install/build/lint; the command results above were supplied by the coordinator. Security auditing, real-video correctness, and product readiness were not reviewed.

## Documentation handoff

- Original user brief copied without content changes to `PRODUCT_BRIEF.md`; source and copy SHA-256 matched at creation.
- Root/scoped `AGENTS.md` files capture local responsibilities, teaching checkpoints, independent judgment, and review obligations.
- Accepted direction is recorded separately in `DECISIONS.md`; architectural proposals and prototype gaps remain labeled.
- `WORKFLOW.md` supplies reusable Goldfish and implementation-review prompts.
- Root `spec.md` describes the proposed first implementation milestone. Its engineering defaults are proposals, not measured results or user-approved numeric requirements.
- Independent Goldfish review: [ready for implementation planning](GOLDFISH_REVIEW.md), with no consequential blockers or material unanswered requirements. This is not runtime or scientific verification.
- Initial documentation coverage/link/integrity checks passed: 12 maintained directories have instructions, relative Markdown links resolve, the original brief matches its attachment, and application/runtime files retained their hashes at that stage.
- Initial documentation-stage edits to existing files were limited to README accuracy/context links and a `.gitignore` exception so `.vscode/AGENTS.md` can be versioned. Other work already present in Git status was preserved.
- Environment verification and the later separately approved tooling repair are recorded above. The subsequent source cleanup is recorded below; root instructions and README reflect the now-passing checks.
- The tooling repair changed `package.json`, `package-lock.json`, installed development packages, and the relevant handoff documentation. Application code and lint rules were preserved.
- Source cleanup was approved separately and was not part of the dependency repair. First-milestone feature implementation still requires its own planning and understanding checkpoints.

## Current identity handoff

- Updated the app header/introduction, browser title, README, type-file description, active branding guidance, architecture reference, and milestone specification to **GymBro AI** after the user's display-spacing correction.
- Updated package/root lockfile names and local installed-package metadata to `gym-bro-ai`. Comparison with pre-rename snapshots confirms that only identity metadata changed; all dependency specifications and locked dependency records are unchanged.
- Original `PRODUCT_BRIEF.md`, completed `GOLDFISH_REVIEW.md`, and operational paths identifying retained temporary directories are preserved.
- Initial branding verification: `npm run build` exited **0** with **396** modules transformed. Generated HTML and the application bundle contained the approved name at that stage. All **20** Markdown files and their local links/anchors passed checks; **12** maintained directories still have guidance. Historical names remain only in the original brief, the decision history in D-010, and the actual retained temporary-directory path. The subsequent display-spacing correction does not change package metadata or application logic.
- Display-spacing correction verification: a fresh `npm run build` exited **0** with **396** modules transformed. Built HTML/application text now uses **GymBro AI**, the package remains `gym-bro-ai`, and all **20** Markdown files' local links/anchors pass. No new real-video or runtime UI test was performed for this text-only correction.
- Rename-stage `npm run lint` exited **1** for the preexisting `PoseEngine.ts:161` error, with **zero warnings**. Its source cleanup was not included in the rename.
- Fresh independent rename review: **no significant findings**. The reviewer checked identity-only source substitutions, active guidance, preserved original/review hashes, and document links. It did not rerun build/lint/browser checks; its PowerShell reader could not parse the lockfile's empty package key, so lockfile equality relies on the coordinator's successful Node comparison. This does not establish real-video correctness or runtime UI rendering.
- The previously deferred lint cleanup was completed in the separately approved step below.

## Source cleanup handoff

- User approval: [D-011](DECISIONS.md#d-011-remove-unused-detector-result-initializer).
- Sole application-code change: `let result: PoseLandmarkerResult | null = null;` became `let result: PoseLandmarkerResult | null;` at `src/core/PoseEngine.ts:161`. The assignment from detection and the error-handling path are unchanged. No lint rule was disabled.
- Before the edit, `npm run lint` exited **1** with the expected `no-useless-assignment` error. After the edit, the same command exited **0**, with no diagnostics.
- `npm run build` exited **0**, including the TypeScript application-source check and a Vite build of **396** modules. The existing Browserslist-data warning remains; this is not a warning-free build claim.
- A fresh read-only reviewer found **no significant findings**. Its exact comparison confirmed only `= null` was removed: detection assigns before success-path reads, and the unchanged catch throws before any unassigned read on failure. The reviewer did not rerun lint/build; the coordinator ran the commands above.
- Dependency files and unrelated application source remain unchanged by this cleanup. No test framework or new unit test was added for a dead-initializer removal; the lint failure-to-pass check and TypeScript compilation directly verify the reported issue.
- No real-video inference, browser rendering, phone performance, or scientific validation was performed. Broader lifecycle/validation/measurement gaps remain as listed above.

## Task 5 setup: post-pipeline elbow measurements

- The user's new instruction explicitly requested tasks after the bench-video
  work, without stopping at that blocker. D-021 authorizes a bounded later-feature
  batch. Builder choice: estimated image-space elbow angles and an evidence
  timeline; no claim that the user specified the algorithm or cutoff.
- Created `feat/task5-elbow-measurements` from verified reviewed local/remote
  `master` at `680201d`. Task 4's pushed test tooling stays on its separate branch
  at `34538e4`; do not misreport its 254 tests as this branch's baseline.
- Drafted the design/implementation plan and scoped specs guidance, and updated
  instructions to make the ordering exception explicit. Original brief and M1
  specification are preserved. A fresh read-only Codex builder/Goldfish review
  found **nothing important left**; wording explicitly identifies stored
  observation indices rather than decoded source-video frame numbers. Reviewer
  served model ID unavailable; no code changes, browser or inference by reviewer.
- `npm install --no-audit --no-fund` succeeded, removing three Task 4-only tooling
  packages without changing this branch's package/lockfile. Baseline `npm test`:
  **236/236** in eight files; lint exit **0**; build exit **0**, 400 modules,
  existing stale Browserslist warning. Own strict-port dev server **5191** returned
  HTTP **200** before feature code. Earlier 5176 server untouched.
- Implementer: Codex; served model ID unavailable. No new runtime dependency,
  new positive-pose inference, human recording, or browser image artifact.

## One next task

Task 5 Step 2: implemented four pure functions in `src/core/elbowAngles.ts`.
The 40 new synthetic-geometry cases all failed first against API stubs, then
passed. Source-pixel axis scaling, bilateral availability, zero/180 degrees,
unknown visibility, invalid/out-of-image/degenerate points, immutable raw input,
observation indices and actual times, bounded nearest sampling, independent gap
segments, and valid-neighbor navigation are covered. The UI is now wired as below.
Whole tests: **276/276** across nine files; lint exit **0**; build exit **0**,
400 modules and existing stale Browserslist warning. Real bench landmark/angle
accuracy remains unverified.

Task 5 is complete within its bounded scope; its final review/verification is recorded below. Next product increment: a separately scoped repetition/phase-timing design using this measurement/missing-data layer. Task 4 real bench acceptance remains open and independent. Do not silently activate legacy scores, invent biomechanical thresholds, or claim validated rep counts from synthetic checks.

Task 5 Step 3: `ElbowTimeline.tsx` now uses the real measurement helpers below
the existing video controls. It displays per-side values or unavailable reasons,
the selected raw observation/time, discontinuous SVG lines/singleton points,
and accessible previous/next measured-sample navigation through `VideoStage`'s
existing seek handler. No added listeners, animation loops, video/URL leases,
store state, or persistence. Invalid measurement metadata leaves replay usable.
HTML axis labels remain legible when the plot resizes to a narrow viewport.

Test-first UI run: **11 failed / 12 passed**, 23 cases across the panel/player;
new panel and integration cases all failed before implementation. Green: **23/23**
focused, whole **287/287** in ten files, lint exit **0**, build exit **0**,
403 modules and existing stale Browserslist warning. Supplied positive-pose
geometry is explicitly synthetic, not a MediaPipe or human bench result.

Task 4 acceptance remains open on its separate branch. The user cannot arrange footage and requested continued licensed-footage search; do not ask them to record again. Real bench identity, anatomy and positive synchronization remain unverified. Do not claim that geometry/component fixtures validate real bench measurements.

## Task 5 final review, browser verification and handoff (Step 4)

- Fresh read-only Codex reviewer inspected the committed core plus then-working
  panel/player diff against base `680201d`, scoped instructions, D-021, design,
  plan and surrounding engine guarantees. It found **no significant findings**
  and independently passed **63/63** core/panel/player tests. No reviewer edits,
  browser/server, inherited implementation conversation or further agents.
  Reviewer and implementer served model identifiers were unavailable.
- After review, visual QA moved axis labels from scaled SVG text to HTML so
  labels stay readable at narrow widths. No measurement/navigation behavior
  changed. Repeated whole tests **287/287** across ten files, lint exit **0**,
  build exit **0**, 403 modules, existing stale Browserslist warning.
- Real browser verification: installed Edge **156.0.4314.58**, real **GPU**
  inference on the internally generated black H.264 clip from Task 4 scratch,
  **120** sampled positions. The completed no-pose result displayed unavailable
  angle values and disabled sample navigation, followed playback and a paused
  seek to raw observation time **2.000 s**, remained within a **390x844** viewport,
  and disappeared on clip removal. No page error or unexpected external/write
  request observed; fonts were blocked. SDK remains pinned at **0.10.35**.
- Separate visual/navigation check: the actual component rendered supplied
  geometry in a conspicuously labeled **synthetic component preview, not model
  output**. The app's session state was never seeded. Previous/next callbacks,
  a missing-data break, **390x844** and **1280x900** layouts passed. Inspected
  screenshots are ignored scratch and contain no human recording or claimed
  positive inference. This does not prove bench landmarks/anatomy or overlay
  accuracy. The first preview harness failed because optimized ReactDOM exposed
  `createRoot` on its default export; corrected the harness, not product code.
  An explicit phone viewport was added to the preview-only rerun before claiming
  mobile-size verification.
- Programmatic browser QA reused Playwright **1.64.1** from the ignored clean
  Task 4 copy; no new dependency or private/paid service was introduced. Another
  provider may use its own equivalent tool; no scratch path is an app prerequisite.
- Own strict-port dev server **5191** was verified by command/process identity,
  stopped, and its port verified free. Earlier **5176** server untouched.
- Step 3 is committed/pushed at `d8f5b9d`. Step 4 records the reviewed feature
  and final verification, then D-019 fast-forwards/pushes `master` to the Task 5
  tip, retaining the branch. Task 4 stays unmerged/incomplete at `34538e4`.
  Check Git refs for the resulting tips rather than assuming an earlier hash.
- Unverified: real bench target-person identity and anatomical angle accuracy,
  positive-pose media synchronization, rotated sources, physical-phone behavior,
  and the 60 s processing budget. No repetition detection, technique findings,
  storage/backend or mobile packaging was added. The original M1 gate is open.

## Test-tool verification checkpoint

Verified on 2026-11-02 after the user confirmed the explanation of this step:

- `npm ls --depth=0`: exit **0**. Installed test tooling includes Vitest **4.1.12**, jsdom **29.1.1**, and `@types/node` **20.19.43**. Vitest's version command starts successfully on Node **20.20.2**.
- A direct jsdom smoke check creates an `HTMLVideoElement`: exit **0**. The first command attempt failed because of PowerShell argument quoting; piping the same JavaScript through standard input corrected the command. No application change was needed.
- Development server `http://127.0.0.1:5175/`: HTTP **200**, with the GymBro AI title present. This checks serving, not rendered playback or inference.
- `npm run build`: exit **0**, **396** modules transformed; the existing stale Browserslist-data warning remains.
- `npm run lint`: exit **1**, **30** parser errors. ESLint scans the generated backup snapshot as well as the working source, and the two configuration roots conflict. `.gitignore` does not exclude files from this ESLint configuration.
- Diagnostic `eslint . --ignore-pattern '.superpowers/**'`: exit **0**, no diagnostics. This isolates the failure to the generated backup scope without changing configuration or disabling rules. The ordinary lint command remains failing until its configuration is repaired.
- No `npm test` script, Vitest configuration, or application tests were added in this verification step. No test-suite, real-video, or model-accuracy result is claimed.

### Generated-backup lint exclusion repair

After the user confirmed this step's explanation, changed only `globalIgnores(['dist'])` to `globalIgnores(['dist', '.superpowers/**'])` in `eslint.config.js`. The backup remains present; no lint rules were disabled and no application source or dependency files changed in this repair.

- Before the edit, `npm run lint`: exit **1**, **30** parser errors from competing working-project and backup configuration roots.
- After the edit, ordinary `npm run lint`: exit **0**, no diagnostics. `git diff --check -- eslint.config.js` also passed.
- Direct checks using the root configuration confirm that backup source/configuration files are ignored and working `src/App.tsx` and `src/core/PoseEngine.ts` remain included.
- An initial default-API diagnostic reported that an explicitly targeted backup file was not ignored. Investigation confirmed that ESLint 10 discovers the backup's own preserved configuration for that explicit file. Root traversal and an explicitly selected root configuration correctly exclude the backup. This is a configuration-discovery distinction, not a failure of the ordinary project lint command.
- Fresh read-only review: **no significant findings**. The reviewer independently ran normal lint and verified **21** linted files, no snapshot files, zero errors/warnings. Effective configurations for all **14** application TypeScript files and `vite.config.ts` match the baseline, with **108** rules each; the existing `dist` exclusion remains effective.
- Build was not repeated for this ESLint-only change; the preceding build verification remains applicable to unchanged application source. No application test suite, real-video inference, or accuracy validation was performed.

## Test-harness setup handoff

- User confirmed the explanation before this bounded setup step. Added `test: "vitest run"` in `package.json` and created `vitest.config.ts`, merging existing Vite settings with `environment: "jsdom"` and `include: ["src/**/*.test.{ts,tsx}"]`. Updated README and root instructions to describe actual behavior and limitations.
- Dependencies were already installed and committed before this step. Comparison with the pre-test-tools lock snapshot found **zero** changed preexisting non-root locked package records and **65** added records. This setup did not change the lockfile or dependency versions.
- A temporary source smoke check verified normal test discovery, an `@/core/math` import, an HTML video element, metadata events, and a clock advanced from 9,999 to 10,000 ms. `npm test` with that temporary check: **1 test passed**, exit **0**. The check was removed afterward; it is not a retained application test or a real decoding test.
- Final `npm test`: exit **1**, `No test files found`, with the intended source glob. No empty-suite success flag was added. This confirms the runner starts and reports the missing suite honestly; it is not a passing application-test result.
- `npm run lint`: exit **0**. `npm run build`: exit **0**, **396** modules transformed; the existing Browserslist-data warning remains. Scoped whitespace checks passed.
- Fresh read-only review: **no significant findings**. The reviewer independently verified the empty-suite result, lint, resolved jsdom environment, retained alias/React plugins, source-only discovery, compatible installed engines/peers, and unchanged dependency specifications. It did not repeat the coordinator's build or temporary smoke run.
- No application source or production Vite configuration changes remain. No permanent behavior tests, bounded media helpers, real-video inference, or accuracy results were added. The build's unrelated configuration-type-check limitation remains.
- Marked only Task 1 Step 1 complete. Preexisting edits elsewhere in the implementation plan and the generated TypeScript cache were preserved. The plan currently contains preexisting stale bench-review wording and an omitted intended-lifter substep; use the accepted decisions/current specification as authority before the later fixture work rather than silently weakening acceptance.

## Initial metadata tests: partial test-first handoff

- After the user's understanding checkpoint, created `src/core/video.test.ts` with three tests: literal already-ready metadata (12.5 s, 1280x720), timeout at 10,000 ms while still pending at 9,999 ms, and cancellation of a pending wait before its deadline. Each case checks that no helper timeout remains afterward.
- Tests use real jsdom video elements with controlled read-only media properties where needed, fake time, literal expected outputs, and structured error assertions. Rejection checks are attached before time advances. Cancellation is checked while the clock stays below the timeout, rather than relying on timeout completion.
- Targeted `npm test -- src/core/video.test.ts` and whole `npm test`: exit **1**, unable to resolve `./video`, **zero assertions executed**. This records the planned missing-helper boundary only. No assertion failure-to-pass result has been established.
- `npm run build`: exit **1**, TypeScript **TS2307** at the same missing import. The current working tree does not have a passing build. `npm run lint`: exit **0**; `git diff --check` passed.
- Fresh read-only test-design review: **no significant findings within the three approved cases**. The reviewer independently reproduced the missing import and explicitly did not treat it as behavioral verification. This is a partial review, not completion of the media helpers or Task 1.
- No production helper, shared error implementation, engine change, dependency change, or real-video check was introduced. Updated root/README command notes to reflect the current failure rather than retaining a green-build claim. Plan Step 2 is still incomplete: additional metadata/event/error/cleanup and seek cases remain. Next action is the helper implementation after the user's explanation checkpoint.

## Initial metadata-helper implementation handoff

- After the user's checkpoint, implemented `readVideoMetadata` and its `VideoMetadata`/`MediaWaitOptions` interfaces in `src/core/video.ts`. It returns already-available valid details, or subscribes to metadata/duration/error events with one deadline and abort handling. All terminal paths share timer/listener cleanup. It does not decode a frame or enforce the later clip size/duration/dimension bounds.
- Created `src/core/processingErrors.ts` and shared processing stage/failure-kind types. `PoseEngine.ts` now imports and directly re-exports the shared error class, preserving the store's import and `instanceof` behavior. No engine processing logic changed; the app still uses its existing metadata path.
- Added event-driven completion/listener-release, pre-cancelled signal, and media-error tests to the original three cases. A temporary API-only implementation made the tests collect and exposed genuine failures. That first run also exposed unhandled promise/async-assertion rejections in the tests; changed test-only observation to attach both handlers immediately and assert the captured result. The clean run showed **six failing tests** before implementation; no stub remains.
- Targeted and whole `npm test` after implementation: exit **0**, **six tests passed**, no unhandled-rejection warnings. First lint reported one `prefer-const` error; reordered early rejection/resource setup and then reran the whole suite, lint, and build. Final `npm run lint`: exit **0**. Final `npm run build`: exit **0**, **397** modules transformed; the existing Browserslist warning remains.
- Development server was restarted from the renamed folder at `http://127.0.0.1:5176/` before implementation; HTTP **200** and GymBro AI title verified. It remains running. This does not establish rendered video playback or inference.
- Fresh read-only review: **no significant findings in the delivered scope**; reviewer independently ran the six tests, inspected cleanup/deadline behavior, and confirmed error-class compatibility and the absence of engine logic changes. It did not rerun lint/build or validate real decoding/inference.
- Remaining direct test gaps include invalid metadata, duration-change recovery, a deadline under repeated events, invalid timeout inputs, and listener cleanup on failure. Unusable metadata currently waits for usable values or the deadline; more specific invalid-data handling and unknown-duration probing are unfinished. Seeking, clip bounds, model lifecycle, engine/store integration, and real-video acceptance remain pending. Plan Steps 2/3 and overall Task 1 are not complete.

## Metadata edge-case handoff

- User confirmed this step's explanation before edits. Expanded `src/core/video.test.ts` from **6 to 28** cases covering incomplete duration recovery, invalid loaded dimensions/duration, an existing browser error, repeated events under one deadline, invalid timeout inputs, and video/signal listener cleanup after every implemented failure kind. Event spies delegate to real jsdom EventTarget methods.
- Before changing the helper, the final test-first run had **10 failures and 18 passes**: invalid loaded metadata remained pending instead of failing immediately, including its cleanup cases. Changed only `src/core/video.ts` production behavior: reject invalid loaded dimensions as `validation` and nonpositive/invalid duration as `no-duration`. NaN/positive Infinity remain temporarily unknown and can recover through `durationchange` without extending the original deadline.
- Final whole `npm test`: exit **0**, **28 tests passed**. `npm run lint`: exit **0**. `npm run build`: exit **0**, **397** modules transformed; existing Browserslist-data warning remains. `git diff --check` passed. Existing development server on `127.0.0.1:5176` returned HTTP **200** before changes.
- Fresh read-only review: **no significant findings in this bounded step**. Reviewer compared exact prior source/test snapshots and independently ran **28/28** targeted tests. It did not repeat lint/build or the recorded RED run. No packages, engine/store integration, or other production modules changed in this step.
- Tests use controlled browser properties/events; some deliberately malformed numeric values are synthetic validation inputs. They do not establish real video decoding or actual metadata timing across browsers. Explicit unknown-duration probing, seeking/frame readiness, full processing lifecycle, and real-video acceptance remain pending. Plan Steps 2/3 and Task 1 remain incomplete.

## Safe-seek helper handoff

- User confirmed the seeking explanation before edits. Added `seekToFrame(video, time, options): Promise<void>` in `src/core/video.ts`. The caller owns the video while waiting. New/in-progress seeks require completion, `seeking === false`, current-frame data, and positive finite dimensions. Same-position ready frames resolve immediately without assigning time; same-position frames awaiting data do not depend on another `seeked` event.
- Added **20** seek cases: zero/current position, delayed data, new and in-progress seeks, both completion/data orderings, zero-dimension timeout, pre-cancellation, abort/media-error/timeout/setter-throw cleanup, successful cleanup, existing media error, invalid target/timeout inputs, and preservation of the browser-reported resulting time. Listener spies use real EventTarget methods. A temporary API-only implementation produced **20 failures / 28 existing passes**; no stub remains.
- Final whole `npm test`: exit **0**, **48 tests passed**. `npm run lint`: exit **0**. `npm run build`: exit **0**, **397** modules transformed; existing Browserslist-data warning remains. Development HTTP `127.0.0.1:5176` returned **200** before edits.
- Fresh read-only review: **no significant findings in the scoped change**. Reviewer compared exact prior source/test snapshots and inspected the event ordering, validation, cleanup, and test contract. It did not rerun tests/lint/build or perform browser decoding. Metadata behavior and its 28 cases are unchanged by this step.
- No packages, engine/store code, UI, or other production modules changed in this step. These are simulated media-state tests, not real frame decoding/pose inference. Unknown-duration probing, processing bounds, detector lifecycle, integration, and permitted real-video acceptance remain unfinished; Task 1 is not complete.

## Bounded duration-recovery handoff

- User confirmed the duration-recovery explanation before edits. Unknown duration now triggers one far-end seek request after metadata is available. The helper snapshots the original position before mutation, reads only actual finite duration, and requests restoration before reporting success. It waits for restoration to finish but does not require decoded frame data at the metadata stage. Known-duration videos are not moved.
- Probe and restoration share the original metadata timer; no budget is restarted. On abort/error/timeout, listeners/timer are removed and restoration is requested best-effort without another wait. A failed restoration cannot replace the primary cancellation/timeout/error. The caller remains responsible for video teardown; failed/cancelled operations do not guarantee completed restoration or stop all browser decoding.
- Added **10** cases, including restoration from a nonzero position, one attempt despite repeated events, delayed metadata/probe/restore under the same deadline, both cancellation phases, setter/media failures, and synchronous notification handling. Test-first run: **9 failures / 49 passes** before implementation. Final whole `npm test`: exit **0**, **58 tests passed**. `npm run lint`: exit **0**. `npm run build`: exit **0**, **397** modules; existing Browserslist warning remains. Whitespace check passed. Development HTTP on `127.0.0.1:5176` returned **200** before edits.
- Fresh read-only review: **no significant findings** in this bounded change. Reviewer compared exact prior snapshots and independently ran **58/58** targeted tests. It did not repeat the RED run or lint/build. Safe-seek implementation is unchanged; no dependencies or other production modules changed in this step.
- Marked plan Steps 2/3 complete based on tested media helper behavior; overall Task 1 remains incomplete. Engine limits/init/processing tests and implementation, store integration, and permitted real-video acceptance remain. Controlled jsdom events do not demonstrate recovery/decoding across actual browsers or model accuracy.

## Pose-engine contract tests: RED handoff

- User confirmed the test-only step before edits. Created `src/core/PoseEngine.test.ts` with controlled public SDK initialization/detection and complete result-shaped synthetic observations. The media fixture dispatches real jsdom events; its delayed decoder timers are tracked separately from engine timers. Test teardown closes tracked engines only after assertions.
- Added **36** cases covering metadata bounds before runtime/model loading; accepted boundaries; zero-position readiness; one 60,000 ms budget including runtime load and GPU/CPU fallback; init failure, abort/explicit close and late model disposal/rejection; concurrent processing rejection; seek/total deadlines; cancellation; actual ordered unique media samples; detector clock sequencing; copied mutable SDK output; genuine no-pose and unknown visibility; off-image coordinates; malformed output; and detector/timer cleanup.
- Final whole command used the normal `npm test` script with JSON reporting: **94 total**, **65 passed**, **29 failed**, exit **1**. Breakdown: **58/58 media-helper cases pass**; engine **7/36 pass**, **29 fail**. Failures are assertions against missing engine behavior, not missing imports. The stored report/console log are generated scratch artifacts under `.superpowers/sdd/2026-11-02-video-landmarks/engine-contract-red.*`.
- `npm run lint`: exit **0**. `npm run build`: exit **0**, **397** modules transformed; existing Browserslist warning remains. The build includes static Tailwind scanning of source test files, so generated stylesheet contents can change without an application-source edit. Engine SHA-256 matches the exact pre-test snapshot: **no engine implementation change in this step**. No dependencies or other production modules changed.
- Fresh read-only test-design review found **no significant defects** in the initial 34-case suite. It identified nonblocking timer-leak/mixed-runtime-budget/explicit-close coverage gaps. Added those targeted checks and reran the whole suite, lint, and build. Resource assertions occur before cleanup; the slow-decoder case releases only fixture-owned events before checking engine timers. Reviewer inspected the original saved RED report/source but did not rerun commands or review these final two added cases separately.
- Marked plan Step 4 complete; Step 5 implementation and Step 6 observation behavior still need passing verification. Mocked responses verify coordination only, not actual model initialization, decoding, inference, or landmark accuracy. Some assertions after an earlier failing assertion have not yet executed; the green implementation run must exercise the complete contract before acceptance.

## Claude Code continuation handoff

- User requested portable documentation and continuation in Claude Code after
  reporting Codex usage limits; accepted as D-015. Prepared `HANDOFF.md` with the
  current 94-test baseline, scope, working-tree state, approval boundary, and exact
  next task. Prior checks are labeled historical; no runtime tests were repeated
  for documentation-only work.
- All **14 maintained project directories** now contain `AGENTS.md`, `README.md`,
  and `CLAUDE.md`. The short Claude files import adjacent shared rules with
  `@AGENTS.md`; rules are not copied into a separate policy. Existing local rules
  were preserved. Added Git ignore exceptions for the two new editor documents.
- Root guidance loads the compact handoff first, then relevant scope/context,
  rather than requiring the full historical record on every startup. Added folder
  explanations, a paste-ready Claude startup prompt, actual-provider review rules,
  and one-writer ownership guidance. Existing plan edits were preserved.
- Self-audit: directory/import coverage and **160 local link paths** passed;
  **44 source/config/runtime/test/original-brief files** retained SHA-256 hashes;
  whitespace checks passed. No application code, dependency, asset, engine test,
  or original brief changed. No commits, pushes, or account settings changed.
- Claude CLI was not on this PowerShell session's PATH. Actual Claude instruction
  loading, login/subscription routing, and execution were not verified; confirm
  loaded instructions with `/context` in the user's Claude Code interface. No
  Claude or additional Codex reviewer was launched for this documentation pass;
  the audit is a self-check, not cross-provider verification.

## Pose-engine contract implementation handoff (Task 1 Steps 5–7)

- Implemented by Claude Code (model Opus 5.5) on 2026-11-02, after the user
  approved the explained step ("lets just start with the development"). The user
  asked not to rerun anything first, so the RED baseline was **not re-observed in
  this session**; it rests on the earlier recorded run (94 total, 65 passed, 29
  failed, saved under `.superpowers/sdd/2026-11-02-video-landmarks/engine-contract-red.*`).
- Changed paths: new `src/core/processingLimits.ts`; rewritten `src/core/PoseEngine.ts`.
  Steps 5 and 6 were done together because both rewrite the same sampling loop.
  The old engine-local `seekTo`/`resolveDuration` were removed in favour of the
  `video.ts` helpers. No test, store, UI, type, or dependency file changed.
- Behavior and design are recorded in [ARCHITECTURE.md](ARCHITECTURE.md#pose-engine-lifecycle).
  Implementer choices that the reviewer should check:
  - `init(options)` prepares a detector that the next job adopts unused. No test
    covers it and nothing calls it; this is one reading of the plan's interface.
  - A pose must have exactly 33 landmarks; present-but-non-finite visibility is
    treated as malformed (`detect`); world landmarks absent while normalized
    landmarks are present become `null`.
  - An invalid reported media position is `video-load`/`seek`. External
    cancellation and `close()` report `aborted` without a stage; the total
    deadline reports `timeout`/`processing`.
  - Progress `processedFrames` counts visited sample positions, including skipped
    repeats, so it stays comparable with `estimatedTotalFrames`.
  - `coverage.meanVisibility` still reports 0 when no visibility is known
    (unchanged preexisting behavior).
- Interim app effect: each job loads the model again, and a clip added while one
  is processing fails with `busy`. Task 2 owns the store-side lifecycle.
- Checks run after implementation: `npm test -- src/core/PoseEngine.test.ts`
  **36/36 passed**; whole `npm test` **94/94 passed**, exit **0**; `npm run lint`
  exit **0**; `npm run build` exit **0**, **399** modules, existing Browserslist
  warning. Mocked SDK responses and simulated media verify coordination only;
  no real decoding, model initialization, inference, or accuracy was tested.
- Review: **not yet performed** (plan Step 8 is next). No fix has been made in
  response to a review.

## Repository structure fixes handoff

- After an audit of the layout requested by the user, Claude Code (Opus 5.5)
  applied the three fixes approved as [D-017](DECISIONS.md#d-017-repository-structure-fixes)
  on 2026-11-02. The audit found files where the plan places them, tests next to
  their code, and guidance in every authored directory; it found the problems below.
- `public/` guidance was being published: `vite build` had copied `AGENTS.md`,
  `CLAUDE.md`, and `README.md` into `dist/`, `dist/models/`, and `dist/wasm/`.
  Deleted those nine files from `public/` (three were tracked, six untracked) and
  moved their rules into the root `AGENTS.md` section "Static files in `public/`".
  Updated the two `src/assets` references. A fresh build now contains **0**
  Markdown files.
- Added `*.tsbuildinfo` to `.gitignore`; `git status --ignored` now reports
  `tsconfig.tsbuildinfo` as ignored. The file itself was left in place.
- Pinned `@mediapipe/tasks-vision` from `^0.10.21` to `0.10.35` in `package.json`
  and the lockfile's root entry; the installed and locked version was already
  0.10.35, so no package changed. `npm ls @mediapipe/tasks-vision` exit **0**.
  All six `public/wasm/` files are byte-identical to the package's `wasm/` folder.
- Documentation made provider-neutral and current per [D-016](DECISIONS.md#d-016-provider-neutral-documentation-first-continuity):
  root `AGENTS.md`, `README.md`, `WORKFLOW.md`, `ARCHITECTURE.md` (new repository
  layout and engine lifecycle sections), `DECISIONS.md`, this file, `HANDOFF.md`,
  the plan's progress checkboxes and README, and the `src/core` and `src/store` READMEs.
- Checks after these changes: `npm test` **94/94**, lint exit **0**, build exit
  **0** (399 modules). A scripted check found **43** Markdown files with **159**
  local links/anchors and **0** broken; **11** authored directories each have
  `AGENTS.md`, a plain-import `CLAUDE.md`, and `README.md`; `public/` has no
  Markdown. `git diff --check` passed. Deferred, not done: wiring `tsconfig.app.json`/`tsconfig.node.json`
  into the build, removing unreferenced template assets (`src/assets/react.svg`,
  `vite.svg`, `hero.png`; `public/favicon.svg`, `icons.svg`), and splitting `src/core/`.

## Engine review and fixes (Task 1 Step 8)

- Reviewer: a fresh-context Claude Code subagent (Opus 5.5), launched from the
  implementing session on 2026-11-03 with no access to that conversation; a
  same-provider review under D-016. Read-only; it ran `npm test` (94/94), lint
  (exit 0), build (exit 0, 399 modules) and 19 throwaway probe tests outside the
  repository (17 passed; the 2 failures were the reviewer's own wrong expectations).
- Verdict: **no significant findings** (nothing Critical, High, or Medium). Five
  Low findings, all evaluated by the implementer (Claude Code, Opus 5.5) and fixed
  after the user confirmed the explanation:
  - L1: custom limits and the `init()` timeout were unvalidated; a `NaN` duration
    limit accepted any length, and `NaN`/`Infinity` budgets fired at once. Fixed:
    `validateLimits` and an `init()` timeout check reject them with `validation`
    before any work or timer starts.
  - L2: `init()` was untested, and its `busy` message ("Another video is already
    being processed.") was wrong while only warm-up ran. Fixed: message now "The
    pose engine is busy with another operation; wait for it to finish."; `init()`
    tests added. Overlapping `init()` calls stay rejected, now documented.
  - L3: docs said `PoseFrame.time` is "never the requested time"; after an exact
    seek it usually equals the target. Reworded in ARCHITECTURE and the code comment.
  - L4: the 100 MiB bound was described as enforced; nothing reads `maxFileBytes`
    yet. Reworded in ARCHITECTURE and `processingLimits.ts`; Task 2 adds the check.
  - L5: MediaPipe 0.10.35 replaces absent coordinates/visibility with 0 (verified
    in `vision_bundle.mjs`), so "missing visibility stays missing" cannot occur with
    the real library and visibility 0 is ambiguous. Documented in ARCHITECTURE; the
    affected tests were already labelled fault-tolerance cases.
- The reviewer also named an undocumented combined case: removing a processing
  clip and choosing another gets `busy` for up to the old job's remaining budget.
  Now in ARCHITECTURE and HANDOFF; Task 2 owns the fix.
- Added 19 regression tests to `PoseEngine.test.ts` (36 -> 55): invalid limits (7),
  back-to-back jobs with a fresh detector and restarted clock, `init()` (5),
  metadata timeout/media-error/invalid-duration without model work (3), a rejected
  runtime load, `close()` during a seek, and the total deadline during a long model
  start. The behavior already existed except L1, so these are not test-first
  results. Mutation check: with `validateLimits` disabled, 4 of the 7 limit cases
  fail; the other 3 are also caught by later checks (metadata bounds, sampling
  rate, `video.ts` timeout validation). The file was restored byte-for-byte.
- Checks after the fixes: `npm test` **113/113**, exit **0**; lint exit **0**;
  build exit **0**, 399 modules, 0 Markdown files in `dist/`.
- Unverified concerns carried into Task 4's real-browser checks (none is shown by mocks):
  - U1: a 60 s clip at 30 samples/s is 1,800 seek+detect cycles; with up to 70 s
    of metadata and model start inside the 300 s total, about 130–166 ms remain per
    cycle. Exact H.264 seeks on the CPU delegate may exceed that, failing the whole
    job. Time a ~60 s 1080p clip on GPU and on forced CPU; revise a budget only
    with that evidence (D-013).
  - U2: right after `seeked` with `readyState >= 2`, some browser/decoder
    combinations expose the previous frame, so landmarks could belong to an earlier
    image. Compare with `requestVideoFrameCallback` or a frame-counter clip.
  - U3: each detector re-runs the MediaPipe loader (new `<script>`, new
    WebAssembly module); `close()` only closes the graph. Run 10+ jobs in Edge and
    watch memory, WebGL-context warnings, and start-up time.
  - U4: repeated reported positions are skipped without trace; a mostly
    unsampled clip still succeeds. Whether to report it is undecided.
  - U5: a duration that shrinks mid-job fails as `validation`/`seek`, which Task 2
    might present as an input-rule message.
  - U6: the first sample does not seek; a browser that stays at metadata-only
    readiness would time out after 10 s. Relevant to the phone prototype.
- Instruction loading: the reviewer observed that its session carried the root
  `AGENTS.md` text from the start of the implementing session, not the later
  on-disk version. Instructions load when a session starts; a new session reads
  the current file.

## Fixture candidate research

Done on 2026-11-03 by Claude Code (Opus 5.5) from Wikimedia Commons pages, its
API, and cover images only. No video was downloaded, converted, or processed.
`ffmpeg` is not installed, so no frames beyond each cover image were inspected;
Commons ignored requests for frames at other times.

| Commons file | License | Facts | Cover-image observation |
| --- | --- | --- | --- |
| `Bench_press_-_exercise_demonstration_video.webm` (FitnessScape; from YouTube "Half Rack Workout") | CC BY 3.0 | 7.1 s, 1280x720, VP9 WebM, no audio, 389,315 bytes, Commons SHA-1 `619a8ca8c5ad851bb6b7d1775f8babefd478e623` | Oblique view from near the foot end, not a side view; large "BENCH PRESS" title overlay. Upper body and bar visible. |
| `Goldenberg_bench_press_world_record_156kg_2020.webm` | CC BY-SA 4.0 | 78.2 s, 1280x720 (over the 60 s limit) | Low oblique view from near the head end; loaders/spotters in frame. |
| `2025_Skelton_Gym_Powerlifting_Competition_(977548).webm` | Public domain | 60.06 s, 1920x1080 (just over the limit) | Interview frame; bench content unknown. |
| `Half_rack_resistance_exercise_workout.webm` (FitnessScape full video) | CC BY 3.0 | 173.5 s, 1280x720 | Title card; content unknown. |

Commons' MP4-family derivative is MPEG-4 Part 2 in QuickTime (`360p.mpeg4.mov`),
not H.264 MP4, so it does not meet the fixture format. Options for the user:
record a short consenting side-view clip kept outside Git through
`GYMBRO_E2E_VIDEO` (recommended; on iPhone choose "Most Compatible" for H.264),
use a stock clip whose license permits this use (kept outside Git unless
redistribution is allowed), and/or install `ffmpeg` to inspect, trim, and convert
candidates.

## Task 2 part 1: selection check (Steps 1–2)

- Implemented by Claude Code (Opus 5.5) on 2026-11-03 after the user approved the
  Task 2 explanation and confirmed starting this part.
- Changed paths: new `src/core/clipPolicy.ts` and `src/core/clipPolicy.test.ts`.
  No store, component, engine, or dependency file changed.
- `validateSelection(files, limits = M1_LIMITS)` returns `null` for exactly one
  non-empty file whose name ends in `.mp4` (any letter case) and whose size is at
  most `maxFileBytes`; otherwise a `SelectionIssue` with code `file-count`,
  `empty`, `format`, or `size`, checked in that order. The MIME type is never a
  reason to accept or reject. An invalid `maxFileBytes` (`NaN`, 0, negative,
  `Infinity`) throws `RangeError`, because `size > NaN` would accept any size; this
  case was added beyond the plan's list after review finding L1. `busy` is reserved
  for the store.
- Test-first: 22 cases ran against a temporary accept-everything placeholder;
  **16 failed** on their assertions and the 6 acceptance cases passed. After the
  implementation: `npm test -- src/core/clipPolicy.test.ts` **22/22**; whole
  `npm test` **135/135**, exit **0**; lint exit **0**; build exit **0**, 399
  modules; `git diff --check` passed.
- Not yet true: neither `ClipDropzone` nor the store calls `validateSelection`, so
  the running app still accepts any `video/*` file of any size. Plan Step 2's "both
  the component and store use this gate" is completed by Steps 4 and 6. Review of
  this code happens with the rest of Task 2 at Step 8.

## Task 2 part 2: store job ownership (Steps 3–5)

- Implemented by Claude Code (Opus 5.5) on 2026-11-03 after the user confirmed
  starting this part.
- Changed paths: rewritten `src/store/useSessionStore.ts`; new
  `src/store/useSessionStore.test.ts`; `src/types/index.ts` (`ClipStatus` gains
  `no-pose`, `Clip` gains optional `errorKind`); `src/core/PoseEngine.ts`
  (`getPoseEngine` singleton removed after confirming no other consumer);
  `src/App.tsx` and `src/components/VideoStage.tsx` (wiring only, below).
- Store design is recorded in [ARCHITECTURE.md](ARCHITECTURE.md#session-ownership).
  Implementer choices for the Step 8 reviewer:
  - A loaded clip in any status blocks admission (`busy`, "Remove the current clip
    before choosing another."); the user removes it to choose again. This follows
    the plan's one-clip rule and Task 4's "admission disabled while loaded".
  - The job object itself is the operation token (identity comparison).
  - `createSessionStore(deps)` is exported so tests get fresh ownership state and
    can supply the video element, URL functions, and (in one test) a fake engine.
    `useSessionStore` is the app's single instance with browser defaults.
  - The hidden decoder keeps the old store's `preload`, `muted`, `playsInline`,
    and `crossOrigin` settings; the legacy `waitForMetadata` is gone.
- Wiring outside the store, kept minimal and marked interim where Step 6 will
  change it: App always uses bench press (the "Choose your lift" step is no longer
  rendered because `setExercise` no longer exists), calls `startClip`, and shows a
  rejected selection's message in a `role="alert"` paragraph. `VideoStage` takes a
  required `retainMedia` prop, leases the URL in an effect, sets the video source
  there instead of through the `src` prop (so a StrictMode remount re-attaches it),
  pauses and detaches on cleanup, and shows a short no-pose message.
- Test-first: the 12 store tests first failed with `createSessionStore is not a
  function` (a missing-API failure, not assertion-level evidence of the old store's
  defects). After implementation: `npm test -- src/store/useSessionStore.test.ts`
  **12/12**; whole `npm test` **147/147**, exit **0**, with no jsdom
  "not implemented" or unhandled-rejection messages; `npm run lint` exit **0**
  after replacing two unused mock parameter names; `npm run build` exit **0**,
  399 modules; `git diff --check` passed.
- Not done: no manual browser check of the rewired app yet (plan Step 7, after
  part 3). `VideoStage`'s lease/source effect has no component test (its tests
  are Task 3). The dropzone still offers an angle selector and accepts any
  `video/*`; the copy still overclaims (part 3).

## Task 2 part 3: bench-only interface (Step 6)

- Implemented by Claude Code (Opus 5.5) on 2026-11-03 after the user confirmed
  starting this part.
- Changed paths: new `src/components/ClipDropzone.test.tsx`; rewritten
  `src/components/ClipDropzone.tsx`; `src/App.tsx`; `src/components/VideoStage.tsx`.
- `ClipDropzone` now takes `onSelect(file): SelectionIssue | null` and `disabled`.
  It runs `validateSelection` on the chosen or dropped files (so a multi-file drop
  is rejected instead of silently using one), hands exactly one file to
  `onSelect`, and shows any rejection, including the store's `busy`, in a
  `role="alert"` named "Video not accepted" through `aria-labelledby`. The camera
  selector is gone; `accept` is `.mp4,video/mp4`. A visible "Choose video" button
  replaces the old click-anywhere label, because the old hidden input could not
  be reached by keyboard. Drops are always `preventDefault`ed so the browser never
  opens a dropped file, even while disabled. The limits text is derived from
  `M1_LIMITS`. framer-motion was dropped from this component.
- App: header subtitle is now the tagline "Your second set of eyes."; the header
  chip says "On-device processing" (narrowed from "100% on-device", since the page
  loads web fonts); the hero describes pose-landmark estimation in sampled frames
  and states that the app does not count reps, track the bar, or judge technique;
  Bench Press and Side view labels; a recording guide (side-on steady camera,
  shoulders/elbows/wrists in frame, bar path in frame for the user's own review,
  one lifter, adequate light, landmarks are estimates and not a form judgment).
  The dropzone is disabled while a clip is loaded or `processingState` is not
  `idle`. The remove button's accessible name says it cancels while processing.
  The legacy `EXERCISES`/`ANGLES` taglines and descriptions are not shown.
- VideoStage: a failure covers the video with a kind-specific title
  (`role="alert"`) and "Remove the clip to try another."; a no-pose result shows a
  non-covering notice (`role="status"`) with recording advice and "not a
  judgment of your form", and playback controls stay enabled so the clip can be
  replayed. The overlay still renders only for `ready`.
- Test-first: the 9 dropzone tests first failed against the old component for
  behavioral reasons (it called the absent `onAdd`, had no labelled drop area,
  rendered three `aria-pressed` angle buttons, and had no picker button). After
  the change: **9/9**; whole `npm test` **156/156**, exit **0**, with no `act`
  warnings or unhandled errors; lint exit **0**; build exit **0**, 399 modules.
- Not done: the App copy and VideoStage changes have no automated tests (component
  tests for VideoStage are Task 3); nothing has been checked in a real browser
  yet (Step 7). Coverage badges still say `fps` and color-grade the rate (Task 3).

## Task 2 Step 7: verification and real-browser check

- Done by Claude Code (Opus 5.5) on 2026-11-03, after committing and pushing Task 2
  Steps 1–6 (`008a088`). Automated: whole `npm test` **156/156**, exit **0**;
  lint exit **0**; build exit **0**, 399 modules.
- Real browser: a Chromium-based browser reporting `Chrome/156` on Windows, driven
  through the Playwright MCP plugin, against `npm run dev -- --host 127.0.0.1
  --port 5177 --strictPort`. Correction found during Step 8: stopping the
  background task ended only the `npm` wrapper; the `vite.js` process kept
  listening on 5177 until it was identified and stopped after the review fixes.
  Observed:
  - The page shows the tagline, Bench Press / Side view, the recording guide, the
    labelled drop area, and a "Choose video" button; no exercise or angle choices.
  - A `.mov` chosen through the button: alert "Video not accepted — Choose an .mp4
    video…"; no clip created.
  - A two-file drop (real `DragEvent` with a `DataTransfer`): alert "Choose only one
    video at a time."; drop default prevented; no clip created.
  - A 4,096-byte random file named `.mp4`: admitted, then the error panel "The video
    could not be read / The browser could not load this video. / Remove the clip to
    try another."; playback controls and "Choose video" disabled.
  - Remove: clip and video gone, dropzone enabled again, and `fetch` of the clip's
    former `blob:` URL failed, confirming revocation. Choosing the junk file again
    was admitted and failed the same way (remove/reselect flow).
  - A synthetic H.264 MP4 recorded in the page with `MediaRecorder`
    (`video/mp4;codecs=avc1.42E01E`, 640x360, 3.002 s, 8,125 bytes, moving shapes,
    no person), delivered by drop: real decoding, the real MediaPipe runtime and
    model on the **GPU** delegate (WebGL 2), 91 retained samples at 30/s, result
    **no-pose** with the notice, no overlay canvas, enabled controls, and real
    playback (reached 0.71 s). MediaPipe logged "Graph finished closing
    successfully" and destroyed its WebGL context after the job, which is evidence
    for review concern U3 that the per-job GPU context is released. Console
    timestamps put detection at about 9 s for 91 samples (roughly 100 ms per sample
    at 640x360 on GPU); one rough observation on one machine, not a benchmark.
  - Network: all 41 requests were `GET` to the dev server or Google Fonts; no
    request carried the video anywhere.
  - Console: only the default `/favicon.ico` 404 (no icon is linked), MediaPipe's
    own info/warning lines, and one error caused by the revocation check itself.
- Found and fixed during the check: `index.html`'s title ("AI Barbell Form
  Analysis") and description (squat/deadlift, multiple angles, "100% private")
  still overclaimed; now "GymBro AI — Your second set of eyes." and an honest
  bench/side-view description. Added `.playwright-mcp/` (the browser tool's output
  folder inside the project) to `.gitignore`.
- Tool notes: the Playwright plugin only uploads files from inside the project, so
  test inputs were copied into the ignored `.playwright-mcp/` folder. An early
  refused upload left stacked file-chooser dialogs that closed the page twice; a
  clean retry and an idle test showed this was the tool, not the app.
- Not verified: any bench-press footage, overlay alignment, landmark quality, the
  CPU delegate, portrait video, phone browsers, or a 60 s clip's timing (U1).

## Task 2 review and fixes (Step 8)

- Reviewer: a fresh-context Claude Code subagent (Opus 5.5), launched from the
  implementing session on 2026-11-03 with no access to its conversation; a
  same-provider review under D-016. Read-only. It ran `npm test` (156/156), lint
  (exit 0), and build (exit 0), and drove eight jobs in a real Chromium browser on
  its own dev server (port 5178, stopped afterwards) with synthetic no-person
  H.264 clips: removal after completion (`cancelling` 321 ms, then `idle`, URL
  revoked), during detection (15 ms), and 22 ms after admission (about 790 ms; the
  orphaned MediaPipe graph closed and destroyed its WebGL context, then the
  replacement completed). Network: only `GET`s; no request carried the video.
  A process commit (`2ca2dac`, documents only) landed during the review.
- Verdict: **no significant findings** (nothing Critical, High, or Medium).
  Findings, all evaluated by the implementer (Claude Code, Opus 5.5) and fixed
  after the user confirmed the explanation:
  - L1: keyboard focus fell to `<body>` when the removed clip's section unmounted.
    Fixed: the remove button moves focus to the "Add your bench press video"
    heading (`tabIndex={-1}`).
  - L2: during release the dropzone said "Remove the current clip" with no clip
    left. Fixed: optional `disabledMessage` prop; App passes "Releasing the
    previous clip…" while `cancelling` with no clips. Tested.
  - L3: file drops outside the drop area were not claimed, so the browser could
    open the file and unload the app. Fixed: while mounted, the dropzone claims
    `dragover`/`drop` events carrying files anywhere on the window; other drags
    are untouched; the listeners are removed on unmount. Tested.
  - L4: `engineDelegate` stayed set after removal and its comment claimed a UI
    consumer. Fixed: `removeClip` clears it; comment corrected. Tested.
  - D1–D3: ARCHITECTURE said removal clears the screen "at once" (the exit
    animation keeps the player and its lease for about 0.3 s, which delays
    admission) and that drops were "always" claimed; HANDOFF still said the app was
    never checked in a browser. All corrected, plus the ARCHITECTURE date line and
    the store README's test description.
- Also changed on the reviewer's observations: removed the unsourced "at about
  bench height" advice; overlay subtitle says "during playback" instead of "synced
  to playback" (unverified until Tasks 3–4); the processing overlay says
  "Preparing…" instead of "Loading model…" while metadata is still read; the store
  creates the engine before the URL and creates the hidden video inside the `try`,
  so an unexpected throw cannot strand a URL or leave the job `processing`.
- Tests added: two dropzone cases (disabled message; page-wide file-drag claim,
  ignoring non-file drags and released on unmount) and store assertions (delegate
  cleared on removal; one `createFromOptions` call per admitted clip). Mutation
  check: removing the page-level `drop` listener fails 1 dropzone test; keeping the
  delegate on removal fails 1 store test; both files were restored byte-for-byte.
- Checks after the fixes: `npm test` **158/158**, exit **0**; lint exit **0**;
  build exit **0**, 399 modules. Real browser (Chromium `Chrome/156`, dev server on
  5177): after "Remove clip" focus moved to the heading, the dropzone read
  "Releasing the previous clip…" 60 ms later and "Drop an MP4 video here" with
  "Choose video" enabled 1.5 s later. That server turned out to be the Step 7
  `vite.js` process still running (see the correction in the Step 7 section); it
  served the current files, and it was stopped afterwards with port 5177 confirmed
  free. A server on 5176 from an earlier session was left running.
- Queued for Task 3 (VideoStage controls, now reachable for no-pose clips): the
  scrubber has no accessible name; speed buttons show the selection by color only
  (no `aria-pressed`); coverage badges say `fps` and color-grade the rate;
  `NoPoseNotice` is inserted already filled, which some screen readers do not
  announce.
- Unverified, carried to Task 4 or the phone prototype: an orphaned model start
  can overlap the replacement's start on slower devices (two WebGL contexts);
  screen-reader announcements; real drops onto the page (synthetic events cannot
  trigger the browser's default action); `cancelling` lasting while a tab is
  hidden. The reviewer once saw two file-chooser dialogs open after an Enter
  press; it did not reproduce under instrumentation and is attributed to the tool
  unless it reproduces manually.

## Task 3 calculation helpers (Steps 1–2)

- Implemented by Codex on 2026-11-03 after the user confirmed the three calculation
  responsibilities. Exact served model identifier was not exposed. Started from
  clean `feat/task3-overlay-playback` at `03185f5` (also the reviewed Tasks 1–2 base).
- Added only `src/components/poseDisplay.ts` and `poseDisplay.test.ts` as production/
  test source. API-only placeholders gave **56 failing tests** before implementation;
  all 56 now pass. No placeholder remains. No dependencies or existing component
  behavior changed. Updated affected instructions, READMEs, architecture, handoff,
  and plan progress.
- Sampling preserves exact missing observations, uses only adjacent detected
  neighbors within two target intervals, and holds endpoints for at most one.
  Output records actual sample time or requested interpolation time, copies point
  objects, and never mutates stored observations. Visibility is interpolated only
  when both endpoint values are known/in range; otherwise it stays unknown.
- Drawing eligibility requires finite image-bound x/y and known visibility at the
  supplied floor. The configured floor remains 0.3 when wired later, a heuristic.
  Centered contain geometry uses CSS pixels, handles letterboxing and fractional
  layout, and leaves DPR scaling to the canvas step.
- A named four-machine-epsilon, timestamp-scaled allowance handles subtraction
  roundoff at timing boundaries; it does not add a sampling interval or bridge
  missing poses. Tests just 1 microsecond beyond the limit still hide the gap.
- Verification: whole `npm test` **214/214**, lint exit **0**, build exit **0**
  (399 modules; existing Browserslist warning); zero Markdown files in `dist`.
  Own dev server on `127.0.0.1:5179` returned HTTP **200** with GymBro AI title
  before implementation, then was stopped; the port was verified free. The older
  `5176` server was not stopped.
- Fresh read-only Codex review: **no significant findings**. Reviewer inspected
  the scoped implementation/spec and independently ran **56/56** helper tests.
  Its model identifier was unavailable; it did not repeat full-suite/lint/build
  checks or browser rendering. No cross-provider review is claimed.
- Task 3 remains incomplete. The new helpers are not yet used by the existing
  overlay/player, so sampling/drawing/playback defects there remain open until
  Steps 3–4. No real-media alignment, bench-press accuracy, or mobile claim follows
  from these pure tests. Commit Steps 1–2 together under D-019; do not merge the
  unfinished feature to `master`.

## Task 3 component tests and wiring (Steps 3–4)

- Implemented by Codex on 2026-11-03 after the user answered the teaching
  checkpoint. Exact served model identifier is unavailable. Source scope is
  `SkeletonOverlay.tsx`, `VideoStage.tsx`, and their two new component test files;
  no dependencies, engine/store behavior, or production debug controls changed.
- Test-first run: **22 tests, 20 failed / 2 passed** against the old components.
  Failures exposed parent-box projection, missing-data carry-forward, continuous
  paused RAF, stale seek/restart/source state, missing control semantics, rejected
  play promises, no-pose live-region replacement, and ambiguous badges. The RED
  run also exposed the old unhandled play rejections; GREEN has none.
- Overlay now calls the tested pure helpers at actual media time. It positions
  its canvas over the video element, projects centered contain content in CSS
  pixels, and applies DPR once to the backing store/transform. Unknown or invalid
  visibility and off-image points are hidden, without changing raw observations.
  Missing samples, large gaps, seeking and not-ready media clear existing marks.
  Media/layout events redraw paused frames; only playback owns a recurring RAF.
  Unmount/effect replacement releases RAF, ResizeObserver, and listeners.
- Player listens to seek completion and real playback events, resets state for a
  replacement source, uses finite browser/processing duration, exposes the seek
  control's name and selected speed, and catches rejected play/restart attempts.
  Request identity and attachment guards prevent late errors from older media.
  Restart updates its time immediately even if play fails. StrictMode tests show
  the source detached and media paused before releasing the store URL lease.
- Task 2's queued controls/badges/live-region issues are addressed: sampling is
  explicitly a target, sampled detection uses neutral text/styling, and an empty
  status region exists before a no-pose result populates it. Actual screen-reader
  announcements remain unverified; no claim is made for initially completed clips.
- Plan adaptation: removal belongs to App, not VideoStage. Component checks cover
  player unmount/lease cleanup instead of adding a fake removal control. Existing
  App removal/focus checks remain historical Task 2 evidence; Task 4 checks them
  again through actual browser controls.
- Verification: focused **22/22**, whole **236/236**, lint exit **0** with no
  warnings, build exit **0**, 400 modules (existing stale Browserslist warning).
  The first full build caught missing `this` annotations in test doubles; those
  were corrected. An effect-cleanup lint warning was resolved by invalidating old
  playback requests on setup and guarding attachment on cleanup.
- Own dev server `127.0.0.1:5179` returned HTTP **200** before feature edits.
  After checks, verified its Vite command/process identity, stopped it, and
  confirmed the port free. Earlier `5176` server left alone. No real browser
  rendering, bench footage, new inference, or phone check was run in this step.
- Fresh whole-Task-3 read-only Codex review returned **no significant findings**.
  Steps 3–4 form one green commit under D-019; record final verification and
  review handoff in their own step commits before merging Task 3.

## Task 3 final verification (Step 5)

- Steps 3–4 are committed and pushed as `62486db`. On that committed source,
  repeated required checks: `npm test` **236/236** in eight files; lint exit **0**,
  no warnings; build exit **0**, 400 modules and the existing Browserslist warning.
  Controlled tests verify RAF/observer/media listener and URL-lease cleanup.
- `git diff --check` passes; build output contains no Markdown. This is a
  verification/documentation step with no further application changes. Fresh
  review handoff is next; actual browser/bench-press acceptance remains Task 4.

## Task 3 fresh review and handoff (Step 6)

- Fresh context, read-only Codex review of the whole Task 3 change against base
  `03185f5`, the current specification (M1-05/M1-06), and the plan. The reviewer
  saw committed helpers plus the then-uncommitted component diff, tests, scoped
  rules, surrounding App controls, and ownership references. No implementation
  conversation was inherited. Its exact served model identifier was unavailable.
- Result: **no significant findings**. The reviewer independently ran helper,
  overlay, and player suites: **78/78** across three files, exit **0**; scoped
  whitespace check passed. It did not repeat full-suite/lint/build, use a browser,
  edit files, or spawn other agents. No second-provider review is claimed.
- No review fix or deferred code finding remains. The coordinator's full checks
  are recorded above. Simulated DOM/canvas tests do not prove actual rendering,
  monitor/DPR transitions, screen-reader announcements, media presentation timing,
  bench-lifter inference, or anatomical accuracy; Task 4 owns that acceptance.
- Updated shared instructions, root/components/planning READMEs, architecture,
  status, compact handoff, and plan progress. Task 3 is complete; D-019 calls for
  pushing this final step and fast-forwarding/pushing `master`, retaining the
  feature branch. Verify Git refs rather than treating an earlier hash as current.
- Next: Task 4 fixture gate after its understanding checkpoint. The user has no
  personal recording; previously inspected public candidates did not meet side
  view. Missing footage blocks real-video acceptance, and must remain explicit.

## Planning handoff

- User authorization: [D-012](DECISIONS.md#d-012-draft-the-first-milestone-implementation-plan).
- Created a four-task plan with exact file boundaries, producer/consumer interfaces, failing-test cycles, failure cases, commands, and a map covering M1-01 through M1-12. Added local guidance to both new authored planning directories.
- Self-reviewed requirement coverage, interface consistency, the five review-focus classes, and plan proportion. This is a planning self-review, not another Goldfish specification verdict or a code review.
- Inspected npm compatibility metadata for the proposed test tools and found an installed Edge executable. No dependencies were installed, browser launched, fixture obtained, or application files changed in this step.
- Runtime tests were not repeated for a documentation-only plan. The preceding lint/build results remain historical baseline evidence, not proof of the proposed features.
- Handoff checks passed: **14** maintained directories have guidance, **23** Markdown files have valid local links/anchors, and the plan has **4** tasks with all **29** steps unchecked. Dependency files and unrelated application source are preserved; no proposed feature file was created. The existing one-line source cleanup remains the last application-code change.
