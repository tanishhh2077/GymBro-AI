# Android emulator smoke suite

Developer evidence from the real debug APK and its Capacitor WebView. This is
separate from `npm test` and `npm run test:browser`; it opens no preview server.

## Prerequisites and run

Use the lockfile installation (`npm ci`) and Node 22 per process. Set
`ANDROID_HOME` to the existing SDK, `ANDROID_AVD_HOME` to the test AVD directory,
and `JAVA_HOME` to JDK 21 in that terminal. Do not change global Node/SDK settings.
The SDK must already have platform/build-tools 36 and the Google APIs x86_64
Android 36 system image. The installed command-line tools must be under `latest`.

```powershell
node -v
node --test tests/android/adb-filter.test.mjs tests/android/native-ui.test.mjs tests/android/share-evidence.test.mjs tests/android/native-appearance.test.mjs
npm run test:android
```

If Playwright's pinned Android driver is missing, report it and obtain approval
before `npx --no-install playwright install android`. No extra npm package is
needed. The runner creates `GymBro_Codex` (pixel_8) if absent, builds with
`mobile:sync` and `assembleDebug`, starts only port 5556 with no snapshot save,
installs the APK, and clears **only that AVD's synthetic GymBro app data**.
It stops that emulator on completion. Existing other devices are never probed by
Playwright: an inventory filter rejects other transports before discovery.

For iteration on an APK already built from the intended source:

```powershell
npm run test:android -- --skip-build
```

For a focused native appearance check on the intended debug APK:

```powershell
npm run test:android -- --skip-build --only-appearance
```

This runs real cases 1 and 6, marks 2–5 `not-run`, and exits 2 when the selected
cases pass. It uses SwiftShader for appearance rendering; the full inference
suite retains host graphics. It still installs the pinned native driver and
clears only the owned AVD's synthetic app data. It supplies no model, picker,
workout-persistence or export evidence.

The owned emulator boots with 4 virtual CPUs and the AVD's animations turned
off. With 1 CPU, System UI and system-server "Application Not Responding"
dialogs covered the app during appearance sampling. Before any scenario, the
suite waits until no such dialog has been focused for 3 reads in a row,
pressing Wait on each one it sees.

`--attach` accepts only an already-running `GymBro_Codex` on emulator-5556 and
still stops it afterwards. Occupied targets are otherwise refused. Never attach
to the user's emulator. Keep the dedicated AVD synthetic-only. The picker browses
Downloads and selects the exact fixture name. The real selected File is checked against the
fixed fixture's name/hash before accepting inference evidence.

## Evidence and limits

Timestamped JSON, one screenshot per scenario, share screenshots/intents and
emulator logs go under ignored `test-results/android-smoke/`. Read `report.json`,
including warnings and per-scenario failures; a file request alone does not prove
model initialization. The suite waits for actual no-person inference, checks the
local model/WASM responses, and blocks/reports remote HTTP requests after WebView
attachment using DevTools routes and genuine window fetch/XHR observation, with
ResourceTiming as supporting evidence. Window wrappers last until reload or
force-stop and are reinstalled on app relaunch; the inference check precedes the
appearance-only reload diagnostic. Builds disable optional account configuration; no human media or real
workout records are used. This is app/WebView request evidence, not an OS-wide
network capture. Initial native startup errors are also checked through logcat.

The six cases cover startup, local inference initialization, the real native
picker/no-person outcome, two UI-created sets surviving force-stop, native export
handoffs, and appearance relaunch. The runner waits for the native chooser window
to receive focus before capturing and cancelling it; no recipient is
selected. Export proof is a new nonempty cache file plus a native share intent.
"Save all files" must raise exactly one chooser whose heading reads "Sharing 2
files" (labels JSON and marks CSV; `dumpsys` hides the inner intent's URIs),
show the closed-sheet status after Back, and keep the marks unsaved so leaving
still asks to discard (checked in-page with confirm answered "no").
Pose export is **partial coverage**: the approved black fixture has no pose data,
so the app intentionally hides its pose export button. This suite does not fake a
pose to make that path pass. Labels and marks describe synthetic time marks only.

The appearance case separately records immediate-force-stop durability, then
tests backgrounding for two seconds followed by force-stop/relaunch. A failure of
the immediate diagnostic remains visible even if normal relaunch passes.
It also checks Light, the current resolved System theme, and Dark after relaunch:
app-window icon flags plus raw screenshot samples of both native bar backgrounds
must agree with the resolved theme. At least 20 pixels with 3:1 contrast must also
appear in each fixed clock/icons and gesture-pill region, so requested flags
alone cannot pass while System UI still draws the wrong color. Those regions are
specific to the dedicated Pixel 8 portrait display; another resolution fails.
Dumps and Light/Dark screenshots are retained.
The SDK 36 reader recognizes `apr` and its omitted-zero representation only in a
complete app window attributes block; unknown/incomplete output fails.
System UI ANRs are recovered only when their dialog has focus; Android retains
hidden error windows. Detection and successful native Wait taps are separate warnings.
The owned emulator uses one virtual CPU, host graphics and disabled Vulkan;
software-rendered exploration exited during inference. Repeated WebGL warnings
are recorded even when the empty-fixture check completes.
The pinned Playwright Android protocol drops the driver-side timeout; a bounded
native-control helper retries only missing/stale selector lookups while UI draws.
It does not retry app assertions or unrelated driver errors.

Exit codes: `0` complete coverage, `1` assertion/setup/cleanup failure, `2` no
assertion failures but an explicit coverage gap. In particular, the approved
no-person fixture cannot give full pose-export coverage, so do not report exit 2
as an all-pass result.

An emulator cannot validate a phone camera, movement accuracy, real phone speed,
heat, battery consumption, iOS, recipient access after sharing, or a store release.
Force-stop persistence is narrower than power-loss/crash durability.
