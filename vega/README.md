# Vega: an AI fitness coach

Vega is for **recreational athletes** who wear a fitness band or watch and train three or more
times a week, often toward a race or event. Activity apps show them charts. Vega reads the
charts for them: it explains each workout, plans next week, and answers questions about their
own training.

The rule behind the whole design is **code computes, the model interprets, code checks.**
Everything with a number in it (distances, splits, heart-rate zones, training load, fitness and
fatigue, the weekly safety cap, and the training flags) is computed in code. The AI model only
turns those numbers into words and plans. Code then checks what it wrote before the athlete
sees it.

This repository is a runnable snapshot of the project. It runs on your own computer with
Docker, and it comes with a **demo coach**: fixed sample answers that need no AI account or
credentials. All activity data in it is synthetic.

## What it does

The athlete's main workflow has six steps, one screen each:

| Step | Screen | What happens |
|---|---|---|
| 1 | **Goals and events** (`/goals`) | Add a race or event, its date and target, and the weekdays you can train. One goal is the main goal the plan builds toward. |
| 2 | **Connect and import** (`/import`) | Drop `.fit`, `.gpx` or `.tcx` files exported from a watch, or load one of three sample athletes. Each file is reported as imported, duplicate or failed with a reason. |
| 3 | **Activities** (`/activities/:id`) | The route on a map (its first and last 200 m hidden), heart rate and pace, splits, zones and records. Ask for the **coach's insight**: what stood out, the likely cause, what to try next time, and every number it used. |
| 4 | **Training log** (`/log`) | Twelve weeks of training load against each week's safe cap, fitness and fatigue, and the flags code found: load spike, heart-rate drift, fast start, plateau, missed recovery. |
| 5 | **Weekly plan** (`/plan`) | The coach writes next Monday to Sunday for the main goal. Code checks it against nine safety rules before it is saved. If the coach is offline or the plan fails the checks, a rule-based plan is built instead and labelled "Built by rules". |
| 6 | **Ask your coach** (`/coach`) | Questions about your own training. The coach looks things up with read-only tools (your activities, load, flags, goal, plan) and shows every lookup it made. A question about symptoms such as chest pain gets a fixed "stop and see a professional" answer, without calling the model. |

A second role, the **admin**, has one screen, the **review queue** (`/admin`). It lists the coach
answers and plans that an athlete marked "Not right" or that a guardrail stopped, with the full
trace, and the admin marks each one reviewed with a note. The admin sees athletes only as
"Athlete #id".

**Settings** (`/settings`) edits the profile (name, sex, birth year, maximum heart rate, which
make heart-rate zones and load more accurate), exports all of the athlete's data as JSON, and
deletes the account and everything in it.

### Where a person stays in control of the AI

- **Insight.** It shows "Data the coach used": every value computed in code that went into it,
  with the ones it cites highlighted. "Not right" sends it to the review queue, and
  "Regenerate" asks again. With fewer than 3 earlier sessions it says the data is thin.
- **Weekly plan.** It shows who made it (the coach, or rules and why) and every safety check with
  its numbers. Each workout has a "Why" line. The athlete can mark a workout done, skip it, move
  it, or ask for a new plan; a change that breaks a check shows a warning and is saved only on
  "Save anyway".
- **Chat.** Every answer lists each tool call, its input and its result.
- **Admin review.** A person reads every flagged answer and records what was wrong.

## Run it locally with the demo coach

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose. Docker runs each
part of Vega (the database, the API and the web app) in its own container, so you don't need
Python, Node or Postgres installed.

```
cp .env.template .env
docker compose up --build
```

The first build downloads the base images and installs the dependencies, which takes a few
minutes. When the logs settle:

- The app is at http://localhost:5173. The web app calls the API at `/api/*`, and its
  development server forwards those calls to the backend.
- The API's interactive documentation is at http://localhost:8000/docs.
- Database migrations (the scripts that create and update the tables) run each time the
  backend starts.

`.env.template` sets `MODEL_PROVIDER=mock`, the demo coach. The sidebar then shows **Coach in
demo mode**, and insights, plans and chat answers are fixed sample answers. Every number around
them (loads, zones, flags, the safety checks) is still computed from your data.

Stop the stack with `Ctrl+C`, or `docker compose down`. `docker compose down -v` also deletes
the database volume, which removes every account.

### If a port is already in use

If `docker compose up` stops with "ports are not available", another program on your computer
already uses that port. Change the port in `.env` and run it again:

| Setting | Default | What it is |
|---|---|---|
| `DB_PORT` | 5432 | Postgres, for tools such as `psql` |
| `BACKEND_PORT` | 8000 | The API |
| `FRONTEND_PORT` | 5173 | The web app |

If you change `FRONTEND_PORT`, change `CORS_ORIGINS` to the same port, for example
`CORS_ORIGINS=http://localhost:5180`. The backend accepts sign-in and other changes only from
the addresses listed there, as a guard against other websites sending requests on your behalf.

To run a second copy beside one that is already running, also give it its own project name,
so the two don't share containers or a database: `docker compose -p vega-two up --build`.

### Try it

1. Open http://localhost:5173 and **Create an account**. Any made-up email and a password of at
   least 8 characters will do; nothing is sent anywhere.
2. On **Goals**, add a goal, for example "City 10K", a date and your training days.
3. On **Import**, load **sample athlete A** (Sam Rivera, a runner). It loads 12 weeks: Sep 7 to
   Nov 29, 2026. Or upload files from `sample_data/` (next section), as you would from a watch.
4. Open a long run under **Activities** and click **Get insight**.
5. On **Training log**, pick an end date of Nov 29, 2026 to see all 12 weeks. Sample athlete B
   has a load spike in week 10.
6. On **Weekly plan**, click **Plan next week**. Then use **Ask your coach**.

The sidebar shows the coach's state: **Coach online** (the real model), **Coach in demo mode**
(fixed sample answers) or **Coach offline**. Every screen works in all three states. The AI
parts say when the coach is unavailable, and the plan falls back to rules.

### Other settings in `.env`

`.env` is git-ignored; never commit it.

| Setting | What it does |
|---|---|
| `MODEL_PROVIDER` | `mock` (default: the demo coach, no credentials needed), `gemini` (the real coach, next section) or `off` (the coach is offline). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the admin account at start, so you can sign in to the review queue. Leave empty for no admin. |

All model calls go through the backend. The browser never holds a credential.

### Run with the real coach (optional: Gemini on Vertex AI)

The real coach is Gemini on Google Cloud Vertex AI, and the calls are billed to your own
Google Cloud project. It signs in with your own Google credentials, so there is no API key to
store. You need the `gcloud` CLI and a Google Cloud project with the Vertex AI API enabled
(`gcloud services enable aiplatform.googleapis.com`).

1. Create your Application Default Credentials (once; it opens a browser):
   ```
   gcloud auth application-default login
   ```
2. In `.env`, set:
   ```
   MODEL_PROVIDER=gemini
   VERTEX_PROJECT_ID=<your-project-id>
   COMPOSE_FILE=docker-compose.yml:docker-compose.gemini.yml
   ```
   `COMPOSE_FILE` makes `docker compose` also load `docker-compose.gemini.yml`, which mounts
   your credentials file into the backend container, read-only. If the file is missing, the
   stack does not start (run step 1). On Windows, use `;` instead of `:` between the two file
   names.
3. `docker compose up --build`. The sidebar shows **Coach online**, and
   http://localhost:8000/health answers `"coach":"on"`.

One insight or chat answer costs well under a cent (`docs/evaluation.md` gives the cost of a
whole evaluation run). If a model call fails (for example, expired credentials: run step 1
again), the app shows "coach offline" and keeps working.

### Sample files to upload

`sample_data/` has synthetic activity files to upload on **Import**, as an athlete would from a
watch: 8 weeks of a half-marathon runner (`.fit` runs, `.gpx` rides, `.tcx` intervals), a pool
swim, a strength session, a run whose name is a prompt-injection attack, and a file that is not
an activity. `sample_data/README.md` says what to enter and what the coach should find.

### Checks

```
ruff check src/backend
cd src/backend && MODEL_PROVIDER=mock pytest -q      # no database needed
cd src/frontend && npm ci && npx tsc --noEmit && npm run lint && npm test
```

The backend tests need Python 3.12 and `pip install -r src/backend/requirements.txt` plus
`pytest` and `ruff`. The tests use in-memory or temporary SQLite databases, so they need no
running Postgres.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React app (TypeScript)<br/>holds no keys"]
  end
  subgraph Compose["Docker Compose"]
    Vite["Vite dev server<br/>serves the app"]
    API["FastAPI backend<br/>sign-in, import, metrics,<br/>coach, review queue"]
    DB[("Postgres 16")]
  end
  Model[["Model provider<br/>(only the backend calls it)"]]
  OSM[["OpenStreetMap tiles"]]

  SPA -- "session cookie" --> Vite
  Vite -- "/api/*" --> API
  API --> DB
  API -- "computed facts and tool results" --> Model
  SPA -- "map tiles" --> OSM
```

Inside the backend, every AI feature follows the same path:

```mermaid
flowchart LR
  F["Activity files<br/>.fit .gpx .tcx"] --> P["Parsers"] --> M["Metrics engine<br/>splits, zones, TRIMP load,<br/>fitness, fatigue, cap, flags"]
  M --> C["Coach<br/>(prompt with the facts,<br/>or read-only tools)"]
  C --> K{"Checks in code"}
  K -- "pass" --> S["Saved and shown,<br/>with the data it used"]
  K -- "fail" --> R["Repair once, else the<br/>rule-based plan or<br/>'unavailable'"]
  K -- "guardrail hit" --> Q["Admin review queue"]
```

The checks include these:

- Every number in an insight must match one of the values it cites.
- A plan must pass nine safety rules:
  - the seven dates of next week;
  - rest days that are real rest;
  - only the athlete's training days;
  - enough rest days;
  - the load cap;
  - no hard days back to back;
  - a long session at most 35% of the week;
  - no session far longer than recent ones;
  - the goal's sport.
- A symptom question never reaches the model.
- A chat answer that repeats the coach's instructions is replaced.

The specification (`docs/spec.md`) has the details. The threat model (`docs/threat-model.md`)
covers prompt injection through activity names, goals and chat. Both were written while Vega
was also hosted on a Google Cloud VM; the hosting files are not part of this snapshot.

| Part | Technology |
|---|---|
| Frontend (`src/frontend/`) | React 19, TypeScript 7, Vite 8, MUI 9 with Tailwind 4, React Router 7, TanStack Query 5, Recharts 3, Leaflet with OpenStreetMap, Vitest |
| Backend (`src/backend/`) | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, fitdecode, defusedxml, argon2-cffi, the Google Gen AI SDK (`google-genai`) for Gemini on Vertex AI |
| Database | Postgres 16 |

## Repository map

| Path | What it is |
|---|---|
| `src/frontend/` | The web app. `src/routes/` has one file per screen, `src/api/` the typed API client, `src/lib/` formatting and helpers (with unit tests). |
| `src/backend/app/` | The API. `parsers/` reads activity files, `metrics/` computes every number, `coach/` holds all model calls and their checks, `routers/` the endpoints. |
| `src/backend/alembic/` | The database migrations. |
| `src/backend/app/sample_data/` | The three synthetic sample athletes. |
| `sample_data/` | Synthetic activity files to upload by hand on **Import**. |
| `scripts/synth/generate.py`, `generate_uploads.py` | The generators for the sample athletes and for `sample_data/`. |
| `docker-compose.yml` | The local stack: Postgres, the backend and the web app. |
| `docker-compose.gemini.yml` | Lends the local backend your Google credentials for the real coach. |
| `eval/` | The evaluation set for the AI coach and its results (`eval/README.md`). |
| `docs/` | Specification (`spec.md`), the plan for each feature (`plans/`), threat model, evaluation report and the first mock-ups. |

## Data sources

- **Sample athletes.** All the activity data in this repository is **synthetic**.
  `scripts/synth/generate.py` (seed 639) writes three invented athletes with 12 weeks each.
  - A: Sam Rivera, a runner.
  - B: Priya Nair, a triathlete.
  - C: Jordan Kim, a cyclist who also does strength training.

  Each has known patterns planted in their data (heart-rate drift, fast starts, a load spike, a
  plateau, poor recovery), and `truth.json` is the answer key the tests and the evaluation check
  against. No real person, route or recording is included. See
  `src/backend/app/sample_data/README.md`.
- **Files to upload.** `sample_data/` is written by `scripts/synth/generate_uploads.py`
  (seed 640) with the same simulator: a fourth invented athlete, Casey Moreno, and a few single
  files. See `sample_data/README.md`.
- **Your own files.** Athletes can upload `.fit`, `.gpx` and `.tcx` exports from their own
  devices. They stay in that athlete's account, and the athlete can export or delete them at any
  time.
- **Map tiles.** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, loaded
  by the browser.
- **Training-load model.** Banister's training impulse (TRIMP) from heart-rate reserve.
  Fitness and fatigue are exponentially weighted averages of daily load, with time constants
  of 42 and 7 days.

## Credits

- **Team:** a three-person team project. Tanish Upakare worked on the backend, data and
  deployment; teammates built the frontend, the AI coach, the synthetic data and the evaluation.
- **Course:** built as the final project for CS 639, Fall 2026, at the University of
  Wisconsin–Madison.
- **Built with** Claude Code.
- **Open source:** React, MUI, Tailwind CSS, React Router, TanStack Query, Recharts, Leaflet and
  react-leaflet, Vite, Vitest, FastAPI, SQLAlchemy, Alembic, Pydantic, fitdecode, defusedxml,
  argon2-cffi and Postgres, each under its own license.
