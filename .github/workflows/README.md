# Build checks

`browser-checks.yml` runs unit tests, lint, build/type checks and real Chromium
smoke against only five fixed, checksummed non-human H.264 patterns. It uses
Node from `.nvmrc`, the locked Playwright runner and installed Chromium on
standard Ubuntu 24.04, one worker, bounded runtime, read-only token and the
existing pinned checkout/setup-node actions. A push to `master` with relevant
changes runs the unit tests, lint and build only. A manual run, on a branch before
its merge, adds the browser suite. No captures, caches, signing or artifact uploads.
See [browser commands and limits](../../tests/browser/README.md). Hosted execution
results belong in STATUS; this file's existence is not a passing run.

## Native prototype builds

`mobile-builds.yml` runs shared tests/lint/guarded sync, then compiles Android on
Ubuntu 24.04 (Java 21, installed Android SDK) and iOS on macOS 26 (installed Xcode).
Node comes from `.nvmrc`; dependencies come from the lockfile. Third-party actions
are pinned to exact release commits. No paid runner or Apple signing is used.

It never starts by itself. Choose the branch and what to build under **Run
workflow** on the Actions page, or send `build` with the API's `workflow_dispatch`:

| `build` | What it makes | Typical time |
| --- | --- | --- |
| `iphone` (default) | Unsigned package for a real iPhone | 3 Mac minutes |
| `simulator` | Simulator app, started and checked | 12 Mac minutes |
| `android` | Debug APK | 3 Linux minutes |
| `all` | All three | 15 Mac and 3 Linux minutes |

Each run first spends about 4 Linux minutes on the shared checks, so a broken
change never reaches a Mac.

Artifacts, retained one day:

- `GymBroAI-android-debug-<run number>`: debug APK; an Android test installation
  package, not a Play Store release.
- `GymBroAI-ios-simulator-<run number>`: zipped simulator `.app` plus empty-shell
  startup screenshot when successful. It cannot be installed on a physical iPhone.
- `GymBroAI-ios-unsigned-<run number>`: `GymBroAI-unsigned-<run number>.ipa`, a
  Release build for real iPhones (arm64, `iphoneos`) with signing disabled. The job
  checks the web bundle, bundle id, camera/microphone and file-sharing keys and the
  architecture, but never launches it. It must be signed by the user before an
  iPhone will run it; see the [iOS README](../../ios/README.md).

Final package checks use `scripts/verify-native-package.py` to compare native
web assets against `dist/` byte-for-byte. The exclusion list comes from the mobile
verifier: web-only `sw.js` must be absent, while other missing/mismatched files
still fail. Shared CI runs synthetic APK/iOS regression cases before native jobs.
The iOS job boots an available iPhone simulator, installs/launches the app and captures only
its empty shell. A local macOS Vision text check must reject the first-party
splash and recognize the GymBroAI/bench-press interface in bounded captures.
Foreground launch completes before UI retries. Unbuffered App stdout/stderr are
collected from simulator data/tmp; supplemental system logs and only fresh crash
reports matching this app are printed for startup failures. No workout
image is inspected and no paid OCR service is called. Compilation, launch and
screen inspection have separate results; none establishes inference/performance.
Run1 compiled both platforms but its startup PNG was blank despite green jobs;
run2's visual guard correctly failed on home-screen captures. With foreground
launch and bounded readiness retries, [run3](https://github.com/tanishhh2077/GymBro-AI/actions/runs/41778715047)
passed all jobs, rendered the actual iPhone17Pro/iOS26.4 interface, and its image
was manually inspected. No application-code change was required. The ARM64 linker
emits an ad-hoc signature without an Apple team/identity; this is simulator output.
Both artifacts were downloaded/hash-verified and are retained locally in ignored
`build/artifacts/run-3/`. Native video/device checks remain separate. See
[STATUS](../../docs/STATUS.md) for actual runs and unresolved checks.

Download artifacts from the selected run's summary under the repository's Actions
tab. GitHub may require sign-in. Apple provisioning/signing, real phones, file
selection and licensed bench-footage acceptance remain separate work.
