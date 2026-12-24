# Plan: the frontend (every screen)

Status: revision 1, Mon Dec 7, 2026. Owner: a teammate. Spec sections: Stack, Code layout,
Screens, Roles and access control, AI pipeline ("Behavior when the model is slow, wrong or
unavailable", "Where a person can see why, and override it"), Acceptance criteria.
Backend plans this builds on: [`activity-insight.md`](activity-insight.md) (the insight
card), [`weekly-plan.md`](weekly-plan.md) (the plan screen), [`chat.md`](chat.md) (screen 6).

Process note: this plan was written and built in one session under deadline pressure, so
it was not Goldfish-tested in a fresh session. Every screen was checked by hand against the
running stack instead (see Tests), and each merge request had a `mean-review` pass.

## Problem

The backend is built, but the app has no screens: `src/frontend` is still the template's
"System status" card. An athlete cannot set a goal, import a file, read an insight, see
the log, get a plan or ask the coach, and the admin cannot read the review queue. This
plan builds the browser side of every screen in `docs/spec.md` against the endpoints that
exist.

## Technical plan

- **One single-page app** in `src/frontend`, React 19 + TypeScript. React Router 7
  (`react-router`, data router) for the routes, TanStack Query 5 for every server call,
  MUI 9 for inputs, dialogs and buttons, Tailwind 4 for layout, Recharts 3 for charts,
  Leaflet 1.9 with react-leaflet 5 and OpenStreetMap tiles for the route map. The look
  follows the mock-ups (`docs/mockups/html/styles.css`): a dark left navigation
  (`#12161c`) with the six numbered workflow steps, white cards on `#f6f7f9`, accent
  `#1b64be`, zone blues `#84b9f3` to `#0f4a96`.
- **The browser holds no credentials.** Every call goes to `/api/...` on the same origin
  with the `vega_session` cookie (`HttpOnly`, so scripts never see it). In development
  Vite proxies `/api`; in production Caddy does. No model is called from the browser.
- **Code computes, the model interprets, code checks, the screen shows which is which.**
  Numbers on the screen come from the API's computed fields, never from model text.
  Every AI output is shown with the data code sent or the tools actually returned (the
  "Data the coach used" panel), and with "Helpful" / "Not right" buttons
  (`POST /feedback`), so the athlete can see why and push back. A rules-built plan says
  "Built by rules" and why.
- **Failures never blank the page.** Each AI call shows a message for each error code
  the backend sends (table below) and keeps working; the rest of the screen does not
  depend on the coach. `GET /health` reports the coach as `on`, `mock` or `off`; the
  navigation shows "Coach offline" when it is `off`.
- **Roles.** `GET /auth/me` decides what is shown: an athlete gets the workflow; the
  admin gets only the review queue. The backend enforces both (401, 403, 404); the
  frontend only hides links and redirects, it is not a security boundary.

### Error messages by code

The API sends `{"detail": <text>, "code": <code>}` for coach and limit errors, and
FastAPI's `{"detail": [ {loc, msg}, ... ]}` for invalid input (422 without a code).

| Status and code | Shown as |
|---|---|
| 503 `coach_unavailable` | "The coach is offline right now. Your activities and charts still work." + Retry |
| 502 `coach_bad_output` | "The coach's answer didn't pass our checks." + Retry |
| 422 `coach_refused` | "The coach can't help with that one." (no Retry) |
| 429 `rate_limited` | the server's `detail` ("Try again later" wording), no Retry |
| 409 `no_goal` | "Add a main goal first" with a link to Goals |
| 404 `no_plan`, `no_insight` | the empty state of that card, not an error |
| 422 without a code | each `msg`, prefixed with its field name |
| 401 on any call | the session ended: the app goes to Sign in |
| network failure | "Can't reach Vega right now. Check your connection." |

## Alternatives

- **Redux or a hand-written fetch cache** instead of TanStack Query: rejected; every
  screen's state is server state, and Query gives loading, error, retry and cache
  invalidation after a mutation for free.
- **A chart library per chart, or hand-drawn SVG**: rejected; Recharts covers bars,
  lines and reference lines, and the splits and zone bars are plain CSS bars (as in the
  mock-up), which need no library.
- **Showing the insight automatically on opening an activity**: rejected by the insight
  plan (it would burn the 10-an-hour limit); the card has a "Get insight" button.
- **Hiding the Done / Skip / Move controls until `PATCH /planned-workouts/{id}`
  exists**: rejected; the controls call the endpoint as the spec defines it, and a
  missing endpoint shows "Changing workouts isn't available yet" instead of failing
  silently.

## Detailed implementation

### Files

```
src/frontend/src/
  main.tsx                 # QueryClient, MUI theme, router
  App.tsx                  # the route table
  theme.ts                 # MUI theme from the mock-up palette
  api/client.ts            # api(), ApiError, errorText(); /api prefix, JSON, credentials
  api/types.ts             # TypeScript copies of the backend's response models
  api/queries.ts           # query keys and the hooks shared by several screens (useMe, useHealth)
  lib/format.ts            # distance, duration, pace or speed, dates, sport names
  lib/coachErrors.ts       # status + code -> what the card shows (table above)
  lib/upload.ts            # splits a file selection into requests the backend accepts
  lib/week.ts              # Monday of a week, the 7 days of a plan, weekday names
  components/              # Layout, RequireRole, PageHeader, StepFooter, StatTile, Card,
                           # SportChip, CoachErrorBox, DataUsedPanel, FeedbackButtons,
                           # InsightCard, ChecksList, ZoneBars, SplitBars, RouteMap,
                           # charts/LoadChart, charts/FitnessChart, charts/StreamChart,
                           # ConfirmDialog, EmptyState
  routes/                  # one file per screen (below)
  *.test.ts                # Vitest unit tests next to the lib files
```

### Routes and what each one calls

| Route | Screen | Calls |
|---|---|---|
| `/login`, `/register` | Sign in, Register | `POST /auth/login`, `POST /auth/register` (email, password 8–256, optional display name). 401 shows "Wrong email or password"; 409 "That email is already registered"; 429 shows the server's text. After sign-in an athlete goes to the page they asked for, else `/log`; after registering, to `/goals` (step 1); the admin to `/admin`. |
| `/goals` | 1 Goals and events | `GET /goals`; `POST /goals`; `PATCH /goals/{id}` (edit, "Make main"); `DELETE /goals/{id}` with a confirm. The form: sport (run, ride, swim, triathlon, general), name (1–120), event date (optional, today or later; the date input's `min` is today), target (≤ 120), days per week (1–7), available weekdays (toggle chips Mon…Sun, at least days per week of them, checked before sending), notes (≤ 1,000, said to be shown to the coach as data), main goal. The main goal is marked; the plan builds toward it. |
| `/import` | 2 Connect and import | `POST /activities/import` (multipart `files`), `POST /activities/import-sample` (`{"athlete": "a"|"b"|"c"}`), `GET /activities?limit=10` (the newest). Drop zone and file picker accept `.fit`, `.gpx`, `.tcx`. `lib/upload.ts` refuses files over 50 MB before sending, and sends the rest in batches of at most 50 files and 190 MiB, one after another, so a large selection never hits the 50-file or 200 MiB limits. A results table lists every file: Imported (with warnings and a link to the activity), Duplicate, or Failed with the reason. Three sample cards (A runner, B triathlete, C cyclist, from `scripts/synth`) each load one athlete and report how many imported. |
| `/activities` | 3 (list) | `GET /activities?limit=50&offset=…` with "Load more". Each row opens the detail. The step-3 link goes here, because step 3 needs an activity to show. |
| `/activities/:id` | 3 Activity detail | `GET /activities/{id}`, `GET /activities/{id}/stream`, `GET /activities/{id}/insight`, `POST /activities/{id}/insight`, `POST /feedback`, `DELETE /activities/{id}`. Stat tiles (distance, moving time, pace or speed, average HR, elevation, training load and how it was computed). The insight card (below). Splits as bars (longer is faster; HR per split; a partial last split marked). Heart-rate zones as minutes per zone, or "No heart rate in this file". Best efforts (1, 5, 10 km). Route map from the stream's `lat`/`lon` (nulls dropped; "Start and end hidden"), or "No GPS in this file". Heart rate and pace over distance from the stream. Delete with a confirm, then back to `/activities`. A 404 shows "Activity not found" (also for another athlete's id). |
| `/log` | 4 Training log | `GET /training-log?end=` (default today), `GET /activities?limit=8`. Weekly load bars with the week's cap as a line; a load-spike week is red. Fitness, fatigue and form per day as lines. The checks panel: one row per flag kind, Flagged / Clear / Not enough data, with its message. The flags list, newest first, each with its message and a link to its activity. Next week's cap and planned load. The newest weekly review if the API returns one (`POST /reviews/weekly` is not built, so it is usually absent and the section is hidden). Recent activities with links. An "End week" date input moves the 12-week window. With no activities: an empty state that links to Import. |
| `/plan` | 5 Weekly plan | `GET /plans/current` (404 `no_plan` → empty state), `POST /plans` (201; 409 `no_goal` → link to Goals; 429), `POST /feedback` with `plan_id`, `PATCH /planned-workouts/{id}`. Shows the week, the goal it builds toward, planned load against the cap, the source ("Planned by the coach" or "Built by rules" with the `fallback_reason` line from `weekly-plan.md`: "The coach is offline right now." / "The coach couldn't plan this week." / "The coach's plan didn't pass the safety checks."), the summary (rationale), every check with passed/failed and its detail, and seven day cards: sport, intensity, title, details, minutes, planned load, "Why:" line, status, "Moved from" when moved. "Ask for a new plan" posts again (a new plan for the same week replaces it). Each workout has Done, Skip and Move (a day picker within the week). The PATCH body is `{"status": "done"|"skipped"}` or `{"date": "YYYY-MM-DD"}`; a 409 or 422 with `warnings` shows them and offers "Save anyway", which resends with `"confirm": true`. Until the endpoint exists (405 or a 404 whose `detail` is "Not Found"), the buttons show "Changing workouts isn't available yet." |
| `/coach` | 6 Ask your coach | `GET /coach/messages`, `POST /coach/messages` (`{"message"}`, 1–1,000 characters, counter shown), `POST /feedback`. The thread, oldest first. While waiting, the question shows with "The coach is looking at your data…" (up to 60 s). An answer with `safety_triggered` is shown as a warning box. Each coach answer has the "Data the coach used" panel built from `data_used[0].tools` (each call: tool name, its input, and its result as a small table or JSON), "Helpful" and "Not right". On an error the question stays in the box and the error message shows (table above). Starter questions as chips ("Why are my long runs falling apart?", "Am I ready for next week?", "How was my training load this month?"). If the server has no chat yet (404 "Not Found" on GET), the screen says the coach chat isn't available on this server. |
| `/admin` | 7 Review queue (admin) | `GET /admin/flags?status=open|reviewed|all`, `PATCH /admin/flags/{id}` (`status`, `admin_note` ≤ 1,000). Each item: "Athlete #id", source (athlete or guardrail), reason, the athlete's comment (plain text), created time, and the flagged message (question, answer, safety flag, data used) or plan (checks and workouts). A note box and "Mark reviewed" / "Reopen". |
| `/settings` | Settings | `PATCH /me` (display name 1–120, sex female/male/not set, birth year, max HR 100–230; empty clears), a "Download my data" link to `/api/me/export`, and "Delete my account": a dialog that asks for the password and calls `DELETE /me`; 403 shows "Wrong password"; 204 goes to Sign in. |
| anything else | Not found | A link home. |

### Shared parts

- **`Layout`**: the navigation with the six steps (Goals, Import, Activities, Training
  log, Weekly plan, Ask your coach), Settings, the coach status, the athlete's name and
  "Sign out" (`POST /auth/logout`, then clear the query cache and go to `/login`). Below
  `md` width it becomes a top bar with a menu drawer. Each workflow page ends with a
  `StepFooter`: "Step n of 6", the previous and the next step, as in the mock-ups.
- **`RequireRole`**: waits for `useMe`; no user → `/login?next=<path>`; an admin on an
  athlete page → `/admin`; an athlete on `/admin` → `/log`. `next` is used only when it
  starts with `/` and not `//`, so it cannot send the user to another site.
- **`InsightCard`** (from `activity-insight.md`): headline, up to 3 observations,
  likely cause, suggestion, confidence; "Not enough history yet" when `thin_data`; the
  "Data the coach used" panel listing `data_used[0].facts` (key and value, grouped as
  This activity / Your baseline / Compared with baseline / This week / Flags) and how
  many earlier sessions the baseline used; "Helpful" / "Not right" with an optional
  comment (≤ 300); "Get insight" when there is none; "Regenerate" when there is one;
  error states by code. Never generated automatically.
- **Text from users or the model** (activity names, goal notes, coach answers,
  comments) is rendered as React text, never as HTML, so it cannot inject markup. Coach
  answers keep their line breaks (`white-space: pre-wrap`); no Markdown renderer.
- **Queries and caching**: keys `['me']`, `['health']`, `['goals']`,
  `['activities', …]`, `['activity', id]`, `['stream', id]`, `['insight', id]`,
  `['training-log', end]`, `['plan']`, `['chat']`, `['flags', status]`. After a
  mutation the keys it changes are invalidated (an import invalidates activities, the
  log and the plan). Queries do not retry 4xx answers; they retry a network error once.

## Tests

- **Vitest unit tests** for the pure code, run in CI by a new `frontend-tests` job
  (`test` stage, `node:20`, `npm ci && npm test`):
  - `lib/format.test.ts`: distance (m and km), durations (`h:mm:ss`, `m:ss`), pace per
    km and per 100 m, speed for rides, empty values shown as "–".
  - `lib/coachErrors.test.ts`: every row of the error table, including a 422 with a
    `code` (coach refused) against a 422 without one (validation).
  - `api/client.test.ts`: `errorText` for a string `detail`, a FastAPI validation list,
    an empty body and a network failure.
  - `lib/upload.test.ts`: batches of at most 50 files and 190 MiB; a file over 50 MB is
    refused before upload and reported as failed.
  - `lib/week.test.ts`: the Monday of a Sunday, the 7 days of a week, and the safe
    `next` redirect check.
- **A frontend linter in CI**: a `frontend-lint` job (`lint` stage) runs `oxlint`.
- **By hand, on `docker compose up` with `MODEL_PROVIDER=mock`** (the acceptance
  criteria): register; add a goal (a past date and 0 days are refused); import a GPX,
  then the same file again (Duplicate), and a text file renamed `.gpx` (Failed with a
  reason); load sample athlete A; open a long run (map without its ends, splits, zones,
  insight with its data); the training log (12 weeks, flags; athlete B's week 10 spike);
  generate a plan (7 days, checks, "Built by rules" when the coach is `off`); ask the
  coach (with the chat backend) and a chest-pain question; mark an answer "Not right"
  and see it in the admin queue; mark it reviewed; export and delete the account; and
  with `MODEL_PROVIDER=off`, every screen still loads and AI parts show the offline
  message.

## Spec changes

- Stack: Vitest added for frontend unit tests.
- Code layout: the frontend files above.
- Screens: Sign in and Register at `/login` and `/register`; an activity list at
  `/activities` (the step-3 link) besides `/activities/:id`.
- Deployment and CI: the `frontend-lint` and `frontend-tests` jobs.
- Changes since the first version: a row for each of the above, with its reason.

## Open questions

None for the build. Outside this plan: `PATCH /planned-workouts/{id}` (needed for Done,
Skip and Move to save) and `POST /reviews/weekly` are not built; the chat endpoints are
on `feature/chat`. The screens call them as the spec defines them.
