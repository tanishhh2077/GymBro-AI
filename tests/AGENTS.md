# Automated acceptance support

Read [root rules](../AGENTS.md). These tests never change production behavior.
Use real browser media/model behavior for browser checks, not seeded poses.
Keep human footage, paths, frames, traces and pose observations out of Git/CI.
Only the fixed first-party patterns in `fixtures/` belong to the smoke suite.
Adding a private-video workflow requires its own reviewed handling and acceptance.
Keep browser specs out of Vitest discovery; `*.test.ts` helper checks use Vitest.

## WebKit browser check

`npm run test:browser` stays Chromium-only. `npm run test:browser:webkit` runs
the same suite and server in Playwright's WebKit (`npx playwright install webkit`)
except `@h264` tests, whose fixtures its Windows build cannot decode. A WebKit
pass is not iPhone validation.

## Android debug smoke

Run `npm run test:android` separately from Vitest/browser checks. Read the
[Android suite guide](android/README.md) for SDK/JDK/Node setup and coverage limits.
It clears synthetic app data only on `GymBro_Codex` / `emulator-5556`, drives the
real APK and native picker/chooser, and shuts down that emulator. Never target
the user's emulator. Screenshots/reports stay in ignored `test-results/`.
Exit 2 explicitly reports the no-person fixture's pose-export coverage gap.
