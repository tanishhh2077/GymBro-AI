# Cross-source training insights

Draft, 2026-12-12. The user clarified that the model should infer relationships
across domains. GymBro prepares context from permitted health, nutrition and
endurance records and its own lifting log. The coach shows the evidence for
each finding and can suggest training changes. One example combines four
drinks logged Saturday, 5.5–6 hours of sleep and a Sunday run.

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
3. **Assemble context for the model.** Select evidence relevant to the
   athlete's question or planned session across available domains, such as
   nutrition, sleep, lifting and endurance. Include the time covered,
   source and record references, units, time precision, known gaps and
   comparable historical summaries when available. Pass enough history to
   support a comparison without bundling the entire health history. Report
   any request-size truncation and preserve coverage by domain so high-volume
   readings cannot silently crowd out other relevant records. Treat
   record labels and notes as data. The request carries structured records
   and a separate question and context, never instructions taken from data.
4. **Infer and explain.** The model connects the domains and returns its
   observations, plausible interpretations, uncertainty and suggested
   next step with cited record references. Code computes numeric summaries,
   checks references and supplied quantities, and rejects unsupported
   observations such as evidence references outside the request. It also
   enforces the output contract and falls back to showing observations or
   asking for missing information when the output fails checks. A valid
   reference alone does not establish a valid inference.
   The athlete decides whether to keep or change their plan.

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
If several comparable runs felt harder on mornings with a longer gap since
the last logged meal, the model can surface that pattern, cite the runs and
meal records, and consider other available context such as pace or sleep.
The association alone cannot identify the cause. A single heart-rate reading
with unknown context cannot establish a trend.
For personal comparisons, use comparable past readings from the same person
and say when history is too sparse. Evaluate on reviewed cases that include
missing and conflicting data. Track incorrect explanations and suggestions
that should have been withheld before making claims about reliability.

## First slice and acceptance

Begin with the provider-neutral request contract and synthetic fixtures.
Next, connect a test double that follows the model response contract, then
show the explanations in the app. A test double returns controlled outputs
so the app can exercise both accepted and rejected responses.

The first proposed screen is a foreground-only check-in showing a planned run, an
explanation with expandable sources, and the option to keep the plan. Use
synthetic inputs first. One fixture supplies the planned run, sleep, diary
and optional check-in. A separate fixture pairs meal timing with exercise
and historical comparisons, and another pairs lifting with endurance. These
are synthetic records. The examples set no universal sleep or alcohol
threshold. Before live rollout, evaluate whether model conclusions follow
from the supplied records, whether they distinguish correlation and cause,
and whether the model abstains when the relevant inputs are missing. If the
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
  data-flow decisions. The context contract can be tested with a fake model and synthetic records before selecting a model or authorizing live data transfer. [Apple App Review Guidelines §5.1.3](https://developer.apple.com/app-store/review/guidelines/#health-and-health-research).
- Test synthetic behavior first. Before connecting Apple Health for real,
  verify HealthKit signing, permission changes and returned fields on the
  intended iPhone. The current free-signing workflow has no verified
  HealthKit-enabled build. Android and each external provider need their own
  field and permission checks. Review live-data behavior independently.
- Deliver the check-in independently of Strava approval and any expansion of
  native Vega. There is no live provider, phone validation or coach capability
  added by this draft.
