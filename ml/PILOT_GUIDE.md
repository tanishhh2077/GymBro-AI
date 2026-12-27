# Pilot guide: record, label and score your own sets

This guide is the labeling rubric `draft-exercise-reps-0` (the default the app
fills in) and the recording plan for the pilot. A pilot is a small first round
of real recordings. It shows where the repetition detectors fail on your own
phone videos before anyone spends weeks collecting more.

> Since 2026-12-27 **Label reps** is in development builds only (D-082), so the
> packaged phone app no longer shows it. The phone steps below need such a build;
> on a computer, `npm run dev` has it.

The pilot measures two things:

- how often each detector counts a set correctly, per exercise;
- how well two people agree when they label the same video. People never
  agree perfectly, and every disagreement is uncertainty in the reference
  itself, so this agreement limits how precisely the detectors' accuracy
  can be known.

Nothing here is a validated accuracy claim. The camera advice below is
unvalidated; the pilot is how it gets tested.

## Words used here

- **Repetition (rep):** one full movement cycle. It runs from the rest
  position, through the turnaround, and back to the rest position.
- **Rest position:** where each repetition starts and ends, for example
  standing tall in a squat.
- **Turnaround:** the moment the movement reverses, for example the lowest
  point of a squat. In the app this is the **Bottom** button, even when the
  turnaround is at the top (a pull-up's turnaround is chin over the bar).
- **Blind labeling:** labeling with the app's skeleton overlay and chart
  hidden. The overlay is the model's own output. A label copied from it
  cannot grade the model, because it would agree by construction.
- **Pose trace:** the per-frame body landmark positions the app computes on
  the phone. It contains no video pixels, but it still describes a person's
  body and movement, so treat it as personal data.

## Privacy and consent

- Film yourself first. Use the consent reference `self` for your own videos.
- Film another person only after they agree to be filmed for this test. Write
  down a consent reference such as `consent-2026-11-21-a`, the date and what
  they agreed to. Keep that note outside the repository. Never type real
  names into the app; use nicknames for annotators.
- Videos stay on your phones. For a second person to label a video on their
  own phone, copy it to them by cable, AirDrop (iPhone to iPhone) or Nearby
  Share (Android to Android). A second person can also label on your iPhone
  with their own annotator nickname. The app saves only the small files
  listed below, and only when you tap Save.
- Move the saved files to the PC. GymBro AI itself uploads nothing:
  - **iPhone and a Windows PC (recommended):** save into **On My iPhone >
    GymBro AI** in the share sheet's "Save to Files". Connect the iPhone to
    the PC with a cable, open Apple's free **Apple Devices** app (Microsoft
    Store), choose **Files > GymBro AI**, select the files and click
    **Save**. AirDrop does not reach Windows. This is expected to work but
    has not yet been tried on a device; the first iPhone check below tests
    it. If GymBro AI is missing from On My iPhone, open the app once more
    and look again.
  - **Then delete the files from the GymBro AI folder on the iPhone.** iOS
    includes that folder in iCloud Backup when iCloud Backup is on, which it
    is for most iPhones, so files left there can reach Apple's servers.
    Alternatively, turn off iCloud Backup for GymBro AI in Settings > [your
    name] > iCloud > Manage Account Storage > Backups > [this iPhone]
    ([Apple Support](https://support.apple.com/en-us/108922)).
  - **Optional:** a local-network transfer app that you install on both
    devices, such as LocalSend, copies over your own Wi-Fi without a cloud
    service. It is not required.
  - A cloud drive or email uploads the files to a company's servers; that
    is your decision to make, not a default.
- Keep the files in a folder **outside every checkout of this repository**,
  for example `D:\Programming\summer 2026 projects\gymbro-private-data\pilot\`.
  The ignored `ml/private/` folder also works. The scoring command refuses
  non-synthetic files anywhere else inside the repository.

## First check on your iPhone (10 minutes)

The app has been tested in a desktop browser and an Android emulator, but
not yet on an iPhone. Before filming round one, use one short video of
yourself and check these seven things. If one fails, write down what you saw
and stop; it is cheaper to fix now than after 60 videos.

1. **Camera:** in Analysis, choose a file and pick **Take Video**. The
   camera should open after a permission message that says videos are not
   uploaded. The app must not close.
2. **Same video, same ID:** pick the same video once from **Photos** and
   once from **Files**, open **Label reps** each time and compare the
   Recording ID. If the two differ, Photos most likely re-encoded or
   converted the copy; pick pilot videos from Files from then on.
3. **ID fills in:** the Recording ID field should fill in by itself with a
   `vid-` code. If it stays empty, type an ID yourself, and say so when you
   report back.
4. **Saving:** label a few reps, press **Save all files** and choose **Save
   to Files > On My iPhone > GymBro AI**. Check that both files arrive in
   the Files app. Then press it again and close the share sheet without
   choosing anything; the panel should say "Share sheet closed; the files
   may not have been saved."
5. **Copying to the PC:** in the GymBro AI folder, also make a subfolder
   such as `annotator-b` holding one copy of a file. Connect the iPhone by
   cable, open Apple Devices on the PC, choose **Files > GymBro AI** and
   save the files to the PC. Note whether the subfolder can be copied too.
   Then delete the copied files from the GymBro AI folder on the iPhone.
6. **Processing:** process a video of just under 60 seconds, the longest
   clip the app accepts. Note roughly how long
   it takes and whether the skeleton overlay appears afterwards.
7. **Switching apps:** while labeling, switch to another app for 30 seconds
   and come back. Note whether your marks are still there. Marks live only
   on the screen until you save them, so always save before switching apps.

## How many videos

One video holds one set. The pilot runs in two rounds:

1. **Round one, to find what breaks:** pick 6 exercises you actually train.
   Record 10 sets of each (60 videos). You label all 60; a second person
   also labels 10 of them.
2. **Round two, to decide:** for the exercises that looked promising, reach
   30 videos each, with a second person labeling at least 10 per exercise.

Expect the numbers to stay uncertain. Each accuracy comes with a 95% range,
a span that the true rate is likely to fall in given how few videos there
are:

| Videos of one exercise, all counted right | 95% range starts at |
|---|---|
| 10 | 72% |
| 30 | 89% |
| 100 | 96% |
| 381 | 99% |

So a claim of 99% needs about 381 videos of that one exercise with none
counted wrong. The pilot cannot show that. It shows which exercises are worth
that effort.

Vary the sets within each exercise: different days, light and heavy weight,
slow and fast reps, 4 to 15 reps per set, and more than one person if you can.
Ten nearly identical sets measure one situation ten times.

## Filming

- Use the camera view in the table below. A **side** view means the phone
  looks at your side, roughly at right angles to the direction you face. A
  **front** view means the phone faces you.
- Put the phone on a stand at about hip or chest height, about 2 to 4 metres
  away, and keep it still.
- Keep your whole body in the frame for the whole set, including hands, feet
  and the weight. Keep other people out of the frame where you can; the pose
  model may follow them instead of you.
- Start recording before the first rep and stop after you rack or put down
  the weight.
- For exercises done one side at a time (dumbbell row, lunge, alternating
  curls), do all reps of a video on one side, with that side facing the
  phone. The detector follows one side of the body.

## Labeling each video

Do this in the app's Analysis screen. Each annotator labels on their own
phone without seeing the other person's marks.

1. **Pick the exercise**, then pick the video. The exercise is saved with
   the marks; without it the scoring command needs a separate table (see
   below).
2. While the video is still processing, press **Label reps** under the
   video. The skeleton overlay and angle chart then stay hidden when
   processing ends, and the panel **Label reps for the accuracy study**
   opens. If you saw the overlay or chart anyway, or reveal it, or close the
   panel (which shows it again), the labels are model-assisted, and the
   scoring command will not use them to grade the detectors.
3. Fill in the details:
   - **Recording ID:** the same text on every phone for the same video
     (letters, digits, dots, dashes and underscores only). Files are matched
     by this ID. The app fills it from the video file itself, for example
     `vid-3f9a1c0b7e2d`, so an exact copy of the video gets the same ID on
     every phone without typing. Copy videos by cable, AirDrop or Nearby
     Share, which keep the file unchanged; a messaging app that re-encodes
     the video changes the ID, and an iPhone may re-export a video picked
     from Photos, which changes it too. If the IDs on two phones differ,
     type the same one on both. You can also replace it with your own, for example
     `back-squat-20261121-01`.
   - **Annotator:** your nickname, the same in every video.
   - **Consent reference:** `self`, or the reference you wrote down. Type
     the same text on every phone for the same video.
   - **Rubric version:** leave `draft-exercise-reps-0`.
   - Tick **I have not seen anyone else's labels** only if that is true.
   - **Did you see the pose overlay, angle chart or squat count before
     labeling?**
     Answer honestly. "Yes" saves the labels as model-assisted.
4. Scrub through the video and mark, for every repetition, using the table
   below:
   - **Rep start:** the moment you leave the rest position.
   - **Bottom:** the turnaround, or **Bottom not visible** if you cannot see
     it.
   - **Rep end:** back at the rest position. When reps follow without a
     pause, the end of one rep and the start of the next can be the same
     moment.
5. Mark **Can't label from here** and **Can label again** around any stretch
   you cannot judge: the body out of frame, a person walking in front, or a
   failed rep that never returns to the rest position. Add a short note such
   as `failed rep` or `out of frame`.
6. Press **Save all files**. One share sheet opens with the labels
   (`<id>.annotation.json`) and the marks (`<id>.marks.csv`); choose
   "Save to Files > On My iPhone > GymBro AI" (iPhone) or a folder
   (Android). On **one phone only** per
   video, tick **Include pose data (save it on one phone only)** first, so
   the same share sheet also holds the pose trace (`<id>.pose-trace.json`):
   each phone's pose estimate differs slightly, and the scoring command
   refuses a video with two different pose traces rather than guess which
   one to use. If you close the share sheet without saving, the app says
   "Share sheet closed; the files may not have been saved." and keeps your
   marks. The separate Save buttons still save one
   file at a time.

Count a repetition only when it starts at the rest position, reaches the
turnaround and returns. Do not count setup movements, unracking or re-racking.

## Rep definitions per exercise

The camera column repeats the app's unvalidated filming advice. "Main joint"
is the joint the detector watches.

| Exercise | ID | Camera | Main joint | Rest position (rep start and end) | Turnaround (the Bottom button) | Watch out for |
|---|---|---|---|---|---|---|
| Bench press | `bench-press` | side | elbow | arms straight, bar above the shoulders | bar at or near the chest | plates hide the far arm; film the near side at bench height |
| Incline bench press | `incline-bench-press` | side | elbow | arms straight, bar above the shoulders | bar at the upper chest | same as bench press |
| Dumbbell bench press | `dumbbell-bench-press` | side | elbow | arms straight | dumbbells lowest | |
| Machine chest press | `machine-chest-press` | side | elbow | arms extended | handles closest to the chest | the machine frame may hide the elbow |
| Push-up | `push-up` | side | elbow | arms straight, body in a plank | chest lowest | |
| Chest fly | `chest-fly` | front | shoulder | arms open wide | hands meet in front of the chest | use a cable or machine fly facing the phone |
| Pull-up or chin-up | `pull-up` | front | elbow | hanging, arms straight | chin highest | |
| Lat pulldown | `lat-pulldown` | front | elbow | arms straight up | bar lowest, at the upper chest | the machine may hide the elbows |
| Barbell row | `barbell-row` | side | elbow | arms hanging straight | bar highest, near the torso | |
| Seated cable row | `seated-cable-row` | side | elbow | arms straight forward | handle at the torso | |
| Dumbbell row | `dumbbell-row` | side | elbow | working arm hanging straight | dumbbell highest | one arm per video, working side toward the phone |
| Deadlift | `deadlift` | side | hip | bar on the floor | standing tall, hips locked out | a rep that never leaves the floor is not a rep |
| Overhead press | `overhead-press` | side | elbow | bar at the shoulders | arms locked overhead | |
| Dumbbell shoulder press | `dumbbell-shoulder-press` | front | elbow | dumbbells at the shoulders | arms straight overhead | |
| Lateral raise | `lateral-raise` | front | shoulder | arms at the sides | arms highest | |
| Face pull | `face-pull` | side | elbow | arms straight toward the cable | rope at the face | |
| Biceps curl | `biceps-curl` | side | elbow | arms straight down | weight highest | both arms together, or one arm per video |
| Hammer curl | `hammer-curl` | side | elbow | arms straight down | weight highest | both arms together, or one arm per video |
| Triceps pushdown | `triceps-pushdown` | side | elbow | elbows bent, handle at chest height | arms straight down | |
| Overhead triceps extension | `overhead-triceps-extension` | side | elbow | weight behind the head, elbows bent | arms straight overhead | |
| Dip | `dip` | side | elbow | arms straight at the top | body lowest | |
| Back squat | `back-squat` | side | knee | standing tall | hips lowest | |
| Leg press | `leg-press` | side | knee | legs extended | sled lowest, knees most bent | the machine may hide the knee |
| Lunge | `lunge` | side | knee | standing tall | lowest point of the step | one leg per video, that leg toward the phone |
| Romanian deadlift | `romanian-deadlift` | side | hip | standing tall | bar lowest, hips furthest back | |
| Leg extension | `leg-extension` | side | knee | knees bent | legs straight | the machine may hide the knee |
| Leg curl | `leg-curl` | side | knee | legs straight | heels closest to the body | the machine may hide the knee |
| Hip thrust | `hip-thrust` | side | hip | hips low | hips highest, body flat | |
| Calf raise | `calf-raise` | side | ankle | heels down | heels highest | the movement is small; keep the feet large in the frame |
| Sit-up or crunch | `sit-up` | side | hip | lying back | torso highest | |
| Hanging leg raise | `hanging-leg-raise` | side | hip | hanging straight | legs highest | |

## Checking progress while you record

While the rounds are under way, check what you have so far without scoring
anything (copy the files to the pilot folder as described under Scoring):

```text
.venv/Scripts/python -m gymbro_ml pilot-progress --in <pilot folder>
```

It prints, per exercise, how many usable videos there are against the round
one and round two targets, how many a second person labeled independently,
how many were labeled only with the model visible, and which videos are left
out and why. It runs no detector and shows no accuracy. Seeing early scores
could lead you, without meaning to, to film the remaining sets in ways that
suit the detector, which would make the final result look better than it
is. Add `--out
<folder>` to also save the table as `pilot-progress.md`.

## Scoring

Copy each phone's saved files into its own subfolder of the pilot folder, for
example `pilot\phone-a\` and `pilot\phone-b\`. When two people label on the
same iPhone, their label files have the same names, so each person saves
into their own folder inside GymBro AI (for example `annotator-b`) and you
copy each folder to its own subfolder on the PC. If the first iPhone check
shows that Apple Devices cannot copy subfolders, copy the first person's
files to the PC and delete them from the iPhone before the second person
saves, then copy the second person's files into another PC subfolder.
File names may repeat across
subfolders; the command reads the recording ID, annotator and exercise from
inside the files. Then, from `ml/` (setup in `README.md`):

```text
.venv/Scripts/python -m gymbro_ml pilot --in <pilot folder> --out <results folder> --reference-annotator <your nickname>
```

- `--reference-annotator` names whose labels grade the detectors when a video
  has labels from several people. The other people's labels are compared
  with the reference to measure agreement.
- `--exercises table.csv` supplies exercises for videos saved without one.
  The file has the header `recording_id,exercise` and one row per video. A
  table that contradicts a marks CSV is an error, not an override.
- `--checkpoint <file>` also scores a saved network. A network trained on
  unlicensed research data stays a private test tool.
- Write results outside the repository too, or under the ignored `ml/runs/`.

The command writes `pilot-summary.md` (tables to read) and
`pilot-report.json` (every number, per video). It leaves out any video whose
files do not fit together and says why. Typical reasons are a missing
trace, no exercise, two phones disagreeing about the exercise, labels made
with the model visible, two different pose traces, or labels of a different
length than the video (which usually means two different videos got the same
recording ID). Fix the files and run it again; the command does not change
your files.

## Reading the result

- **Count within 1:** the share of videos whose counted reps are at most one
  away from the reference. The repetition-counting literature reports this.
- **Exact count:** the share counted exactly right. This is what a lifter
  notices.
- **Count error:** the average of |counted − reference| / reference.
- **Rep-end F1:** whether each counted rep ends within 0.5 s of a labeled rep
  end, combining missed and extra reps into one number between 0 and 1.
- **Turnaround timing:** on reps whose ends matched, how far the detector's
  turnaround lies from your Bottom mark, in seconds (median, the value 90% of
  reps stay within, and the share within 0.25 s and 0.5 s). Reps marked
  **Bottom not visible** are skipped and counted. Compare it with the same
  table between two annotators: a detector cannot be judged more precise than
  people agree. A method that gives no turnaround shows "Not provided".
- **Unavailable:** videos where the detector declined to count, for example
  because the main joint was hidden most of the time. They count as zero
  reps.
- **Agreement between annotators:** the same measures between two people.
  If two people disagree on 1 of 10 videos, the reference itself is wrong
  about that often, so differences between detectors smaller than that are
  not meaningful on these videos.
