# Mitra, the coach

Inherit [source guidance](../AGENTS.md). This is the first version of D-093: the Ask
Mitra sheet on Home and its settings behind You and your plan.

- Order of answers: danger (`core/mitraSafety.ts`), then rules (`core/mitraCoach.ts`),
  then an AI (`core/mitraMind.ts`), then "I'm not sure". Never move an AI up.
- An AI words an answer or names an action. The app carries the action out itself.
- What an online account is sent is listed in `mindRequest` and told to the person in
  `MitraSettings.tsx`. Change both together, and only with a new decision. Never add
  Apple Health, sore areas, notes, name or body details.
- Memory (`core/mitraMemory.ts`) is a small local file for each account, outside
  workouts, sync and backups. Everything in it is listed and can be taken out.
- The key stays in the store's closure and the keychain. Never put it in state, an
  error, a log or the workout records.
- Anything that makes one day smaller goes through `core/lighterDay.ts`, and
  `store/usualSets.ts` puts it back for the next one. Never a second rule.
- Every change can be undone in the sheet. Say what changed and why in one or two
  sentences; safety words are the same in every voice.
- Goals (`core/goalPath.ts`, `Goals.tsx`) are worked out from the log and fixed for about a month;
  only the path and a distance the person gave are stored. Each starts easy, each later one is
  larger, and nothing sore or unwanted is asked for. Every number and piece of
  advice, here and in Mitra's answers, has a row in docs/ADVICE_SOURCES.md; change both together.
- Development builds take a made-up iPhone AI and keychain from `window.sormaTestMitra`.
