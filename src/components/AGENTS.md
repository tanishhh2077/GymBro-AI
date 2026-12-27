# Interface components

Inherit [source guidance](../AGENTS.md). Follow the
[product brief](../../docs/PRODUCT_BRIEF.md) and [decisions](../../docs/DECISIONS.md).

- Components present inputs and results; keep pose processing and measurement
  algorithms outside React rendering and event handlers.
- Task18 adds Home Backup and restore. Invalidate previews synchronously on load,
  busy state or source changes. Copy live file selections before clearing inputs.
- Present D-065 catalog choices as unvalidated observations. Recommended views
  are filming advice; never imply automatic view checks or validated analysis.
- Align overlays with the video's displayed image, accounting for aspect ratio,
  letterboxing, resizing, and orientation. Use media time when playing or seeking.
- Clear stale overlays when clips change or observations are unavailable. Treat
  interpolation as a display estimate; do not show it as an observed pose.
- Distinguish loading, processing, invalid input, no detected pose, insufficient
  evidence, cancellation, and successful output in understandable language.
- Explain filming requirements and visible limitations before interpretation.
  Pose coverage is not a form-quality score or proof of biomechanical accuracy.
- Describe upload selection as local processing while that remains true.
- Give controls accessible names, keyboard operation, and visible focus. Do not
  communicate status or uncertainty through color alone.
- D-030 adds Home and manual workout logging/history. Logging names are separate
  from the fixed, unvalidated analysis catalog. Keep storage failure, unsaved inputs, units,
  confirmation for destructive workout actions, and actual saved status clear.
- D-033 adds an active-workout-ID-keyed, root-mounted manual rest timer. Retain
  time across navigation, use clock deadlines, release handlers and state the
  reload/in-app-completion limits. Do not imply background notifications.
- D-034 adds local routine CRUD/editor and planned targets. Capture source and
  opening revision together; preserve failed drafts and reject stale edits after
  reload. Keep targets visibly separate from actual-set rows/counts and retain
  active workout/timer/analysis when templates change. Confirm saved-routine deletion.
- D-037 adds Progress through Home. Keep exact exercise names and units separate,
  source-link every record, explain finish-order chart spacing and expose exact
  values in tables. Reset paging after a group or library revision changes.
- D-063 adds the rep-labeling panel inside the video player, in development
  builds only. While it is open,
  hide every piece of model output unless the annotator asks for it, and treat
  any reveal as model-assisted. Read mark times from the video element, keep
  marks when the panel closes, and register unsaved marks with the leave guard.
