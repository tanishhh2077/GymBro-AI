# Vega endurance prototype implementation plan

> Use superpowers:executing-plans and pause at the user's explanation checkpoints before implementing each step.

**Goal:** Prove in the GymBro AI development browser that a user can sign into local Vega, import a watch export, see its week in the training log, and request an insight for that activity.

**Architecture:** GymBro AI owns the screen, Vega owns the endurance account, activities, calculations, and insight. A development-only Vite proxy forwards requests to a separate local Vega process. Use Vega's existing session cookie and mock coach.

**Tech stack:** React, TypeScript, Vite, Playwright, Vega FastAPI/PostgreSQL, Docker Compose.

**Scope:** This is the first workflow of the integration. Native phone networking, unified sign-in, weekly planning, coach chat, deployment, and publishing school material require later work. Existing GymBro guest workouts, sync, and local video analysis retain their behavior. Use only synthetic activity data for the prototype.

## 1. Prove the connection and account boundary

- [ ] In `vite.config.ts` add a dev-only `/vega-api` proxy to `http://127.0.0.1:8000` which strips that prefix. Expose the Endurance entry only when `import.meta.env.DEV` is true. Keep Vega on loopback, allow the specific GymBro development origin along with Vega's existing origin, and keep Vega's existing request checks enabled. Set Vega's rehearsal configuration through process environment: `DB_PORT=15432`, `MODEL_PROVIDER=mock`, `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:4179,http://127.0.0.1:5174`.
- [ ] Add `src/core/vegaClient.ts` and `src/types/vega.ts`. Use relative `/vega-api` URLs and let the browser manage the session cookie. Expose `getVegaSession(signal?)`, `signInToVega(email, password, signal?)`, and `signOutOfVega(signal?)` around `GET /auth/me`, `POST /auth/login`, and `POST /auth/logout`. Treat HTTP 401 as signed out and distinguish it from network/service errors. Use a separately created disposable local Vega athlete account. No credentials in source, storage, logs, or test artifacts.
- [ ] Add `endurance` to `src/App.tsx`, an optional entry to `src/components/WorkoutHome.tsx`, and the development screen at `src/components/EnduranceScreen.tsx`. After sign-out or a rejected session, discard the screen's athlete data. Check in the browser that Endurance sign-in succeeds through the proxy while Home's gym logging stays accessible as a guest.

## 2. Trace a run through import, log, and insight

- [ ] Extend `vegaClient.ts` with `importVegaActivity(file, signal?)` using `POST /activities/import` with a single `files` form field. Handle Vega's per-file `imported`, `duplicate`, and `failed` states even if the HTTP response is successful. Offer `.fit`, `.gpx`, and `.tcx`; send the file only after explicit confirmation that the selected activity goes to local Vega. Use Vega's supplied validation and do not offer exercise video in this picker.
- [ ] Add `listVegaActivities(signal?)`, `getVegaTrainingLog(endDate, signal?)`, and `createVegaInsight(activityId, signal?)` for `GET /activities`, `GET /training-log?end=YYYY-MM-DD`, and `POST /activities/{id}/insight`. On success refresh the activity list and request the log for the activity's UTC date, so old imports appear in the selected 12-week window. Show week start, load, and activity count, and render Vega's validated insight and the data it used. Keep missing measurements unknown. Label the mock coach as demo and retain the saved run if insight generation fails.
- [ ] Rehearse with two disposable local Vega accounts and a synthetic run from Vega's sample fixtures. In the browser, import the same file twice and see one activity, verify its dated week, and request a demo insight. Also check invalid file feedback, expired-session behavior, and that a second athlete cannot see the first athlete's run or request an insight for its ID. If adding an automated browser check (`tests/browser/endurance.spec.ts`), make it explicit opt-in to the local Vega service and use the same synthetic workflow.
- [ ] Run GymBro's existing `npm test`, `npm run lint`, `npm run build`, and `npm run test:browser -- tests/browser/workout-flow.spec.ts`. Verify the production build does not expose the prototype entry. Record smoke-check results and seek the independent review required by GymBro's account/network guidance before integration.

## Public release boundary

Resolved 2026-12-10: a cleaned Vega snapshot (no class materials, logs, deployment files or credentials; the team agreed to publish it) now lives in `vega/` in this repository, with its own README. Resolve the production identity and native networking design before offering the feature on phones.

## Local prototype status (2026-12-10)

Implemented in the GymBro AI development worktree. The dev proxy checks that each activity, training log, and insight request carries a Vega session for the athlete displayed on screen. Endurance supports explicit watch-file confirmation, a saved activity list, the training log through the selected activity's UTC date, and a demo insight with its supporting facts. The browser test creates synthetic GPX data in memory. It requires a separately running Vega service with the existing API, with no school repo paths in the test.

### Reproduce the local check

From `vega/` in this repository, start Vega with the demo coach. `vega/.env` is git-ignored; these ports avoid other local services, and `CORS_ORIGINS` admits the browser suite (4179) and the dev server (5174):

```powershell
Copy-Item .env.template .env
# In .env: DB_PORT=25432, BACKEND_PORT=28000, FRONTEND_PORT=25173,
# CORS_ORIGINS=http://localhost:25173,http://127.0.0.1:4179,http://127.0.0.1:5174
docker compose -p gymbro-vega up -d --build --wait
```

In the GymBro AI worktree, use Node 22 or later and run:

```powershell
npm.cmd ci
npm.cmd exec -- playwright install chromium
$env:GYMBRO_VEGA_TEST = '1'
$env:VEGA_API_TARGET = 'http://127.0.0.1:28000'
npm.cmd run test:browser -- tests/browser/endurance.spec.ts tests/browser/workout-flow.spec.ts
```

`VEGA_API_TARGET` (default `http://127.0.0.1:8000`) sets both the dev proxy's target and the address the browser test registers its accounts at, so the test never reaches another Vega on port 8000. For a manual walk-through, open Vega at `http://localhost:25173` to create a local test account. Start GymBro AI with the same `VEGA_API_TARGET` and `npm.cmd run dev -- --host 127.0.0.1 --port 5174 --strictPort`, open Home > Endurance, and sign in using that test account. Use synthetic activity data. The opt-in browser test uses three disposable test accounts; Vega's local registration limit can affect repeated runs.

### Handoff for Claude Code

Read GymBro AI's root instructions and this plan. Start a separate local worktree from the prototype commit. Own the native connection proof: design how the iOS/Android app will authenticate one athlete to a separately hosted Vega service, then implement and demonstrate the existing import → training log → insight path on a test emulator using synthetic data and a locally controlled test service.

The working browser prototype relies on Vite serving GymBro and proxying requests to Vega. A packaged phone app does not run that proxy. Vega uses a browser session cookie with restrictions on cross-site requests, while GymBro's optional account system uses Supabase. Explain how your design binds each request to the selected athlete. Verify session replacement or expiry clears private data and rejects pending uploads. Preserve guest gym logging and local video processing. Keep credentials out of the GymBro repo and change Vega only inside `vega/`. Cloud deployment, use of the school VM, and a real model provider are outside this handoff.
