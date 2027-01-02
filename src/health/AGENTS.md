# Apple Health

Inherit [source guidance](../AGENTS.md). These are the sleep and heart sheets on
Home and the Apple Health page behind Settings, iPhone only.

- Health records live in memory only. Never save, back up, sync or export them,
  or put them in a log: Apple bans them from iCloud, and anything saved on the
  iPhone goes into its iCloud backup. Only the on/off choice and
  the sleep need the person set are remembered.
- Read only. Sending any of it off the phone, Mitra included, needs its own
  decision and the person's permission.
- iOS never says whether reading was refused. Say "nothing to show yet" and where
  to look, never "you said no" or "you have none".
- Show a number as recorded, beside the person's own usual. No scores, no good or
  bad, no health advice. A missing day stays missing and is never zero.
- Sleep debt and the day's energy are the one estimate: `core/sleepEnergy.ts`. Keep
  its published constants, say it is an estimate, show no score, and leave it out
  when there are too few nights. A lighter workout is offered, never switched on.
- Time in bed is never called sleep.
- Checks and daily figures: `core/health.ts`. Reading: `store/healthStore.ts`,
  `mobile/healthSource.ts` and `ios/App/App/HealthPlugin.swift`. Development
  builds take made-up records from `window.sormaTestHealth`
  (`tests/browser/healthSample.ts`).
