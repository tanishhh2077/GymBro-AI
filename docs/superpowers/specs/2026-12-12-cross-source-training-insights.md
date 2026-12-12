# Cross-source training insights

Draft, 2026-12-12. The user requested a GymBro coach that combines permitted
health, nutrition and endurance records with GymBro's own lifting log, explains
the source of each finding, and suggests changes to planned training. The
example is four drinks logged Saturday, 5.5–6 hours of sleep and a Sunday run.

[Vega](../../../vega/README.md) imports watch files, calculates endurance
metrics, and uses internal tools to look up its data. Standalone Vega also
offers goals, weekly plans and coach chat. GymBro's development integration
currently exposes watch-file import, the training log and one-activity demo
insight. [D-071](../../DECISIONS.md#d-071-endurance-coaching-through-vega)
covers those three surfaces for phones. Preserve that work. Adding the
remaining standalone Vega capabilities needs a scope decision. The first
cross-source suggestion needs only a single planned session as input.

## Source contracts

| Source | Proposed read path and known limits |
| --- | --- |
| GymBro AI | Read completed workouts from the active GymBro library. The first slice accepts an explicitly supplied planned run. Use GymBro's lifting history as the primary source for gym training. |
| iPhone and Apple Watch | Read selected metrics through HealthKit, the native Apple Health interface, with permission per metric. Start with sleep and exercise context. Verify walking activity, heart rate in beats per minute, resting heart rate, estimated VO₂ max and blood oxygen on the target device before listing them as supported. [Apple data types](https://developer.apple.com/documentation/healthkit/data-types), [capability setup](https://developer.apple.com/documentation/Xcode/configuring-healthkit-access). |
| Android | Read native Health Connect records with permission per metric. Verify actual availability on the intended devices. [Android data types](https://developer.android.com/health-and-fitness/health-connect/data-types). |
| Garmin | Read the subset Garmin Connect shares with the phone health store, or use Vega's watch-file path for endurance activity. Garmin lists sleep, steps and heart rate for both stores, with limited timed-activity heart-rate detail on iOS. [Apple Health sharing](https://support.garmin.com/en-PH/?faq=lK5FPB9iPF5PXFkIpFlFPA&productID=125677), [Health Connect sharing](https://support.garmin.com/lv-LV/?faq=JToBEy0jfe6pIygark2Ui5). |
| MyFitnessPal or another nutrition app | Use confirmed alcohol records with declared units and known time precision. MyFitnessPal documents meal summaries and most nutrients in Apple Health, with timestamps omitted. This does not establish access to individual drinks. Verify the exact app meant by “HealthyMe” or “Calorie Meter” and its available fields before building that adapter. An optional check-in covers missing records without building a food diary. [MyFitnessPal health sync](https://support.myfitnesspal.com/hc/en-us/articles/360032271092-Apple-Health-connection-and-syncing), [developer portal](https://www.myfitnesspal.com/apps/api/doc). |
| Strava | MCP (Model Context Protocol) lets an AI client call a service's tools. Official Strava MCP access is available to subscribers for personal use of their own data. Strava's terms exclude third-party and commercial access through it. A personal experiment is separate from a product integration. Verify written permission or a supported partner route for the intended product use, including cross-source AI, before building it. The standard API also restricts AI use and combining Strava data with other customer records. [Strava API Agreement §§3.5, 5.3–5.4](https://www.strava.com/legal/api_policy), [MCP FAQ](https://support.strava.com/en-us/articles/15401526-strava-api-and-mcp-faq). |

## Evidence and suggestion

1. **Read.** Retain each record's source, source ID if supplied, value, unit,
   event time or interval, time precision and read time. Record the originating
   app and how the record reached GymBro when known. A diary date alone gives
   day-level evidence. The exact drinking time remains unknown.
2. **Prepare.** Relate overnight sleep to the planned session across midnight.
   Preserve event timezone and use elapsed time for durations. Count asleep
   intervals once. Resolve duplicates before using sessions in training load.
   Exclude conflicting measurements when source identity or overlap cannot
   resolve them. Surface partial data and avoid treating an empty read as zero.
3. **Suggest.** Inspectable, versioned rules use the relevant evidence and
   return both an action and the specific records supporting it. Start with
   fixed copy. Giving raw records directly to a model makes errors such as
   double counting hard to reproduce and check. A later model could explain
   computed evidence only after a separate data-flow decision. The athlete
   decides whether to keep or change the plan.

Synthetic example with 5 hr 30 min of recorded sleep, four day-level diary
items, a Sunday run of unknown intensity and no morning self-report:

> Before your run, how are you feeling? Apple Health recorded 5 hr 30 min
> asleep overnight, and the sample nutrition diary has four entries for
> alcoholic drinks on Saturday. If you feel rough, consider moving the run.

With an explicitly planned hard run and a morning self-report:

> Consider moving today's hard run. Apple Health recorded 5 hr 30 min asleep
> overnight. Your diary logged two beers, a vodka and a tequila on Saturday,
> and you reported feeling unwell this morning.

These are diary items. Standard-drink conversion requires serving size and
strength. Use the athlete's own words if they report feeling hungover. Short
sleep and a drink log alone cannot establish a hangover, blood alcohol, cause,
energy remaining or clearance to exercise. When only sleep is available, show
it and ask how the user feels. Walking activity, VO₂ max and blood oxygen
need a defined use of their own. For example, a single oxygen reading cannot
substitute for a missing night of sleep. Likewise, an imported Garmin run and
its matching Apple Health workout contribute one session to training load.

## Beyond the first example

Give each use case its own evidence requirements. A hard lower-body session in
GymBro followed by an unusually hard run can support a training-load discussion.
A single heart-rate reading with unknown context cannot establish a trend.
For personal comparisons, use comparable past readings from the same person
and say when history is too sparse. Evaluate on reviewed cases that include
missing and conflicting data. Track incorrect explanations and suggestions
that should have been withheld before making claims about reliability.

## First slice and acceptance

Proposed first slice is a foreground-only check-in showing a planned run, an
explanation with expandable sources, and the option to keep the plan. Use
synthetic inputs first. The fixture supplies the planned run, sleep, diary
and optional check-in. GymBro lifting and Vega endurance records come into
later use cases. The example sets no universal sleep or alcohol
threshold. Establish each live recommendation rule's evidence basis, applicable
training context, exclusions and abstention criteria before rollout. If the
planned run is removed, show the available evidence without a run suggestion.
Label self-reported drinks as a check-in and provider records as diary data.

- The Saturday-to-Sunday example links the sleep episode, diary date,
  planned intensity and morning check-in where supplied. Without a check-in,
  present the evidence and ask how the athlete feels. With missing timing
  precision, keep the drink entries at day level. The evidence panel shows the
  originating device or diary when known and the relay it passed through,
  such as Apple Watch via Apple Health. Label unknown origins explicitly.
  Missing, stale, denied, partial and time-imprecise evidence yields an explicit gap or weaker conclusion.
- Overlapping sleep stages, repeated reads, duplicate workouts, conflicting
  sources and clock changes cannot double count or shift the evidence.
- For live use, confirm with the athlete which active GymBro library may use
  data from this device's health store and from each external account. App
  sign-in alone does not identify the owner of the phone health data. Forget
  that association on sign-out, a change of library/account or disconnect,
  and require a fresh confirmation before merging any new reads. Distinguish
  guest use from signed-in libraries and do not merge separate Vega identities
  automatically. Recompute on plan, check-in or evidence changes.
  Discard affected in-flight reads and results on account switch or
  disconnect. Use in-memory observations
  and summaries for the initial live pilot. Keep them out of Vega, telemetry,
  cloud sync and workout backups. Persistence and model access need separate
  data-flow decisions. [Apple App Review Guidelines §5.1.3](https://developer.apple.com/app-store/review/guidelines/#health-and-health-research).
- Test synthetic behavior first. Before connecting Apple Health for real,
  verify HealthKit signing, permission changes and returned fields on the
  intended iPhone. The current free-signing workflow has no verified
  HealthKit-enabled build. Android and each external provider need their own
  field and permission checks. Review live-data behavior independently.
- Deliver the check-in independently of Strava approval and any expansion of
  native Vega. There is no live provider, phone validation or coach capability
  added by this draft.
