# Accounts and sync setup

Sorma uses Supabase for sign-up by emailed code and automatic workout sync
(D-083). Without configuration the app keeps workouts on the device and shows no
account page. The project owner performs the account and dashboard actions below.
Local development needs Node 22.23.2.

## Connect your project

1. Create a Supabase project in your own account, or select a dedicated existing
   Sorma project. Choose its region and plan in the dashboard.
2. Open its SQL editor and apply migrations once in filename order. Start with
   [workout sync](migrations/202611060001_workout_sync.sql), which creates the
   per-user table and revision-checked write RPC, then apply
   [schema3 set kinds](migrations/202611060002_set_kinds.sql), then
   [schema4 notes and target weights](migrations/202611070001_notes_target_weight.sql),
   then [schema5 training detail](migrations/202611070002_training_detail.sql),
   then [schema6 body log and exercise notes](migrations/202611080001_body_log_exercise_notes.sql),
   then [schema7 timed sets, private body data and account deletion](migrations/202612270001_timed_sets_and_private_body_data.sql),
   then [schema8 exercises not to suggest](migrations/202701010001_exercises_not_suggested.sql).
   For an existing project, apply only the migrations it does not have yet, in
   that order. Current clients write schema8, so sync fails with an
   invalid-library error until the seventh migration is applied. The sixth
   also deletes body entries synced by earlier versions from the server.
3. Set up your own SMTP sender under Authentication. The built-in email service
   reaches only the project's team and sends 2 messages an hour. On the Free plan,
   projects created since 2026-06-03 also cannot edit email templates without a
   custom sender or hook
   ([email templates](https://supabase.com/docs/guides/auth/auth-email-templates)).
   Enter the sender's password in the dashboard only.
4. In Authentication → Email Templates, put `{{ .Token }}` in both **Confirm sign
   up** (a new address) and **Magic link or OTP** (a known one). The app asks for
   the 6-digit code; the default link-only emails cannot finish sign-up.
5. Copy [.env.example](../.env.example) to `.env.local` in the project root. Set
   `VITE_SUPABASE_URL` to the project origin and
   `VITE_SUPABASE_PUBLISHABLE_KEY` to the publishable key from the dashboard.
   A legacy `anon` JWT also works. Keep secret/service-role keys on the server.
6. Restart `npm run dev`. For native copies, run `npm run mobile:sync` after setting
   the variables. Vite embeds these public values into the built app.

The email-code flow and template requirement follow the
[Supabase passwordless guide](https://supabase.com/docs/guides/auth/auth-email-passwordless).
Recipient and sending restrictions follow its
[SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp).
Database access follows the
[row-level security documentation](https://supabase.com/docs/guides/database/postgres/row-level-security).

## What people see

- The app opens on sign-up. After the code, workouts already on the device are
  offered once: add them or leave them for later.
- Sync runs by itself after a save, on opening and on reconnecting. Logging never
  waits for it. Account shows the state and offers a retry.
- Two devices' changes merge without questions. No logged set is dropped.
- If the cloud library was reset or replaced at the same or a lower revision, the
  next sync adds records from both sides and deletes none, so earlier deletions
  can return. Never edit a row's `data` without raising its `revision`.
- Signing out keeps the account's library on the device for its next sign-in.
  Deleting the account removes the sign-in, the synced library and that account's
  records on this device. Another signed-in device keeps
  its local copy.

Workouts, routines, goals, exercise notes and training answers sync. The body
log, personal details, videos, landmarks, analysis links, appearance, rest
defaults and timers never leave the device.

## Verify locally

```sh
npm test
npm run lint
npm run build
npm run test:sync-db
```

The final command needs a running Docker engine. It starts a temporary
`postgres:17-alpine` container with network disabled and no published ports or
host mounts. It installs synthetic auth roles/identities, applies the actual migrations
and checks account isolation, rejected anonymous/direct/stale/malformed writes,
valid data, rollback and simultaneous initial writes. It also checks that the app's
measured library size matches PostgreSQL's byte count, that the largest library the
app saves syncs, and that one byte over the cloud limit is refused. It removes its
own labeled container in `finally`. Existing containers and volumes are preserved.

SQL tests establish local PostgreSQL behavior. Client tests use synthetic service
responses. On 2026-12-27 the final structure was applied to the user's own
project as one migration, because migrations 2 to 5 only introduce validators
that the sixth replaces. Function bodies matched the repository, and a
rolled-back run with synthetic identities passed. Email delivery, sign-in through
the hosted API and two physical devices are still unchecked.
