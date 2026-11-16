# App multi-exercise implementation plan

The user-supplied bounded task of 2026-11-16 is the approved specification.
Execute inline; one fresh read-only reviewer at completion. No push.

## Design and acceptance

Keep the pose pipeline and legacy elbow API unchanged. Add a TypeScript catalog
and five-joint measurement module; Python remains an offline parity reference.
A native select with body-area groups starts empty. Selection changes advice and
the main-joint chart without changing video or labels. Angles use image pixels,
explicit unavailable reasons and one clip-wide side chosen by median visibility.
No rep detection, scoring, anatomical ROM or validation claims. iOS/Android only;
browser runs are developer checks. Existing bench-set links stay bench-only.

A separate pipeline per exercise would duplicate media ownership and measurements.
Generalizing the existing two-elbow API would risk existing parity consumers;
use a sibling module and chart instead. Share synthetic golden answers, not app
imports from Python or Python-generated runtime assets.

## Steps

- [x] Catalog/geometry: write TS and the two allowed Python parity tests, observe
  failures, add catalog plus shared synthetic fixtures and jointAngles.ts; verify
  legacy elbow parity and hand-derived 0/45/90/180 values within 1e-9 degrees.
- [x] UI/session: test empty/unknown selection, all groups, no pose, missing joints,
  chart switching with an open clip, label retention and CSV exercise comments.
  Implement session-only selection, picker/advice and generic chart/summary.
  Preserve model hiding and permanent link detachment; do not widen set eligibility.
- [x] Verify npm test/lint/build/browser/mobile:sync on Node 22.23.2 and both new
  Python files plus the full Python suite once. Browser uses only fixed synthetic
  no-person media and exclusive port 4179. Review independently read-only, fix
  supported findings separately, and recheck affected behavior.
- [x] Merge latest local master into this branch, update decision/root guidance/
  handoff/status last and retain other work. After this final documentation
  commit, integrate by fast-forward only if master is still clean/current.
  No push or branch deletion.

## Review focus

Unknown IDs reject without losing selection. Missing observations remain missing.
Exercise changes never restart processing or erase labels. Linked bench clips
cannot silently become linked non-bench analyses. CSV comments are reader-safe.
Visibility choice is deterministic and describes visibility, never confidence.

## Execution evidence

Setup: npm ci; Node 22.23.2; own Vite 4183 responds HTTP 200. Baseline focused
Vitest: 43 passed. Python 3.12 venv with pinned pytest installed.

Final evidence: all 140 unit files covered across full/affected runs (1993 pass,
3 existing skips); 53 browser cases covered across runs. Initial full commands
had timeouts/worker-start failures; STATUS records the exact reruns and limits.
Python 57 focused/661 full pass, 11 optional/platform skips. Lint/build/native
sync pass. Fresh read-only review: one low onboarding title finding fixed in
9d532bc. A separate test-only commit makes labeling choose an exercise explicitly.
No human footage or phone validation. No push. Shared docs updated after merging
local master; integration remains conditional on clean/current master.
