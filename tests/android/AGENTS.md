# Android developer smoke checks

Inherit [test guidance](../AGENTS.md) and [native guidance](../../android/AGENTS.md).

- Use only `GymBro_Codex` / `emulator-5556`. Never probe, install on or stop another
  device. Playwright discovery must pass through `adb-filter.mjs` before devices
  are constructed; filtering the result of unfiltered discovery is too late.
- Keep the fixture first-party and synthetic. Drive native picker/share UI and
  the installed debug WebView; do not substitute browser file injection, model
  stubs, seeded stores or debug imports for native evidence.
- Screenshots, APKs, native dumps and reports belong in ignored `test-results/`.
  Preserve explicit failed/partial results and fixture identity checks.
- Always stop the owned emulator, including startup failure and interruption.
  Never kill the shared ADB server or change global SDK/JDK/Node settings.
- `test:android` stays separate from Vitest and browser suites. Run isolation
  tests with `node --test tests/android/adb-filter.test.mjs tests/android/native-ui.test.mjs tests/android/share-evidence.test.mjs tests/android/native-appearance.test.mjs`.
- `--only-appearance` and `--only-input` are partial coverage of the real app. Preserve
  `not-run` cases and exit 2; verify native background pixels as well as app-window
  icon flags.
