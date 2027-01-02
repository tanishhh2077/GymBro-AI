# iOS prototype

`App/App.xcodeproj` hosts Sorma (`com.gymbroai.app`) through Capacitor 8.6.0.
The React interface, local video handling and pose engine remain in `src/`.
Swift Package Manager references the exact Capacitor release and the root's
installed App, Filesystem and Share plugins. Install root dependencies before
opening the project. Task18 embeds `App/App/PrivacyInfo.xcprivacy` as a resource
with filesystem reason C617.1. Its cache/share path needs physical-device testing.

From the repository root, using Node 22+:

```sh
npm ci
npm run mobile:sync
```

These commands also work on Windows and prepare the local web bundle; they do
not compile iOS. Native sources/branding and the shared lifecycle/layout work
are implemented. Master run5 compiled on Xcode26.6 and verified visible startup
on an iPhone17Pro/iOS26.4 simulator. The downloaded screenshot was inspected;
earlier blank/home-screen captures are documented in STATUS. Physical-device
behavior and video inference remain unverified.

On macOS with Xcode 26+, the verified simulator build command is:

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build/ios CODE_SIGNING_ALLOWED=NO build
```

The ARM64 linker emits an ad-hoc signature despite disabled Xcode signing; no
Apple identity/team/provisioning is used. This simulator `.app` cannot be
installed on a physical iPhone. Physical
installation/TestFlight/App Store delivery needs Apple signing/provisioning and
a suitable macOS build path. No signing setup or store release is included here.
File selection, background cancellation, offline inference and phone performance
need actual platform/device checks before claiming support.

## Installing on an iPhone without a Mac (unsigned build)

The `ios-device` job in `.github/workflows/mobile-builds.yml` builds an
**unsigned** iPhone package, `GymBroAI-unsigned-<run number>.ipa`. An IPA is
the file format iPhones install apps from. "Unsigned" means it carries no Apple
signature yet, and an iPhone refuses to run an app without one.

- The job runs only on GitHub, when someone starts "Mobile prototypes" from the
  Actions tab with `iphone`, the default choice. Download the `GymBroAI-ios-unsigned-<run number>` artifact from that
  run's summary within one day, before it expires.
- The artifact also holds `GymBroAI-unsigned-health-<run number>.ipa`. It is the
  same app with Apple's Health permission (an entitlement) attached, which a
  sideloading tool has to copy into its own signature. Nobody has tried this on a
  phone yet. If that package will not install, use the plain one; everything but
  Apple Health works the same.
- To install it, the IPA must be signed with your own Apple ID by a sideloading
  tool on Windows. Choosing such a tool, and typing your Apple ID and password
  into a third-party program, is a trust decision that is yours alone; this
  project does not vouch for any tool.
- With a free Apple ID, Apple limits these developer installs: the app stops
  opening after 7 days until it is signed and installed again, and only a few
  such apps can be active at once. A paid Apple Developer account removes the
  7-day limit.
- On iOS 16 and later, the iPhone must have Developer Mode turned on (Settings,
  Privacy & Security, Developer Mode) before it opens a developer-signed app.
- This is a developer install for testing, not a release. The package was
  compiled and checked on GitHub's Mac, but nothing proves it runs on a phone
  until you try it; the first check in `ml/PILOT_GUIDE.md` is the test.

Run5 artifacts and inspected image are retained locally in ignored
`build/artifacts/run-5/`; GitHub artifacts expire after one day.

Use `npm run mobile:assets` after editing `resources/logo.svg`; inspect generated
assets. Never commit copied `App/App/public`, credentials, device media or build
output. See [shared rules](AGENTS.md) and the [current handoff](../docs/HANDOFF.md).
