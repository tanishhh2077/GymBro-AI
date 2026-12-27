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
node --test tests/android/*.test.mjs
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

For a focused check of the native back key and number-field input:

```powershell
npm run test:android -- --skip-build --only-input
```

This runs real cases 1 and 7, marks 2–6 `not-run`, and exits 2 when the selected
cases pass. It pushes no fixture and supplies no model, picker, export or
appearance evidence.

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

On a clean guest install, D-070's two safety-copy slots and hold file do not
exist yet. Capacitor's debug bridge logs these handled read rejections as errors.
The runner records them in `expectedMissingSafetyCopies` only when the structured
error code and exact guest file path match. Every flattened native object-error
line must have a verified payload; other startup errors still fail. Permission,
write, unrelated-file and unreadable-copy failures are not exempted.

The seven cases cover startup, local inference initialization, the real native
picker/no-person outcome, two UI-created sets surviving force-stop, native export
handoffs, appearance relaunch, and the native back key with number-field input.
The runner waits for the native chooser window
to receive focus before capturing and cancelling it; no recipient is
selected. Export proof is a new nonempty cache file plus a native share intent.
"Save all files" must raise exactly one chooser whose heading reads "Sharing 2
files" (labels JSON and marks CSV; `dumpsys` hides the inner intent's URIs),
show the closed-sheet status after Back, and keep the marks unsaved so leaving
still asks to discard (checked in-page with confirm answered "no").
It repeats Save all with Settings covering the open chooser, verifies the app's
activity reached STOPPED, then returns without choosing a recipient. This
interrupted result must also show the uncertain-save notice and retain the
unsaved-marks guard. No setting is changed by opening Settings.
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
Appearance also deliberately leaves the WebView mirror at Light while native
storage holds Dark, then samples every animation frame through a page reload.
Every sampled theme must already use Dark, with a dark computed background once
React content appears. Frame JSON, a screenshot and a screen recording are
retained. This checks page first paint, not the Android launch splash.
The appearance case also renders an empty transparent document after Light,
resolved System and Dark, waits for two frames, and samples the native viewport.
This exposes a WebView backing color that opaque page CSS would otherwise hide.
The app URL is restored even if the pixel assertion fails.
The SDK 36 reader recognizes `apr` and its omitted-zero representation only in a
complete app window attributes block; unknown/incomplete output fails.
System UI ANRs are recovered only when their dialog has focus; Android retains
hidden error windows. Detection and successful native Wait taps are separate warnings.
The full suite runs the owned emulator with 4 virtual CPUs, host graphics and
Vulkan disabled (`--only-appearance` uses SwiftShader instead, as above);
software-rendered exploration exited during inference. Repeated WebGL warnings
are recorded even when the empty-fixture check completes.
The pinned Playwright Android protocol drops the driver-side timeout; a bounded
native-control helper retries only missing/stale selector lookups while UI draws.
It does not retry app assertions or unrelated driver errors.

Case 7 sends the real `KEYCODE_BACK`. Back must close the Settings sheet (focus
returns to the Settings button) and the intro reopened from Settings (focus goes to
the Workout heading). The case waits for the sheet's close animation first: a back
pressed during it lets the closing sheet move focus to Settings about 100 ms after
the intro closes. With nothing open, back is an open product decision; the case
records whether the app stayed in front and does not assert it. On API 36 it
stayed resumed in the same process. `adb shell input text "22,5"` then reaches the
Workout weight field (Android number class with the decimal flag) as key events.
The WebView raises `beforeinput` insertText "," with no `input` event, the field
reads 225, and the dropped-character warning must refuse Log set. Deleting with
`KEYCODE_DEL` must withdraw the warning, and "22.5" must save.
The case then clears the field and sends DevTools `Input.insertText` "22,5"
through a CDP (Chrome DevTools Protocol) session on the same WebView page. The
field must see one `beforeinput` insertText "22,5" and read 225; the warning must
appear, Log set must be refused, and no 225 kg set may exist. Inserting "22.5"
the same way over the whole selected value must clear the warning and save one
more 22.5 kg set. Last, the case clears the field and composes "22,5" as an IME
(a keyboard that composes text before committing it) would, with DevTools
`Input.imeSetComposition` and then `Input.insertText` to commit. The field must
see a `compositionend` carrying "22,5" and read 225, the warning must appear, Log
set must be refused, and no 225 kg set may exist. Composing "22.5" over the whole
selected value must clear the warning and save one more 22.5 kg set. The event
logs, composition events included, are kept in the report.
Manual checks on the same build found that Gboard's numeric pad has comma, point
and minus keys and no suggestion strip, so it has no clipboard chip. Its comma key
behaved like `input text`, and long-press Paste reported `insertFromPaste`; the
guard refused both. In a text field, the Gboard clipboard chip committed "22,5"
as `insertText` with no paste event. DevTools `Input.insertText` commits whole
text the same way. Before the guard checked several inserted characters as a
paste, that insertion produced 225 in the weight field with an `input` event, no
warning, and Log set saved 225 kg; the suite now checks that path with DevTools.
No real keyboard path into a number field was found on this emulator, so the
suite has no real-keyboard whole-text case.

Exit codes: `0` complete coverage, `1` assertion/setup/cleanup failure, `2` no
assertion failures but an explicit coverage gap. In particular, the approved
no-person fixture cannot give full pose-export coverage, so do not report exit 2
as an all-pass result.

An emulator cannot validate a phone camera, movement accuracy, real phone speed,
heat, battery consumption, iOS, recipient access after sharing, or a store release.
Force-stop persistence is narrower than power-loss/crash durability.

## WebGL warning investigation (2026-11-26)

On source baseline `0210bb3`, the warning is reproduced in the MediaPipe GPU
path on the emulator's graphics stack. It is **non-fatal for the synthetic
empty fixture**, but its effect on real-person landmark estimates is unknown.
No production workaround, CPU-only default, dependency or runtime change was
made: empty output alone cannot establish that GPU results are correct.

Environment: MediaPipe Tasks Vision 0.10.35, Android 16/API 36,
WebView 133.0.6943.137, emulator 37.3.10.0, host graphics with Vulkan disabled,
NVIDIA GeForce RTX 4070 Laptop GPU through the Android Emulator OpenGL ES
Translator (NVIDIA 610.62). This is narrower than physical Android evidence.

The exact native diagnostic was:

```text
[ERROR:gles2_cmd_decoder.cc(7315)] [.WebGL-<context>]GL ERROR
:GL_INVALID_OPERATION : glFramebufferTexture2D: <- error from previous GL command
```

An ignored diagnostic copy of the smoke runner wrapped canvas `getContext`
and WebGL entrypoints, recording context identity, first-call stacks and call
counts while forwarding the original arguments/results. It added no
`getError()` calls, changed no model output and used only the SHA-checked
first-party black video. After ordinary app inference, it imported the exact
installed SDK source through a temporary local Blob URL and called the SDK
directly on the selected video, bypassing `PoseEngine` and the overlay:

| Run | Context | Result | Native warning evidence |
| --- | --- | --- | --- |
| App GPU inference | First vendor WebGL2 context | Completed, no pose | Repeated diagnostic above |
| Direct SDK GPU, three calls | Fresh second context | Three empty pose results | Five native errors, duplicated later in the console |
| Direct SDK GPU again, three calls | Fresh third context | Three empty pose results | Five native errors, duplicated later in the console |
| Direct SDK CPU, three calls | Fresh fourth context | Three empty pose results | No new-context errors observed |

All four context-creation stacks originate in MediaPipe's `OffscreenCanvas`
runtime: `Object.createContext` at `vision_wasm_internal.js:5083`, then
`_emscripten_webgl_do_create_context` at line 5242 and WASM. The corresponding
framebuffer call stack enters `_emscripten_glFramebufferTexture2D` at line
6482 and WASM (`wasm-function[2113]` on GPU). The CPU path also creates a
WebGL2 context and uses framebuffer operations; selecting CPU does not remove
all WebGL use.

The [app overlay](../../src/components/SkeletonOverlay.tsx) requests only a
2D context; it made no context request in this no-person run. The
[engine](../../src/core/PoseEngine.ts) closes its detector in `finally`.
The runtime logged successful graph closure and WebGL-context destruction
after the app run and each direct SDK run. Distinct JavaScript context
identities and distinct native GPU-warning context IDs reproduce the issue
without reusing an app canvas or detector. Delayed console copies of GPU
errors arrived after closure and during the next run; their native context
IDs still identify the preceding GPU run, not a new CPU error.

This isolates the observed warning to the vendor GPU/emulator graphics path,
not the app's overlay or reuse of an earlier context. It does **not** identify
the original failing driver command: Chromium's
[error-state implementation](https://chromium.googlesource.com/chromium/src/+/e2b55cc55202bd9e34e991931deaeb059fb01f23/gpu/command_buffer/service/error_state.cc)
uses this message when copying an already pending GL error. The printed
`glFramebufferTexture2D` name alone cannot identify which earlier operation
failed, or distinguish a MediaPipe defect from a WebView/emulator/driver
interaction. Real-person landmark correctness and physical-device behavior
remain unverified; do not suppress the warning or describe it as harmless.

Diagnostic artifacts are ignored under
`test-results/android-smoke/2026-11-27T01-13-50-492Z/`: `webgl-app-probe.json`,
`webgl-probe.json`, `webgl-probe-runtime.txt` and `native-runtime.txt`.
The temporary probe is not a maintained acceptance command. Use the ordinary
suite for regression checks; it continues recording this warning explicitly.

The uninstrumented `npm run test:android -- --skip-build` run on the locally
built APK is recorded in `2026-11-27T01-16-43-718Z/`: cases 1/2/3/4/6 passed,
case 5 was partial because no pose trace exists, exit 2, and the owned emulator
was stopped. The same WebGL warning recurred. Baseline checks passed: 2,197
tests with three existing skips across 149 files, 25 Android helper tests,
lint, build, mobile sync (28 files per platform) and Android debug compilation.
These checks do not resolve the real-person or physical-device evidence gaps.

## Native appearance follow-up 2026-11-28

The empty-Light viewport regression failed before the native fix with RGB
`5, 7, 13` and passed afterward with `245, 247, 251`. Startup now seeds the
WebView backing color from an available native preference before navigation;
Activity/bar styling and the no-native-preference fallback remain unchanged.
Cold-launch recordings separately verified the saved-Light/stale-Dark-mirror
case. The branded Android splash is outside this claim.

A separate UI-only diagnostic observed `wm_on_destroy_called` while the app PID
stayed unchanged, then reopened both logged sets and the saved appearance.
A temporary shell helper called the existing Activity Manager lifecycle API;
the setting was restored and the helper removed. Cases 2-5 were explicitly
not run in that diagnostic (exit 2). Reports, recordings and the one-off helper
sources are retained locally under ignored `build/verification/followups/`.
They are not additional maintained suite cases.

The complete native reruns failed: host graphics exited before app startup,
and software rendering exited during model inference. These emulator failures
remain recorded as failures, not the usual no-pose export coverage gap. No
production processing delegate, vendor runtime or graphics default was changed.
