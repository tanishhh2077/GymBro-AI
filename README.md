# GymBro AI

**Your second set of eyes.**

GymBro AI is a website and phone app for people who lift. The phone is for
logging in the gym; a computer's bigger screen suits video analysis. It has two
halves:

- **A workout log.** Log exercises, sets, reps and weights; save routines; see
  progress and personal records; back up and restore your data. It works with
  no account. An optional account syncs your workout records between devices.
- **On-device video analysis.** Pick one exercise from a fixed catalog of 31 and
  one video of yourself doing it. The app estimates your body's joint positions
  in every frame, draws a skeleton over the video, and charts the exercise's main
  joint angle over time. The video never leaves your device.

A first visit opens a landing page; the app is one tap away from it. Neither the
website nor the phone apps have been released yet.

A development-only **Endurance** screen also connects to **Vega**, an AI
endurance coach that lives in [`vega/`](vega/README.md) (see "Endurance with
Vega" below).

## What the analysis does and does not claim

The pose model estimates where joints are; it does not measure them. Angles are
2D projections that depend on where the camera stands, so they are observations,
not range-of-motion measurements or technique verdicts. The app does not count
reps, score form or give injury advice. Each exercise's filming advice is
unvalidated. Real-video accuracy and phone performance have not been formally
validated; [docs/STATUS.md](docs/STATUS.md) records what has been checked.

## Run it

You need **Node 22 or later** (`.nvmrc` pins 22.23.2). Check with `node -v`.

```bash
npm ci --no-audit --no-fund
npm run dev
```

Open the printed address (by default http://localhost:5173). The workout log
works straight away as a guest.

### Checks

```bash
npm test -- --maxWorkers=4   # unit and component tests (Vitest, jsdom)
npm run lint                 # ESLint
npm run build                # four TypeScript project checks, then the Vite build
npx playwright install chromium
npm run test:browser         # browser smoke tests on port 4179 (Playwright)
```

`--maxWorkers=4` caps Vitest's worker threads; without it, many-core machines
can starve the simulated browser (jsdom) and tests time out. The browser suite
uses fixed synthetic patterns and the real local pose model, never human footage.
On Linux, install the browser's system libraries with
`npx playwright install --with-deps chromium`.

### Phone apps

The iOS and Android projects are built with [Capacitor](https://capacitorjs.com),
which wraps the web app in a native shell.

```bash
npm run mobile:sync   # build, copy the app and the pose model into both native projects, verify
```

This copies and checks files; it does not compile or sign an app. Compiling
needs Android Studio with Java 21 for Android, and a Mac with Xcode for iOS.
GitHub Actions builds both when a push to `master` changes the app
([workflows](.github/workflows/README.md)). See the [iOS](ios/README.md) and
[Android](android/README.md) guides.

### Optional accounts

Accounts use [Supabase](https://supabase.com) email sign-in codes and sync only
workout records, never videos or pose data. They need your own Supabase project:
follow [supabase/README.md](supabase/README.md) and copy `.env.example` to
`.env`. Without that, the app runs in guest mode.

## Endurance with Vega

[`vega/`](vega/README.md) holds Vega, an AI coach for endurance training
(running, cycling, swimming). Vega is a separate app with its own backend
(FastAPI and Postgres) and web interface. It imports watch files (`.fit`, `.gpx`,
`.tcx`), computes training load and flags such as heart-rate drift, and writes
insights and weekly plans. It runs in Docker with a **demo coach** that needs no
AI account.

In development, GymBro's **Home > Endurance** screen signs in to a locally running
Vega through a `/vega-api` proxy in `vite.config.ts`, imports a watch file, and
shows the training log and a demo insight. The screen and the proxy exist only in
`npm run dev`, not in production builds or the phone apps.

To try it:

```bash
cd vega
cp .env.template .env
# In .env, set CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:4179,http://127.0.0.1:5174
docker compose up --build
```

Then, from the repository root, in another terminal:

```bash
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Create an account in Vega at http://localhost:5173, then open GymBro at
http://127.0.0.1:5174 and go to **Home > Endurance**. If Vega's API is not on
port 8000, set `VEGA_API_TARGET` (for example `http://127.0.0.1:28000`) before
`npm run dev`. Because Vega passwords, session cookies and watch files pass
through the proxy, `npm run dev` and `npm test` (Vitest loads the same Vite
config) refuse to start unless that address is an `http` or `https` URL whose
host is exactly `localhost`, `127.0.0.1` or `[::1]`, with no user name,
password, path, query or fragment. Setting `VEGA_API_ALLOW_REMOTE=1` as well
relaxes only the host rule and prints a warning naming the host. To include the Endurance browser tests, set `GYMBRO_VEGA_TEST=1`
as well as `VEGA_API_TARGET` before `npm run test:browser`. Their plan is
[docs/superpowers/plans/2026-12-09-vega-endurance-prototype.md](docs/superpowers/plans/2026-12-09-vega-endurance-prototype.md).

## How the code is organized

| Path | What it holds |
|---|---|
| `src/core/` | Logic without React: video loading, the pose engine, joint-angle geometry, workout records and storage, backup, sync, the Vega client |
| `src/components/` | The React screens and components |
| `src/store/` | App state (Zustand) |
| `src/mobile/` | Native bridges: file sharing, app lifecycle, the safety copy |
| `src/pwa/` | The service worker for the installable web build |
| `src/types/` | Shared data contracts |
| `tests/browser/` | Playwright browser tests; `tests/android/` drives an Android emulator |
| `scripts/` | Build, packaging and verification scripts |
| `public/` | Files served as-is: the pose model (`models/`) and its WebAssembly runtime (`wasm/`) |
| `ios/`, `android/` | The Capacitor native projects |
| `supabase/` | Database migrations and setup for optional accounts |
| `ml/` | Offline Python tooling for future learned analysis; the app never imports it ([ml/README.md](ml/README.md)) |
| `vega/` | The Vega endurance coach ([vega/README.md](vega/README.md)) |
| `docs/` | Decisions, status, architecture and feature plans |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the data flow and the
pose engine's contracts in detail. Most folders also have their own README.

**Stack:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts,
Zustand, MediaPipe Tasks Vision (`PoseLandmarker`), Capacitor, Supabase; Vitest
and Playwright for tests.

## The pose model is bundled

The MediaPipe pose model and its WebAssembly runtime are copied into `public/`,
so the app downloads nothing from a third-party server at run time.
`@mediapipe/tasks-vision` is pinned to exactly 0.10.35, and `public/wasm/` must
stay byte-identical to that package's `wasm/` folder. To upgrade, change the
version, reinstall, and copy the runtime again in the same change:

```bash
cp node_modules/@mediapipe/tasks-vision/wasm/* public/wasm/
```

## Privacy

- Videos and pose data stay on the device. Nothing in the analysis path uploads
  them.
- Workout records are stored locally in the browser's or app's database
  (IndexedDB). Clearing app data removes them, so use Backup.
- With an account configured, sign-in sends your email to Supabase, and sync
  sends your workout records (routines, goals, body entries, exercise notes) to
  your account. Videos are never included.
- Fonts, the pose model and its runtime load locally.

## Working on the project

The project is developed with Claude Code and Codex. [AGENTS.md](AGENTS.md)
holds the shared working rules (Claude Code reads it through `CLAUDE.md`), and
[docs/HANDOFF.md](docs/HANDOFF.md) is the short current state and next task.
Start a new session with:

```text
Read AGENTS.md and docs/HANDOFF.md, then the relevant project instructions.
```

Other records:

- [docs/PRODUCT_BRIEF.md](docs/PRODUCT_BRIEF.md): the original requirements
- [docs/DECISIONS.md](docs/DECISIONS.md): accepted decisions (D-0nn)
- [docs/STATUS.md](docs/STATUS.md): dated progress, checks and limits
- [docs/engineering/FEASIBILITY_AND_RISKS.md](docs/engineering/FEASIBILITY_AND_RISKS.md):
  the evidence gates before any learned analysis
- [docs/WORKFLOW.md](docs/WORKFLOW.md): how features are specified and reviewed
- [spec.md](spec.md): the first video milestone's specification
