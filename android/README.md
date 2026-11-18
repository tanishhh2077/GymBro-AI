# Android prototype

Task18 adds generated Filesystem/Share plugin references for cache-only manual
backup exports. Root `mobile:sync` owns these references. Device share/file flows
still need physical acceptance.

Native exports (workout JSON/CSV, routines and study files) use only
`Directory.Cache/gymbro-exports/`, with missing parents created on write.
`app/src/main/res/xml/file_paths.xml` allows that directory alone: no external
storage or whole-cache root. The provider remains private with explicit URI
grants. This follows [Android's FileProvider guidance](https://developer.android.com/privacy-and-security/risks/file-providers).
Successful handoffs remain in OS-managed cache; failed exports attempt to remove
only their own file. The Android backup policy is unchanged.

Upgrading from the former sharing roots invalidates their temporary content URIs;
start a fresh export if a recipient still needs an old pending handoff. Existing
cache files are not deleted or migrated, and the app does not persist those URIs.
Source-policy tests and packaging checks do not prove native URI permissions or
recipient access; these still require Android compilation and a physical phone.

The Capacitor 8.6.0 wrapper embeds GymBro AI (`com.gymbroai.app`). Shared React
code and local pose processing stay in `src/`; `MainActivity` hosts the WebView.
The generated project targets SDK 36, with minimum SDK 24, Gradle 8.14.3 and
Android Gradle plugin 8.13.0. Use Java 21 and an installed Android SDK to compile.

From the repository root on Node 22+:

```sh
npm ci
npm run mobile:sync
```

With Java/Android SDK configured, the planned Windows build is:

```powershell
Set-Location android
.\gradlew.bat assembleDebug
```

On Linux/macOS, use `./gradlew assembleDebug` inside `android/`. Expected output:
`app/build/outputs/apk/debug/app-debug.apk`. These native build commands have not
run locally: this Windows environment lacks an Android SDK/emulator. Master run5
successfully compiled the debug APK and verified all 13 packaged web files.
The current downloaded APK is retained as
`build/artifacts/run-5/GymBroAI-android-debug.apk` locally (ignored by Git).
Debug compilation does not prove file selection,
inference, background cleanup or performance on an actual phone.

Run `npm run mobile:assets` at the root after editing `resources/logo.svg`.
Do not commit SDK locations, signing material, copied web assets or builds.
Generated template arithmetic/package-name example tests were removed because
they do not verify GymBro AI. Real device acceptance remains separate.
See [shared rules](AGENTS.md) and the [current handoff](../docs/HANDOFF.md).
