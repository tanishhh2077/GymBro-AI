# Workout storage: safety copy and per-workout records (proposal)

Status: **option A accepted and built (D-070, 2026-11-28); option B not
decided.** Written 2026-11-28 after a data-loss audit of the whole save,
restore, sync and delete path. The built version differs from the sketch
below in two ways, both chosen after review: two alternating files replace
"temporary file then rename" (the plugin's rename-over-existing behavior on
iOS was unconfirmed), and the page's `visibilitychange` event replaces the
`nativeLifecycle` hook for the background write. It also adds a hold file so
an undecided offer survives restarts, and never overwrites an unreadable
copy file without the person's choice.

## The two problems

**1. The whole library can disappear at once (higher risk).** Every workout,
routine, goal, body log entry and note is one record in the web view's
IndexedDB database (IndexedDB is the browser's built-in database; the app's
web code runs inside a web view, a browser engine embedded in the native app).
Browser engines may delete an origin's stored data as a whole when the device
runs low on space. WebKit, the engine inside the iPhone app, evicts the least
recently used origin first and spares an origin only while a page is open or
when its storage is in "persistent mode"
([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)).
No source found states whether an app's own web view is exempt. Branch
`fix/storage-safety` now requests persistent mode and shows the device's
answer on the Backup screen, but the device may refuse, and the only other
protection is a manual backup file. If eviction happens, every record is gone
and the app opens as a fresh install.

**2. Saving gets slower as history grows (lower risk).** Each save rewrites
the whole library record. After the 2026-11-27 work, logging one set with
1000 saved workouts takes about 92 ms in desktop Chromium (165 ms before), and
the cost still grows with history. 1000 workouts is the D-069 cap, about five
years at four workouts a week. Phone timing is not measured; a phone may be
several times slower, so a five-year library could reach a few hundred
milliseconds per logged set. That is noticeable but does not lose data.

## Options

| Option | Fixes eviction | Fixes slow saves | Size of change |
| --- | --- | --- | --- |
| A. Native safety copy | Yes | No | Small to medium |
| B. Per-workout IndexedDB records | No | Yes | Medium to large |
| C. Native SQLite database plugin | Yes | Yes | Large |
| D. Keep current storage, rely on backups | No | No | None |

### A. Native safety copy (recommended first)

After saves, the app also writes the library as a file in the app's private
native storage, which the phone does not clean up under storage pressure:
`Directory.Library` in `@capacitor/filesystem`. On iOS that is the app's
Library folder (included in iCloud device backup, not shown in Files, not
purged). On Android it is the app's private files folder (removed only on
uninstall or "Clear storage").

- **Format:** the existing backup file format (`gymbro-ai-workout-backup`
  version 1). Restoring therefore reuses the existing validated, additive
  restore with its preview. No new data format.
- **When:** after a successful save, coalesced so at most one write runs at a
  time and a burst of logged sets produces one write a few seconds after the
  last set, plus one write when the app moves to the background (the existing
  `nativeLifecycle` hook). The file is written to a temporary name and then
  renamed over the previous copy, so a crash mid-write leaves the old copy.
- **Recovery:** when the app opens with an empty library (revision 0, no
  active workout, no history) and a safety copy with records exists, Home
  offers "Restore from this phone's safety copy" through the normal restore
  preview. Never silent: the user sees what will be added.
- **Accounts:** one file per library (guest, or each signed-in account),
  named by a hash of the library name so no email appears in a file name.
- **Browser builds:** none (browser runs are developer checks only).
- **Limits:** it does not protect against deleting the app (the copy is
  deleted with it). iCloud device backup carries it to a restored phone. A
  write costs serializing the library (up to 4 MiB at the cap) and passing it
  across the native bridge; it must be measured on the iPhone, and it runs off
  the logging path so it never delays a set save.

### B. Per-workout IndexedDB records

Split the one record into one record per completed workout plus one small
"meta" record (revision, active workout, routines, goals, body log, notes).
Logging a set then writes only the meta record. A database version upgrade
(1 to 2) copies the old record into the new layout inside the single upgrade
transaction, which either completes fully or leaves version 1 untouched.

Keep unchanged: the global revision and its conflict check (checked on the meta
record inside the same read-write transaction), validation on load, the D-069
size limit (measured on the assembled document), backup, CSV and sync formats
(they assemble the same `WorkoutData` document), guest/account database names,
and the separate sync baseline record.

Costs and risks:
- Downgrade breaks: an older app build cannot open a version 2 database and
  would report it unreadable. A sideloaded older build is realistic here.
- Every code path that reads or writes the record moves to the new layout;
  the repository, its tests and the large-library fixtures all change.
- The benefit is unmeasured on a phone. It is worth doing only if the iPhone
  shows slow set logging with a large library.

### C. Native SQLite database

A community SQLite plugin would solve both problems, but it adds a native
dependency to review and maintain, a migration from IndexedDB, a separate
developer-browser path, and native code that cannot be tested on this Windows
PC except through the Android emulator. Not recommended now.

### D. Keep the current storage

Simplest, and safe against everything except eviction and phone-side slowness.
It leaves the total-loss risk to the user's backup habit.

## Recommendation

1. Merge `fix/storage-safety` (persistent-mode request and rescue file).
2. On the iPhone, check what the Backup screen reports for storage
   protection, and time logging a set with a large synthetic library.
3. Accept and build option A. It closes the total-loss risk without a new
   format, reusing the backup format and restore preview.
4. Decide on option B only after the iPhone timing. If logging stays under
   roughly 200 ms at the cap, keep the single record.

## Verification each option needs

- A: unit tests with a faked filesystem (coalescing, temp-then-rename, failure
  leaves the old copy, account file names without emails); a test that an
  empty library with a copy offers restore and a non-empty one does not;
  Android emulator check that the file survives an app restart; iPhone check.
  Independent review (storage and restore behavior).
- B: upgrade tests from every legacy schema (versions 1 to 6) and from a
  library at the D-069 cap; fault injection during the upgrade transaction;
  before/after benchmark (`src/store/workoutSave.bench.ts`); the existing
  browser suite; independent review.

## Questions for the user

1. Accept option A (native safety copy) for implementation?
2. Wait for iPhone timing before deciding option B?
