# GymBro AI engineering feasibility and risks

Updated: 2026-11-08, America/Chicago. Repository inspection baseline: `f1d3bb4`.
Owner: implementing engineer; product, spending, privacy and participant decisions belong to the user.
Status: **living engineering safeguard; experiments and model architectures below are proposed, not implemented or approved for deployment.**

**Do not make major investments that depend on an unresolved Critical risk.** Run the cheapest authorized experiment that resolves it instead. This exception permits bounded investigation, not collection without consent, private-data transmission, spending, infrastructure provisioning or unapproved application changes.

The most dangerous dependency is whether ordinary phone footage contains enough observable, independently labelable movement information for a useful model. A larger network cannot restore evidence discarded by pose extraction. Establish data access, label reliability, pose observability and real-phone feasibility before expanding to six exercises or committing to remote inference.

| Read first | Stop the dependent investment until |
| --- | --- |
| R01/R02: data and rights | A usable, permitted sample and feasible independent-participant plan exist. |
| R03: labels | Independent annotations meet a predeclared, approved agreement protocol. |
| R04: observability | The required events are visible within the supported capture contract. |
| R08: phones | Named physical-device evidence supports the intended processing path. |
| R10/R11/R13/R19: feedback, privacy and data integrity | Evidence, authority and failure tests support the specific release or data-flow change. |

See the [risk register](#5-prioritized-risk-register), [gates](#6-engineering-gono-go-gates) and [stop conditions](#7-stop-conditions-do-not-proceed-without-evidence). These are scoped dependencies, not a ban on authorized experiments that resolve them.

## 1. Constraints, ambitions and authority

This document implements the user's request for a permanent feasibility reference. It does not silently amend accepted architecture or approve the earlier multi-exercise design. [AGENTS.md](../../AGENTS.md), [DECISIONS.md](../DECISIONS.md), [HANDOFF.md](../HANDOFF.md) and [WORKFLOW.md](../WORKFLOW.md) remain the governing sources. This file owns risks, validation gates and reassessment; it does not duplicate the current system map in [ARCHITECTURE.md](../ARCHITECTURE.md).

| Classification | Current position |
| --- | --- |
| Accepted constraints | Raw videos stay on-device; do not upload or commit human footage, frames or pose traces. Preserve workouts, session ownership and explicit unavailable outcomes. No invented form scores, medical claims or unvalidated 3D biomechanics. |
| Accepted direction | D-061 identifies bench press, machine chest press, seated cable row, biceps curl, triceps pushdown and shoulder press. D-035 accepts any-view analysis as a future direction, not implemented capability. |
| Not yet approved implementation | The [six-exercise design](../superpowers/specs/2026-11-08-multi-exercise-analysis-design.md) and [plan](../superpowers/plans/2026-11-08-multi-exercise-analysis.md) retain open questions. This feasibility document recommends reordering their validation, without rewriting their approval status. |
| Proposed ML ambition | Freeze pretrained MediaPipe initially; train a compact temporal convolutional network (TCN) for precisely annotated phases/events; compare simpler baselines and later a skeleton graph model if justified. |
| Separate decisions | Retaining analysis results, collecting participant footage, pose/feature transmission, training-data reuse, remote inference, GPU spending, platform enrollment and publication. No permission is inferred from an account or exercise feature. |

A TCN learns patterns over consecutive observations. ST-GCN learns spatial/temporal relationships over a skeleton graph. Neither name establishes accuracy, useful feedback or scientific validity. GPU training and GPU serving are separate decisions.

## 2. Verified repository facts and evidence limits

These are source observations as of the baseline, not newly executed tests.

| Fact | Repository evidence | What it does not prove |
| --- | --- | --- |
| React 18/TypeScript/Vite, Zustand, MediaPipe Tasks Vision 0.10.35, Capacitor 8.6.0 and optional Supabase JS | [package.json](../../package.json) | No PyTorch training stack, ONNX execution or model server is currently declared. |
| Local model/runtime; GPU initialization with CPU fallback; per-job detector and bounded lifecycle | [PoseEngine.ts](../../src/core/PoseEngine.ts), [processingLimits.ts](../../src/core/processingLimits.ts) | A GPU delegate label does not establish throughput, phone support or useful human landmarks. |
| Serial HTML video seeks followed by synchronous `detectForVideo`; sampled time is browser `currentTime`, not decoded-frame presentation timestamp | [PoseEngine.ts](../../src/core/PoseEngine.ts), [video.ts](../../src/core/video.ts) | Requested 30 samples/video-second is not measured processing FPS or frame-accurate timing. |
| Bounds: one MP4, 100 MiB, 60 seconds, 1920-pixel long edge, 2,073,600 pixels; 300-second whole-job deadline | [clipPolicy.ts](../../src/core/clipPolicy.ts), [processingLimits.ts](../../src/core/processingLimits.ts) | Engineering limits are not acceptable user latency or evidence of mobile memory safety. |
| Projected image-pixel elbow angles preserve missingness; summary reports observed extrema/sample counts | [elbowAngles.ts](../../src/core/elbowAngles.ts), [elbowSummary.ts](../../src/core/elbowSummary.ts) | No active rep/phase model, anatomical ROM validation, calibrated confidence or technique judgment. |
| Playback has bounded display interpolation; raw measurements remain distinct | [poseDisplay.ts](../../src/components/poseDisplay.ts), [SkeletonOverlay.tsx](../../src/components/SkeletonOverlay.tsx) | A smooth overlay does not establish accurate observations or precise temporal alignment. |
| Session tokens, cancellation and media leases prevent stale callbacks and premature URL release | [useSessionStore.ts](../../src/store/useSessionStore.ts) | Future workers/native/server jobs must preserve those guarantees explicitly. |
| Native background handling pauses video and resets unfinished analysis; completed clips remain in memory | [nativeLifecycle.ts](../../src/mobile/nativeLifecycle.ts) | No background processing continuation or restart recovery is implemented. |
| Manual workout document is schema 6; transactional revisions and shared sync baseline are separate from media | [workouts.ts](../../src/core/workouts.ts), [workoutRepository.ts](../../src/store/workoutRepository.ts), [workoutSync.ts](../../src/core/workoutSync.ts) | Task-specific schema2/schema3 introductions are historical, not the current write format. Do not add AI payloads implicitly. |
| Historical evidence: 1,842 passing tests, three skips/130 files; build/lint/native-copy checks and 51 browser cases across full/affected runs | [STATUS.md](../STATUS.md), [HANDOFF.md](../HANDOFF.md) | These are prior results, not rerun here. Synthetic/no-person inference and simulator startup do not validate human analysis or physical phones. |

The current handoff reports an iPhone 12 Pro Max, no Android test phone, no owned Mac and no paid Apple Developer membership. Device/OS details must be re-confirmed at testing. Real-bench accuracy, physical native behavior and live account/device sync remain unverified. Use the existing [phone acceptance plan](../superpowers/plans/2026-11-04-phone-video-acceptance.md); it does not authorize unattended phone, firewall, VPN or router actions.

## 3. Assumptions, unknowns and feasibility evidence

### 3.1 Assumption ledger

| ID/type | Assumption or question | Evidence needed / disposition |
| --- | --- | --- |
| A-01 / unresolved | Enough consenting people and independently labelable clips can be obtained | E1/E2; no recruiting commitment or usable corpus is recorded. |
| A-02 / unresolved | Supported phone views expose the joints needed for phases and useful measurements | E3/E4; inspect target footage before selecting temporal model capacity. |
| A-03 / proposal | A small TCN improves on a state machine and small supervised classifier | E5/E7; adoption depends on unseen-person comparison, not architecture preference. |
| A-04 / unresolved | The complete pipeline fits target-device latency, memory and energy budgets | E4/E8; desktop and simulator evidence cannot answer this. |
| A-05 / unresolved | Automated observations improve review beyond ordinary video playback | E10; technical metrics alone do not establish user value. |
| A-06 / unresolved | Available training compute, annotation time and recurring budget are sufficient | User-defined limits plus measured pilot costs; no hardware capacity or budget is assumed. |
| A-07 / proposal | One feature/result contract supports all six exercises | E9; share infrastructure, not unvalidated camera rules or universal thresholds. |
| A-08 / separate decision | Pose/feature upload or persisted AI results are acceptable | Explicit decision, threat/data-lifecycle review and relevant gates; neither is approved here. |

### 3.2 Public data: access is not permission, and labels are not interchangeable

Primary pages were checked on 2026-11-08. No archives were downloaded or inspected. A reachable landing page, paper or password screen is **not verified usable download access**. Code, annotations, raw media, model weights and derivative-model rights can have different terms. Resolve intended training, evaluation, distribution and commercial uses separately; refer ambiguous terms for qualified review.

| Dataset | Scale, coverage and labels | Fresh access / licensing evidence | Permitted planning role |
| --- | --- | --- | --- |
| RepCount | 1,451 published videos/19,280 cycles; Part A 1,041, Part B 410. RGB, total counts and cycle endpoints; no verified phase reversals/deviation labels | [Dataset page](https://svip-lab.github.io/dataset/RepCount_dataset.html) reachable; OneDrive reaches password gate, archive unverified. [Authors](https://github.com/SvipRepetitionCounting/TransRAC/issues/44) no longer release Part B raw MP4. [Code](https://github.com/SvipRepetitionCounting/TransRAC) Apache-2.0 does not establish distinct video rights | Auxiliary repetition experiment after access/terms clearance; not a six-lift label source. |
| Countix | 8,757 clips: 4,588 train/1,450 validation/2,719 test. Repetitive activity, segment plus count; not each rep boundary | [Authors/project](https://sites.google.com/view/repnet), [paper](https://arxiv.org/abs/2006.15418). Binary archive not inspected; dataset/upstream video permissions unresolved | Periodicity/count research; cannot supply detailed phases or deviations. |
| Fitness-AQA | Back squat, barbell row, overhead press. Includes 2,260 overhead-press videos and 6,490 row images; subsets mix modalities and are not independent subjects | [Repository](https://github.com/ParitoshParmar/Fitness-AQA) confirms access request/noncommercial restriction. Full [PDF terms](https://github.com/ParitoshParmar/Fitness-AQA/blob/main/fitness_aqa_dataset_license.pdf) could not be extracted; derivative-model rights unresolved; no access requested | Optional restricted overhead-press research after permission review. Barbell row is not seated cable row. |
| UI-PRMD | Ten people/ten rehab movements; nominal 2,000 correct/suboptimal repetitions, with missing-data caveats. Numerical Vicon/Kinect joints and segmented repetitions | [Author page](https://www.idahofallshighered.org/vakanski/ui-prmd.html) reachable and declares PDDL; archive redirect inaccessible to this audit, usable download unverified | Training-pipeline debugging once acquired; deliberately suboptimal rehab motions are not real-gym quality labels. |
| KIMORE | 78 people/five rehabilitation exercises; RGB/depth/skeletons and clinical scores | [Paper](https://pubmed.ncbi.nlm.nih.gov/31217121/) establishes domain/scale; current institutional archive and terms unverified | Optional follow-up, not a target-domain dependency. |
| FineGym v1.0 | 303 gymnastics recordings, 4,883 events/32,697 sub-actions; temporal hierarchical labels | [Authors](https://sdolivia.github.io/FineGym/) specify CC BY-NC 4.0 annotations; original video rights separate; usable local archive not verified | Low immediate relevance; gymnastics is not strength-training validation. |
| InfiniteForm / InfiniteRep | InfiniteForm: 60,000 synthetic still images/15 categories, keypoints/occlusion. InfiniteRep original manifest not verified | [InfiniteForm paper](https://arxiv.org/abs/2110.01330) declares CC BY 4.0; official repository link returned 404. InfiniteRep original distribution/license unverified | Still images cannot supply phase sequences; no dependency on inaccessible synthetic archives. |

The older [vision search notes](../research/2026-11-08-vision-data-and-models.md) explicitly report search-result summaries, not tested datasets. Their blanket claims about absent exercise models, universal phone suitability and InfiniteRep licensing are not established evidence. The safer statement is that no source verified here satisfies the complete GymBro target, rights and deployment contract. Preserve the historical notes; use the dated evidence above for new decisions.

| Target exercise | Verified public target-label coverage | Custom evidence gap |
| --- | --- | --- |
| Bench press | No suitable accessible, cleared phase/deviation corpus verified | Side-view observations, temporal labels, bar/bench occlusion and participant/session diversity. |
| Machine chest press | No suitable target corpus verified | Machine geometry/seat variation, views and explicit press/return definitions. |
| Seated cable row | Generic rowing/barbell-row labels do not establish this movement | Cable setup, trunk/arm decoupling and pull/return labels. |
| Biceps curl | Broad activity/synthetic mentions do not establish usable target labels | Attachment/arm/view variants, temporal labels and real-gym transfer. |
| Triceps pushdown | No suitable target corpus verified | Cable attachment, wrist occlusion and extension/return labels. |
| Shoulder press | Fitness-AQA overhead press is related but restricted and not all variants | Intended variant/view, phase labels and separate target-device evaluation. |

Start with a consented custom bench annotation pilot. Record participant, session, original recording, exercise variant, view and provenance privately. Measure annotation/review minutes per video minute before estimating corpus effort. A pilot with only one lifter remains a personal-use case study. More windows do not create more independent people. Do not induce unsafe movements merely to generate deviation classes.

### 3.3 Architecture options must earn adoption

| Option | Main failure mechanism | Cheapest comparison / adoption rule |
| --- | --- | --- |
| State machine | Thresholds miss partial/slow/occluded cycles or count noise | Independent temporal labels; fixed development tuning; retain as transparent baseline/fallback. |
| Small supervised classifier | Framewise predictions fragment phases; feature shortcuts | Same features/splits as TCN; establishes whether learning temporal context adds value. |
| Compact TCN | Overfitting correlated windows; context too short; learned smoothing hides events | Frozen MediaPipe, masks/time deltas, bounded capacity/search; compare phase/event metrics and coverage on unseen people. |
| ST-GCN | Skeleton-layout mismatch; graph complexity without gain | Explicit MediaPipe graph and dense prediction head; [original action-recognition paper](https://arxiv.org/abs/1801.07455) is not lifting-quality validation. |
| Temporal Transformer | Capacity and context cost exceed label diversity | Attempt only after data/learning curves identify a limitation smaller models cannot solve. Attention weights do not prove explanation. |
| Video Transformer | RGB data/compute/privacy burden; equipment/background shortcuts | Require a documented useful pixel-dependent task and rights. [VideoMAE](https://arxiv.org/abs/2203.12602) pretraining does not supply target labels; [original license](https://raw.githubusercontent.com/MCG-NJU/VideoMAE/main/LICENSE) is not a blanket commercial grant. |
| Vision-language model | Fluent unsupported assessment; difficult calibration/localization | No core assessor adoption without task-specific independent evidence. Templates suffice for accepted measurements. |
| Diffusion | Plausible generated motion mistaken for observed evidence | Reject initially; [motion generation](https://arxiv.org/abs/2209.14916) is a different task from reliable measurement. |

### 3.4 Financial feasibility without invented prices

| Expense | Development / recurring | Necessity and postponement |
| --- | --- | --- |
| Collection, consent, annotation and independent review | Development; repeated as coverage grows | Essential effort for target claims; measure pilot throughput before recruiting/labeling at scale. No participant payment is assumed. |
| Training compute and storage | Development/experiment-dependent | Start with a tiny workload on available hardware; inventory hardware first. Paid GPU, licenses and larger disks need approval. |
| CPU/GPU hosting, bandwidth, temporary storage and monitoring | Recurring only if remote architecture is adopted | Postpone. Local inference has no cloud inference bill, but device/development costs remain. |
| Dataset license and legal/privacy review | Development, sometimes recurring | Terms review is essential before use; purchased datasets are optional, not assumed available. |
| Apple/Google enrollment and distribution | Annual/one-time enrollment plus possible operating costs | Official US reference: Apple USD 99/year, Google Play USD 25 one-time; regional terms, taxes, verification/testing requirements vary. Neither is needed to author/evaluate an offline model. |
| Mac access, real devices and profiling | Development/testing access | Representative physical tests are necessary before device claims. Native iOS tooling access is unresolved; free Safari feasibility can precede store enrollment. |

Fee sources checked 2026-11-08: [Apple membership](https://developer.apple.com/programs/whats-included/) and [Google Play registration](https://support.google.com/googleplay/android-developer/answer/6112435). These are references, not quotes or purchase authorization. No CPU/GPU price was selected or verified; do not insert a hosting estimate until a dated provider quote, region, instance type and billing terms are recorded.

Use consistent units: annotation hours = video minutes × measured annotation/review minutes per video minute ÷ 60. Experiment cost = billable compute hours × quoted hourly rate + storage/transfer + labor where valued. Monthly service cost = billed instance uptime + storage + transfer + monitoring + other measured charges. Cost/completed analysis = total attributable service cost ÷ successful analyses; include idle time, failures and cold starts, not just GPU kernel seconds. Approved one-time/time/recurring budgets and projected usage are **unknown**; G6 cannot pass without them.

## 4. Six-month pre-mortem

Assume six months have passed and the project has a sophisticated demo but no defensible AI result. The plausible chain is: public datasets were designed around before access/rights checks; a small private corpus could not support the intended labels; repeated windows inflated validation; bench wrists failed near reversals; larger models hid neither problem. A server was deployed before profiling, while physical iPhone behavior and annotation effort remained unknown. Attractive feedback then overstated visibility and confidence, undermining trust.

The alternative chain is operational: training and app features diverged; export changed masks/timestamps; model updates invalidated calibration; asynchronous results attached to a replaced clip; experiment artifacts leaked private traces; infrastructure subscriptions consumed the budget while a six-exercise expansion delayed a useful single-exercise result. Existing workout storage was unnecessarily coupled to prototype analysis.

The register below makes those mechanisms falsifiable. A failed experiment ends or narrows that branch; it does not require abandoning workout tracking, local playback, deterministic observations or the ML evaluation work already produced.

## 5. Prioritized risk register

Likelihood uses **Low / Medium / High / Unknown**. Unknown means the necessary experiment has not run; it is not Medium and not proof of a likely failure. Impact is Low / Medium / High / **Critical**, relative to the dependent commitment. Critical means a privacy/data-loss violation or a blocker that can invalidate the intended ML strategy.

Priority is ordinal: **P0** for unresolved Critical dependencies before the affected major investment; **P1** for High impacts before dependent expansion/integration; **P2** for bounded Medium impacts. Known exposure can raise priority; a speculative likelihood cannot lower Critical impact. Conditional remote risks block remote work, not local experiments. Register status is Open, Conditional-open, Mitigated-with-evidence, Accepted-with-owner, or Closed; acceptance never substitutes for a failed scientific gate.

Each table includes the requested fields; experiment IDs resolve to Section 10. All findings distinguish evidence from inferred consequences. Wasted-work ranges are qualitative because staffing/effort budgets are not established.

### R01 — Data access and intended-use rights

| Field | Assessment |
| --- | --- |
| Risk ID | R01 |
| Category / failure scenario | A/G: build a training pipeline around inaccessible recordings or terms that prohibit the intended use. |
| Evidence | Verified access/rights limitations in Section 3.2; code licenses do not establish raw-video or derivative-model rights. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Open. |
| Early warnings | Password/request gates, dead archives, missing subject IDs, ambiguous weight/data terms, no provenance record. |
| Cheapest validation / objective pass-fail | E1: obtain a small usable sample lawfully and record intended-use terms; pass only with verified access and a defensible permission basis for the specific experiment. Ambiguity fails the dependency, not the project. |
| Fallback / wasted work / continuing evidence | Use consented custom data or a cleared numerical pilot. Avoid wasting the entire dataset-specific extractor/training branch. Continue only with access/rights evidence recorded. |
| Reassessment trigger | New source, redistribution, commercial deployment, released weights or changed terms. |

### R02 — Insufficient independent participants and annotation capacity

| Field | Assessment |
| --- | --- |
| Risk ID | R02 |
| Category / failure scenario | A/H: many frames from one person look like abundant data, but recruitment/annotation cannot support unseen-person learning. |
| Evidence | Verified: no usable target corpus or recruiting commitment is recorded. Inference: six-exercise coverage multiplies collection conditions. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Open. |
| Early warnings | Reused sessions dominate; no test-only people; annotation backlog grows; rare labels appear in one participant only. |
| Cheapest validation / objective pass-fail | E1/E2: inventory consenting participants, sessions and pilot annotation throughput; pass when an approved study scope is achievable within approved time/budget and has independent evaluation groups. Sample adequacy remains an empirical learning-curve question. |
| Fallback / wasted work / continuing evidence | Narrow to one exercise/task, personal-use study or deterministic tool. Avoid months of unsupported high-capacity training. Continue with recruitment feasibility, per-person support and measured annotation effort. |
| Reassessment trigger | Missing classes/people, stalled recruitment, new exercise or intended population. |

### R03 — Undefined or inconsistent learning labels

| Field | Assessment |
| --- | --- |
| Risk ID | R03 |
| Category / failure scenario | B/J: annotators disagree on reversals/phases or use subjective quality labels; model success is not measurable. |
| Evidence | Verified: no annotation protocol or agreement study exists; exercise identity/count labels do not supply phase/deviation truth. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Open. |
| Early warnings | Adjudication depends on model output; phase meanings change by exercise; unsupported intervals are forced into labels. |
| Cheapest validation / objective pass-fail | E2: blind double-annotation, event matching and timing/agreement analysis under a predeclared rubric. G2 requires chosen tolerances and sufficient agreement; unresolved tolerances cannot pass. |
| Fallback / wasted work / continuing evidence | Simplify to count/boundary labels, retain unknowns or report descriptive measurements. Avoid wasting the whole supervised task and expert-labeling budget. Continue only with stable definitions and agreement evidence. |
| Reassessment trigger | Label revision, systematic disagreement, deviation classification or a different exercise/view. |

### R04 — Pose loses the evidence needed at critical moments

| Field | Assessment |
| --- | --- |
| Risk ID | R04 |
| Category / failure scenario | C/J: bar/bench/body occlusion or perspective corrupts wrist/elbow observations near reversal; a temporal model invents a plausible cycle. |
| Evidence | Verified: model estimates and explicit missingness exist; no human-bench acceptance exists. Occlusion severity in target footage is unresolved. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Open. |
| Early warnings | Wrong limb identity, wrist jumps, invisible bottoms, image-plane angles change with view more than movement. |
| Cheapest validation / objective pass-fail | E3: inspect and independently label visibility/event windows; compare task errors with availability. Pass only for a capture contract whose critical events are sufficiently observable under approved criteria. |
| Fallback / wasted work / continuing evidence | Narrow view/measurements, abstain, or test curl as an explicitly separate feasibility task. RGB/alternative pose is a new evidence-driven branch, not an automatic upload fallback. Avoid wasted downstream modeling/feedback. |
| Reassessment trigger | New view, equipment, extractor, camera motion or recurring error concentrated at missing landmarks. |

### R05 — Leakage and circular references inflate evaluation

| Field | Assessment |
| --- | --- |
| Risk ID | R05 |
| Category / failure scenario | A/B/I: overlapping windows, same people or rule-generated labels contaminate the test; apparent improvement is imitation or memorization. |
| Evidence | Verified: source videos generate correlated observations; current source tests do not establish subject-separated ML evaluation. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Random frame splits, duplicate uploads, normalization fit globally, test tuning, no recording/participant identity. |
| Cheapest validation / objective pass-fail | E5: audit group/source manifests and label provenance before windows; pass with no known cross-partition participant/recording/derived-copy overlap and an untouched independent test protocol. Unknown public identities limit claims. |
| Fallback / wasted work / continuing evidence | Re-split/relabel/retrain and retract invalid metrics; report recording-separated scope if identities unknown. Avoid invalidating every resume/product accuracy claim. |
| Reassessment trigger | New data, pseudo-labels, augmentation, pretraining overlap or benchmark revision. |

### R06 — Learned model adds no value or overfits

| Field | Assessment |
| --- | --- |
| Risk ID | R06 |
| Category / failure scenario | D/B: TCN/ST-GCN wins training loss but loses unseen-person events/coverage or merely duplicates a simple rule. |
| Evidence | Verified: no learned results; architecture papers validate other tasks, not GymBro. Low target diversity is unresolved. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Large train/test gap, seed instability, gains vanish against a tuned small classifier, larger capacity hurts. |
| Cheapest validation / objective pass-fail | E7: fixed-budget baseline/TCN experiment with identical splits and participant-level variability. Adopt only if the predeclared useful-improvement criterion passes without unacceptable regressions. |
| Fallback / wasted work / continuing evidence | Ship deterministic analysis, retain rigorous negative ML result, reduce capacity or acquire targeted labels. Stop larger-model search; avoid transformer/video-model escalation without evidence. |
| Reassessment trigger | More independent data, changed task or documented baseline failure. |

### R07 — Timestamp and sampling errors invalidate tempo

| Field | Assessment |
| --- | --- |
| Risk ID | R07 |
| Category / failure scenario | C/E/I: requested seek times are mistaken for decoded-frame times; sampling misses brief phases; smoother curves imply false timing precision. |
| Evidence | Verified: `currentTime` contract and target sampling rate in PoseEngine; display interpolation is not additional observed evidence. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Duplicate frames at different times, codec-dependent offset, large event shifts under 10/15/30 Hz sampling. |
| Cheapest validation / objective pass-fail | E4/E6: known-timing non-human clip plus permitted annotated movement; compare extraction/event timing with declared tolerance and sampling interval. Unmeasured frame accuracy fails precise-timing claims. |
| Fallback / wasted work / continuing evidence | Report coarser timing bounds, improve decoding adapter or withhold tempo. Preserve original timestamps/masks. Avoid invalidating temporal labels and optimization comparisons. |
| Reassessment trigger | Decoder, codec, runtime, frame sampler or timing-related feature changes. |

### R08 — Physical-phone processing is impractical

| Field | Assessment |
| --- | --- |
| Risk ID | R08 |
| Category / failure scenario | E/H: synchronous inference/seeking stalls UI, exhausts process/GPU memory or throttles; simulator success hides device failure. |
| Evidence | Verified: main-thread inference, per-job initialization and no physical-device benchmarks; native tooling/device access limited. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Open for phone inference commitment. |
| Early warnings | Tab/app termination, long stalls, increasing repeated-run latency, large cold start, thermal warning or cancellation delay. |
| Cheapest validation / objective pass-fail | E4 then E8: profile existing pipeline on user-present iPhone before rewrite; pass the agreed end-to-end latency, responsiveness, memory and repeated-workload/energy envelope on named devices. Missing measurements remain Unknown. |
| Fallback / wasted work / continuing evidence | Shorter/lower-resolution bounded clips, smaller supported pose model, lower sampling, worker/native spike, or honest desktop prototype. Remote inference needs separate approval. Avoid a full mobile runtime rewrite before profiling. |
| Reassessment trigger | Target OS/device/browser, model, delegate, workload or native adapter changes. |

### R09 — Training-serving feature skew and version mismatch

| Field | Assessment |
| --- | --- |
| Risk ID | R09 |
| Category / failure scenario | I/D: Python and TypeScript disagree on angles, units, masks, normalization or timestamp semantics; model accepts incompatible features. |
| Evidence | Verified: current geometry has pixel/aspect/missingness contracts; proposed Python/ONNX path is absent. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Offline/app prediction mismatch, zero-filled absent joints, different near-side selection or unseen extractor upgrade. |
| Cheapest validation / objective pass-fail | E6: synthetic cross-runtime golden inputs, output tolerances and explicit version rejection; no incompatible fixture silently accepted. Task-level parity must also pass G4/G5. |
| Fallback / wasted work / continuing evidence | Freeze extractor/features, share specification and reject incompatible models; retrain/recalibrate deliberately. Avoid retraining and app rewrite after integration. |
| Reassessment trigger | Feature/pose/runtime/model/export change, schema evolution or new exercise. |

### R10 — Confidence and feedback overstate evidence

| Field | Assessment |
| --- | --- |
| Risk ID | R10 |
| Category / failure scenario | C/J: visibility or softmax is displayed as technique confidence; hallucinated ROM, force, safety or muscle claims reach users. |
| Evidence | Verified: existing code distinguishes availability/image-plane estimates; no calibrated prediction or validated biomechanical reference exists. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 for learned feedback release. |
| Early warnings | Numeric form score, probability without target definition, smooth gap-filled extrema, LLM conclusions lacking source events. |
| Cheapest validation / objective pass-fail | E3/E10: trace every factual statement to accepted measurements/evaluated predictions; unsupported test cases must yield unavailable. G8 also requires agreed false-acceptance/coverage limits. |
| Fallback / wasted work / continuing evidence | Evidence-linked templates, quality flags and abstention; withhold deviation claims. Avoid product trust loss and invalid scientific/resume claims. |
| Reassessment trigger | New label, calibration set, model, audience, feedback wording or view. |

### R11 — Privacy and consent boundaries are crossed

| Field | Assessment |
| --- | --- |
| Risk ID | R11 |
| Category / failure scenario | G: pose/video reaches a server, public Git, telemetry or training reuse without the relevant permission or deletion policy. |
| Evidence | Verified: accepted local-media/session boundaries; pose is not necessarily anonymous; existing record sync is separate. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 for collection/transmission/retention changes. |
| Early warnings | Experiment tracker uploads artifacts, debug request bodies, public CI captures, consent covers inference but not training reuse. |
| Cheapest validation / objective pass-fail | E1/E10: data-flow and consent inventory plus synthetic network/logging audit. Pass only for explicitly authorized flows, no unexpected media/pose egress and documented retention/deletion ownership. |
| Fallback / wasted work / continuing evidence | Keep local/transient; use synthetic fixtures; exclude unconsented recordings. No anonymization promise. Avoid privacy exposure and unusable training artifacts. |
| Reassessment trigger | Any destination, telemetry, collaborator, retention, participant population or training-reuse change. |

### R12 — GPU service costs more and responds slower

| Field | Assessment |
| --- | --- |
| Risk ID | R12 |
| Category / failure scenario | F/H: tiny pose model is served on idle GPU; cold starts, network and queues outweigh model acceleration. |
| Evidence | Verified: no CPU/CUDA workload measurements or recurring budget; training GPU needs do not imply inference GPU needs. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Conditional-open; no remote service adopted. |
| Early warnings | GPU chosen before CPU baseline, cost calculated only from kernel time, batching wait omitted, no user-volume estimate. |
| Cheapest validation / objective pass-fail | E8: local CPU/CUDA/ONNX benchmark first; G6 requires dated prices, realistic utilization and approved budget including idle/failure costs. Missing quote/budget cannot pass. |
| Fallback / wasted work / continuing evidence | Local or CPU inference, no always-on service. Avoid recurring spend and unnecessary serving operations. Continue remote only for measured useful advantage. |
| Reassessment trigger | Model/workload, concurrency, provider price, usage forecast or budget changes. |

### R13 — Prototype analysis damages workout/session reliability

| Field | Assessment |
| --- | --- |
| Risk ID | R13 |
| Category / failure scenario | I/E: new jobs overwrite newer clips, block logging, leak media or mix experimental data into durable workout records. |
| Evidence | Verified: current session ownership, media leases, revision-checked library and native cancellation; analysis persistence remains unapproved. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 for integration/persistence changes. |
| Early warnings | Late callback updates removed clip, account switch retains predictions, crash leaves library uncertain, model failure prevents logging. |
| Cheapest validation / objective pass-fail | E6/E8: synthetic delayed jobs, removal/account/background transitions and failed saves. Pass with zero stale attachment, unintended persistence or lost-workout cases in declared scenarios. |
| Fallback / wasted work / continuing evidence | Keep inference isolated/session-only; fail analysis independently; preserve established workout store. Avoid recovery/migration rewrite and data loss. |
| Reassessment trigger | Worker/native/network jobs, account integration, persistence or lifecycle changes. |

### R14 — Runtime/export/quantization is incompatible

| Field | Assessment |
| --- | --- |
| Risk ID | R14 |
| Category / failure scenario | D/E/I: ONNX export succeeds but masks/dynamic lengths/operators differ; GPU provider unsupported; INT8 reduces accuracy or is slower. |
| Evidence | Verified: ONNX web WASM/GPU support differs; quantization needs representative calibration and target-hardware tests; current app has no ONNX path. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Only fixed-length smoke test, provider fallback hidden, FP32/INT8 task drift, model bundle assumed freely replaceable. |
| Cheapest validation / objective pass-fail | E6/E8: representative shape/mask parity, task metrics and target-device timings; pass chosen numerical/task tolerances and useful performance criterion, not file creation alone. |
| Fallback / wasted work / continuing evidence | Retain PyTorch FP32 reference, simpler supported operators or existing deterministic path; avoid rewriting around an untested runtime. |
| Reassessment trigger | Exporter/opset/provider, runtime/model, tensor precision, OS or device changes. |

### R15 — Six exercises invalidate a universal representation

| Field | Assessment |
| --- | --- |
| Risk ID | R15 |
| Category / failure scenario | A/C/I: elbow angle and one side view are assumed sufficient for every movement; shared pooled accuracy hides failures by exercise/equipment. |
| Evidence | Verified: original six-exercise draft used elbow-primary/side-view assumptions; it now requires revision. Target variants and public labels differ. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Trunk sway counted as cable pull, machine geometry changes range, shoulder-press symmetry inferred from side view. |
| Cheapest validation / objective pass-fail | E9: add one materially different exercise with its own feature/view/label contract; pass per-exercise criteria without breaking existing results or changing raw observation semantics. |
| Fallback / wasted work / continuing evidence | Separate heads/adapters/models or narrower coverage; preserve shared infrastructure only where supported. Avoid six analyzers built on one untested assumption. |
| Reassessment trigger | Exercise, attachment, view, population or equipment variant added. |

### R16 — AI provides no useful benefit over video review

| Field | Assessment |
| --- | --- |
| Risk ID | R16 |
| Category / failure scenario | J: accurate labels add clutter, frequent abstention or wrong timestamps; users review sets no better than with ordinary playback. |
| Evidence | Verified: no user-value study or validated human-feedback workflow exists; technical metrics alone do not establish usefulness. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Users cannot explain an observation, ignore overlays, mistake image-plane estimates for coaching, or take longer to find events. |
| Cheapest validation / objective pass-fail | E10: small consented comparison of playback versus event-linked review, with task accuracy/time and comprehension; pass predeclared product-value and misunderstanding limits. |
| Fallback / wasted work / continuing evidence | Improve navigation, summaries and visible evidence; remove unsupported feedback. Avoid polishing an unused model feature. |
| Reassessment trigger | New feedback, presentation, audience or materially different rejection rate. |

### R17 — Experiments cannot be reproduced or rolled back

| Field | Assessment |
| --- | --- |
| Risk ID | R17 |
| Category / failure scenario | I: best checkpoint lacks extraction/data/calibration provenance; updated model silently changes outcomes or rollback loads incompatible features. |
| Evidence | Verified: no model experiment registry/artifact contract exists; pretrained assets already require controlled compatibility. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | Unrecorded manual preprocessing, latest-only filenames, calibration reused after retraining, no reproducible split. |
| Cheapest validation / objective pass-fail | E5/E6: replay one reference run from versioned manifests and switch model versions using compatibility checks; outputs/metrics meet declared reproducibility tolerance. |
| Fallback / wasted work / continuing evidence | Freeze known artifact and baseline; invalidate untraceable result; rebuild minimal manifest. Avoid losing all comparison evidence. |
| Reassessment trigger | Model/data/annotation/config/runtime change or model rollback. |

### R18 — Scope and hidden costs exhaust solo capacity

| Field | Assessment |
| --- | --- |
| Risk ID | R18 |
| Category / failure scenario | H/I: six exercises, several model families, native work and servers proceed before existential experiments; annotation/tooling time exceeds budget. |
| Evidence | Verified: broad ambitions, absent cost/time limits and limited physical-device/tooling access; actual effort unknown. |
| Likelihood / impact / priority / current status | Unknown / High / P1 / Open. |
| Early warnings | More dependencies than completed experiments, subscription renewals, repeated model searches without new evidence. |
| Cheapest validation / objective pass-fail | E1/E2 and Section 3.4: measure pilot effort, set user-owned time/spend caps and one next experiment. Pass a feasible bounded plan; no invented schedule or free-credit assumption. |
| Fallback / wasted work / continuing evidence | Finish one-exercise local study; defer store release, server and exotic models. Avoid months of parallel unfinished work. |
| Reassessment trigger | Budget/time change, new paid dependency, recruitment delay or missed experiment cap. |

### R19 — Remote service mishandles identities, retention or overload

| Field | Assessment |
| --- | --- |
| Risk ID | R19 |
| Category / failure scenario | F/G: stale/foreign result is returned, bodies are logged, queue grows unbounded, retries duplicate paid work, deletion excludes retained traces. |
| Evidence | Verified: no remote analysis service exists; existing Supabase account isolation is not proof of a future inference endpoint's controls. |
| Likelihood / impact / priority / current status | Unknown / Critical / P0 / Conditional-open; remote analysis not adopted. |
| Early warnings | Unbounded sequences/queues, shared public result IDs, one CUDA model per web worker, no retention owner or logout cancellation. |
| Cheapest validation / objective pass-fail | E6/E8/E10 after explicit architecture approval: synthetic tenancy, malformed/oversized requests, overload, retry and deletion tests. Zero cross-account result/payload exposure; bounded resources and agreed error/latency budgets required. |
| Fallback / wasted work / continuing evidence | No remote analysis; local reference or bounded CPU prototype without human payloads. Avoid privacy/security incidents and operational rewrite. |
| Reassessment trigger | Any remote implementation, authentication, logging, retry, storage or deployment change. |

## 6. Engineering go/no-go gates

**All gates are currently NOT RUN or unresolved; none is passed by this document.** Gate IDs describe evidence dependencies, not a rigid waterfall: cheap phone feasibility should run alongside data/label investigation. Remote economics is conditional and is not required to continue a local study.

Before running final evaluation, record a protocol with task/capture scope, participant/source split, metric definitions, tolerances, useful-improvement margin, false-acceptance/coverage limits, device budgets and allowed experiment effort. The user owns product/financial limits; the engineer proposes evidence-based measurement tolerances. Prior chat numbers are illustrative proposals, not accepted thresholds or scientific standards. An unset required threshold means **decision pending**, never pass. Do not choose thresholds after examining the locked test; changes require a new protocol/test version and transparent reporting.

### G1 — Training data availability: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | One narrow task/capture contract; intended-use definition; candidate consented recordings or verified source sample; participant/session inventory. |
| Experiment / metrics | E1: verify access, provenance/permissions and usable fields; inspect missing/corrupt data; estimate label effort and independent support by people/sessions. |
| Success / failure | Pass with usable, permitted data and a feasible approved plan for independent labels/evaluation at the chosen model scope. Fail if required rights/access or independent evaluation groups cannot be secured; raw frame count alone cannot pass. |
| Fallback / work blocked | Narrow labels/exercise, consented custom corpus, numerical pilot or deterministic project. Do not build around inaccessible data, purchase infrastructure or launch high-capacity/multi-exercise training on that dependency. |

### G2 — Label reliability: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | G1 pilot, written phases/events/unknown rules; two independent annotators and agreed timing/agreement criteria. |
| Experiment / metrics | E2: annotate without model suggestions; match events, compare phase intervals, timing errors, disagreement and annotation time. Adjudicate ambiguous definitions before expansion. |
| Success / failure | Pass the predeclared agreement/timing limits and a rubric that preserves unobservable cases. Fail if essential events cannot be consistently seen or labels depend on model/rule outputs. No chosen limits means decision pending. |
| Fallback / work blocked | Count-only, coarser events or descriptive observations; acquire a separate expert protocol for deviations. Do not train/release subjective technique classifiers or scale annotation before the label task passes. |

### G3 — Baseline feasibility: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | G1/G2, frozen extractor/features, source/participant-separated development/test manifests and defined event/phase metrics. |
| Experiment / metrics | E3/E5: raw peak baseline then validity-aware state machine; tune only on development. Report counts, one-to-one event F1, timing, phase metrics and accepted coverage. |
| Success / failure | Pass reproducible replay and independently measured baseline performance under the agreed capture contract. Baseline need not achieve product release quality; poor but honest performance identifies a research problem. Fail invalid references/leakage or insufficient observable signal. |
| Fallback / work blocked | Fix dataset/evaluator or narrow observable task. No larger-model claims, optimized model adoption or expansion on an invalid benchmark. |

### G4 — Learned-model value: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | G3; approved bounded training experiment, sufficient development labels, independent held-out people and fixed useful-improvement/regression criteria. |
| Experiment / metrics | E7: small classifier/TCN against state machine under identical splits/tuning budgets; ablate masks/context/normalization; repeat seeds and report participant-level variability. |
| Success / failure | Adopt only if task improvement exceeds the predeclared useful margin without unacceptable coverage, calibration or subgroup regressions. A noisy one-run gain cannot pass. Failure/insufficient evidence stops model adoption, not negative-result reporting. |
| Fallback / work blocked | Keep deterministic product and reproducible study; seek targeted data or simpler model. Do not escalate to ST-GCN/Transformer/RGB service merely because TCN lost. |

### G5 — Real-device feasibility: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | User-present supported phone access, permitted inputs, existing phone plan, named OS/runtime/model/delegate/codec and approved latency/memory/energy/responsiveness budgets. |
| Experiment / metrics | E4/E8: full decode-to-result cold/warm runs, repeated workload, cancellation/background, offline/model-cache behavior; process memory and energy/thermal tools where available. Separate pose from temporal cost. |
| Success / failure | Pass agreed end-to-end budgets on the named supported devices and interruption scenarios. Missing memory/power tooling limits claims; no desktop/simulator substitution. A single iPhone cannot establish Android or low-end support. |
| Fallback / work blocked | Bounded smaller workloads/model/sampling, worker/native spike or desktop-only scope. No runtime rewrite, phone-performance claim or broad supported-device promise before relevant evidence. |

### G6 — Deployment economics: CONDITIONAL / NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | Explicit remote-inference decision if applicable; useful model; CPU/local baseline; projected workload, approved recurring budget and dated provider quotes. |
| Experiment / metrics | E8: compare CPU/CUDA/ONNX at realistic concurrency and cold starts, including network/queue/loading; calculate successful-analysis cost under low/expected/peak utilization. |
| Success / failure | Pass useful latency/throughput plus approved monthly/per-analysis limits, failure handling and data-governance requirements. Unknown budget/pricing cannot pass. If local-only is selected, record NOT APPLICABLE with scope/evidence, not Passed. |
| Fallback / work blocked | Local or CPU inference; postpone hosting. No paid resources, always-on GPU, billing commitment or human remote payloads before approval and applicable gates. |

### G7 — Multi-exercise generalization: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | Validated first-exercise contracts; a second materially different exercise with its own annotations, view and equipment definitions. |
| Experiment / metrics | E9: compare reuse versus separate feature/head adapters; evaluate each exercise and old regression set independently. |
| Success / failure | Pass the new exercise's predeclared metrics and compatibility/regression criteria. Pooled accuracy or successful registry wiring cannot pass. Fail if required evidence is unavailable or shared assumptions invalidate either exercise. |
| Fallback / work blocked | Separate model/head or narrower supported variant; retain first exercise. Do not implement remaining four analyzers around an untested universal elbow/view rule. |

### G8 — Feedback credibility: NOT RUN

| Field | Gate requirement |
| --- | --- |
| Preconditions / required data | Accepted measurements or evaluated predictions, explicit probability targets if used, calibration data distinct from test and evidence-linked result schema. |
| Experiment / metrics | E10: verify timestamp/source traceability, unsupported-input abstention, risk versus coverage, calibration and user comprehension/value versus playback. |
| Success / failure | All factual statements have valid supporting evidence; no invented/medical/force/muscle claims; agreed false-acceptance, coverage and comprehension limits pass. A calibrated phase probability is not technique confidence. |
| Fallback / work blocked | Templates, neutral quality flags and unavailable reasons; suppress unsupported findings. No form grades, automatic deviation judgments or LLM assessment before relevant evidence. |

## 7. STOP CONDITIONS: DO NOT PROCEED WITHOUT EVIDENCE

| Stop condition | Stop this dependent work | Next action and preserved value |
| --- | --- | --- |
| Required data inaccessible, terms incompatible or derivative rights unresolved | Dataset-dependent training/deployment | Clear terms or switch to consented/cleared data; retain generic evaluator. |
| Labels inconsistent or critical events not visible | Supervised task and expanded annotation | Revise/coarsen rubric, label unknowns or choose count-only/measurement task. |
| Reference labels are the same heuristics being evaluated | Superiority/generalization claims | Obtain independent labels; describe pseudo-label imitation honestly. |
| Participant/recording leakage or final-test tuning discovered | Reported benchmark/model adoption | Invalidate affected result, re-split/retrain and version the protocol. |
| Model does not outperform baseline within the defined useful criterion | Production adoption and larger-model escalation | Keep deterministic analysis; investigate data/pose/context with a capped experiment. |
| Performance collapses on unseen people/conditions | Population/view claims and expansion | Narrow capture/population scope, acquire targeted independent data or withhold model. |
| Physical pipeline misses budgets or crashes/throttles | Mobile architecture commitment/release claim | Profile, reduce supported workload, test worker/native branch or retain desktop prototype. |
| GPU cost/latency has no justified advantage | GPU service/provisioning | Benchmark local/CPU; revise workload only with evidence and budget approval. |
| Uncertainty makes a measurement/prediction unsupported | That finding or rep measurement | Show unavailable and valid evidence only; do not count invisible cycles as known unmeasured reps. |
| Pose/video transmission violates accepted boundary | Remote feature, telemetry or artifact upload | Stay local; seek explicit architecture/privacy decision before a new flow. |
| Consent/deletion/security responsibility unresolved | Collection, reuse or remote release | Limit to synthetic/local authorized investigation; obtain qualified review where needed. |
| Complex component adds no measured product/engineering benefit | Its integration and maintenance commitment | Remove/defer it; preserve experiment findings and simpler working product. |

## 8. Fallback ladder and proposed architecture safeguards

Fallbacks preserve the project's value: local playback/overlay → validated projected measurements → deterministic events → learned events only where improved → narrowly labeled deviations only where evidence supports them. Fewer exercises or a documented personal-use study is preferable to unsupported generalized feedback. A failed TCN can still produce a strong dataset/evaluation/optimization study; it must not be described as successful learned inference.

Recommended boundaries below are design safeguards, not implemented interfaces or permission to change storage/network behavior.

| Boundary | Proposed minimum contract and invariant |
| --- | --- |
| Decoder → observations | Media time with provenance/precision, source dimensions, joint layout, extractor/model version, coordinates and explicit missingness. Detector clock is separate from video time. |
| Observations → features | Versioned normalization/side-selection/angle definitions, time deltas and masks; pixel aspect preserved. Reject incompatible layout/units; never claim perspective invariance. |
| Features → model | Schema/feature/model hashes, bounds, supported exercise/view, precision and sequence semantics. Frozen training reference; unsupported inputs fail visibly. |
| Model → evidence | Timestamped phase/event predictions, named calibration target/version, unknown reasons and supporting observations; predictions remain distinct from measurements. |
| Evidence → presentation | Factual templates with seek links and limitations; disagreement/abstention visible. No global form score or invented causes/forces/injury conclusions. |
| Jobs → session | Clip/job/account identity, cancellation, bounded resources and stale-result rejection; analysis failure never blocks local workout preservation. |
| Experiments → artifacts | Dataset/split/annotation hashes, code/config/seed, extractor/features/checkpoint/calibration/runtime versions and aggregate metrics. Private media/traces/participant manifests remain outside public Git/CI. |
| Optional service | Separate approved pose/feature policy, authentication/authorization, bounded request/queue, idempotent retry policy, transient retention/deletion and payload-free logs. No automatic training reuse. |
| Model update/rollback | Compatibility checks and task regression before promotion; load last compatible artifact or deterministic fallback. Do not require workout schema migration for an experimental model. |

Unsupported conditions initially include wrong exercise/view, multiple/ambiguous lifters, critical joints absent/outside image, excessive blur/occlusion, unstable camera or unavailable scale/reference, corrupt/unsupported media and input bounds exceeded. The complete supported capture contract still needs approval and empirical limits. Quality gates cannot guarantee detection of every unsupported condition; test false acceptance explicitly. Short interpolation is display-only unless separately labeled as inference; long gaps split evidence. Side-view footage does not establish bilateral symmetry; wrist motion is not bar/handle tracking; image-plane excursion is not anatomical ROM.

Browser inference is synchronous; a worker is a grounded option, but actual Safari/WKWebView and the pinned runtime must be tested. Native iOS MediaPipe supports CPU/Metal paths, not a general promise of NPU use. ONNX web WASM and GPU providers differ in operator support. Keep React/Capacitor and replace a bounded adapter only if profiling justifies it; do not rewrite the app to add technologies. Sources: [official pose worker](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/workers/pose-landmarker.worker.ts), [MediaPipe iOS setup](https://developers.google.com/edge/mediapipe/solutions/setup_ios), [ONNX web](https://onnxruntime.ai/docs/tutorials/web/), [ONNX mobile](https://onnxruntime.ai/docs/tutorials/mobile/).

## 9. Architecture decision policy and governance

1. Start with a named measurable problem, supported inputs and a falsifiable experiment; name the simpler alternative.
2. Verify data access, provenance and intended-use rights before making it an architectural dependency.
3. Establish independent labels and reproducible simple baselines before increasing model capacity.
4. Keep test participants/recordings and their derived windows out of tuning; constrain generalization claims to evaluated conditions.
5. Separate training compute, inference runtime and deployment location decisions.
6. Profile the complete physical-device path before committing to mobile acceleration/native migration.
7. Add servers, queues, batching or GPUs only for measured operational need and approved cost/privacy limits.
8. Version feature/observation/model/calibration contracts and reject incompatibility; preserve deterministic fallback/rollback.
9. Record experiment results, rejected alternatives, uncertainty and failed gates; do not present plans as results.
10. Preserve local media and session-only analysis unless explicitly reconsidered; keep workout records isolated.
11. Use evidence-linked feedback and explicit abstention; never infer forces, muscle activation or injury risk from ordinary pose output.
12. Reassess after material data/model/device/task changes and before release; risk closure requires referenced evidence, owner and scope.

Use the existing [DECISIONS.md](../DECISIONS.md) convention rather than a competing ADR directory. An architecture decision record (ADR) is needed for a consequential choice: network/retention boundary, model task/representation, data rights dependency, runtime migration, analysis persistence/schema, paid infrastructure or expanded view/exercise contract. Ordinary implementation details need no new ADR. Assign the next D-number only at integration; proposed records remain proposed until the user accepts their owned decisions.

```markdown
### D-next (branch-name): decision title
- Status/date: proposed | accepted | rejected | superseded; decision owner/provenance.
- Problem/scope: observable task, affected users and accepted constraints.
- Evidence: risk/gate IDs, dated experiment/config/data versions, results and limits.
- Alternatives: simpler baseline, local/remote/runtime options and rejection reasons.
- Choice/authority: what is authorized; what explicitly remains undecided.
- Consequences: privacy/consent/retention, cost/time, compatibility and maintenance.
- Validation: predeclared criteria, failure cases and required independent review.
- Fallback/rollback: safe previous behavior and conditions to revisit.
- Supersedes/reassess: linked decisions, owner and material change triggers.
```

Privacy/legal questions require qualified review for the intended jurisdictions and flows: rights to record/reuse identifiable people, minors, deletion/retention, consumer-health/biometric treatment, processors and product claims. HIPAA applicability cannot be assumed either way from the word fitness; FTC obligations can be relevant outside HIPAA. This document is not a compliance determination. Use [HHS health-app guidance](https://www.hhs.gov/hipaa/for-professionals/special-topics/health-apps/index.html) and [FTC Health Breach Notification Rule guidance](https://www.ftc.gov/business-guidance/resources/complying-ftcs-health-breach-notification-rule-0) to frame qualified review, not as proof of compliance.

## 10. Ten highest-value feasibility experiments

Order favors uncertainty removed per effort. Effort ranges below are planning estimates in engineer person-hours, not promises; exclude recruitment/access waits, participant time and purchased annotation. No experiment authorizes spending, new private-data transmission, phone/settings actions without coordination or application implementation beyond an approved step. Public reports contain permitted aggregates only.

### E1 — Access, provenance and collection feasibility (first)

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | At least one narrow task has a feasible, permitted data path; R01/R02/R11/R18. |
| Inputs / dependencies | Candidate terms/sample manifests; intended use; consent draft and participant/time inventory. No earlier gate; user controls collection permission. |
| Procedure / metrics | Audit a tiny actual sample when permitted, required fields, access failures, participant/session support and rights. Inventory available compute/device access and approved experiment limits. |
| Resources / effort | Existing machine and primary-source review; private storage only if authorized; 3–8 hours plus external access/consent waits. |
| Decision / fallback | G1: pass verified access/rights and feasible scoped independent evaluation; otherwise custom/cleared numerical data or narrower personal study. No complex training dependency before resolution. |

### E2 — Blind annotation agreement and labor pilot (first)

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | People can consistently label the intended events without algorithm suggestions; R02/R03/R18. |
| Inputs / dependencies | E1 permitted small target sample, rubric, two independent annotators, agreed event-matching tolerance. |
| Procedure / metrics | Independently label events/phases/unknowns; compare timing/interval agreement, disagreements and annotation/review minutes per video minute; revise rubric before scaling. |
| Resources / effort | Existing local playback/annotation tool after approval, annotator time; 4–12 engineer hours plus measured labeling time. |
| Decision / fallback | G2: pass predeclared agreement and effort limits; unset limits cannot pass. Simplify labels/count-only or abandon the unsupported label, not the whole project. |

### E3 — Critical-event pose observability (first, alongside E2)

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | Supported bench footage exposes enough evidence around reversal/boundary events; R04/R10/R15. |
| Inputs / dependencies | E1 consented footage, E2 event definitions and frozen current extractor; approved local-media handling. |
| Procedure / metrics | Inspect near-arm identity, critical-window missingness and projected landmarks; compare visible versus occluded event errors. Label genuinely unknown regions instead of filling them. |
| Resources / effort | Existing PC/local pipeline, no server; 4–10 hours plus permitted human review. |
| Decision / fallback | Pass the approved observable-event/coverage contract; fail if key events depend on hidden joints. Narrow capture/task, try a separate curl feasibility branch or investigate upstream pose evidence before training. |

### E4 — Early real-phone and timing spike (parallel existential check)

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | Existing decode/pose path is feasible enough to justify the proposed phone workflow; R07/R08. |
| Inputs / dependencies | User-present phone, existing acceptance plan, named device/runtime and agreed exploratory budgets; non-human known-timing clip first, permitted human sample separately. |
| Procedure / metrics | Measure initialization, seeks, pose and total time; check timestamp alignment, responsiveness, repeated workload, cancellation/background and offline behavior. Record unavailable memory/energy tools. |
| Resources / effort | Existing phone/PC, trusted coordinated connection; 3–8 hours plus scheduling. Native profiling needs compatible tooling access, not assumed available. |
| Decision / fallback | G5 preliminary feasibility only; no broad device pass. If unusable, cap workload or propose bounded worker/native investigation before full model integration. |

### E5 — Independent evaluator and deterministic baseline

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | A leakage-free reference reveals reproducible baseline strengths/failures; R05/R06/R17. |
| Inputs / dependencies | G1/G2, frozen source/participant split and features, approved bounded evaluator implementation. |
| Procedure / metrics | Raw peak baseline then filtered state machine; one-to-one event matching, phase/count/timing errors and coverage; audit duplicates and rerun identical manifest. |
| Resources / effort | CPU sufficient for evaluator; pose extraction cost measured; 8–20 hours excluding labels. |
| Decision / fallback | G3: pass valid reproducible benchmark; no useful signal redirects task. Fix invalid evaluator/splits before reporting any model win. |

### E6 — Feature, export and session-contract parity

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | Training and proposed runtime preserve features/timing/masks and reject stale/incompatible jobs; R07/R09/R13/R14/R17. |
| Inputs / dependencies | Versioned feature specification and synthetic golden cases; trained tiny/reference model for export portion; bounded implementation approval. |
| Procedure / metrics | Compare TS/Python and PyTorch/ONNX on variable lengths, gaps and precision; test version rejection, delayed results, account/clip changes and cancellation. |
| Resources / effort | Existing CPU; dependencies installed only in a later approved implementation step; 6–16 hours. |
| Decision / fallback | Pass predeclared numerical/task tolerances and zero stale/wrong-account attachment in the declared cases. Freeze reference/simplify operators or withhold integration on failure. |

### E7 — Bounded learned-model value test

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | TCN temporal context improves independent events/phases beyond simple baselines; R02/R05/R06. |
| Inputs / dependencies | G1–G3; E6 feature contract; approved capacity/search/time budget; independent labels and final-test protocol. |
| Procedure / metrics | Train small classifier and compact TCN; fixed-budget tuning, multiple seeds, masks/context/normalization ablations and participant-level results/uncertainty. |
| Resources / effort | Inventory CPU/GPU first; tiny training benchmark before paid compute; 12–30 engineer hours plus measured training runtime. |
| Decision / fallback | G4: pass predeclared useful gain and regression/coverage limits. If not, retain baseline, document negative result and target data/pose weakness; no automatic architecture escalation. |

### E8 — Inference, lifecycle and economics comparison

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | A supported runtime meets the full workload without unjustified server/GPU cost; R08/R12/R13/R14/R19. |
| Inputs / dependencies | E4/E6; useful reference model from E7; named target devices and approved budgets; remote branch requires explicit architecture decision. |
| Procedure / metrics | Compare CPU, available CUDA and ONNX, then justified worker/native options one factor at a time. Measure cold/warm p50/p95, extraction/model/queue/network, RAM/VRAM, repeated lifecycle and task parity. Price only from dated quotes. |
| Resources / effort | Existing hardware first; no paid deployment implied; 8–24 hours plus tooling/device access. |
| Decision / fallback | G5/G6: choose simplest passing path. Missing cost/device evidence blocks corresponding commitment; local/CPU/narrow workload preserves value. |

### E9 — Second-exercise transfer without a rewrite

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | Shared infrastructure supports a distinct exercise with explicit new semantics; R02/R09/R15. |
| Inputs / dependencies | First-exercise gates and approved second-exercise task; independent target annotations, equipment/view contract and old regression set. |
| Procedure / metrics | Add one exercise adapter/head only; compare shared versus separate features/models; report per-exercise events, phases, coverage and old-task regressions. |
| Resources / effort | Existing evaluator/model setup; 8–24 hours excluding new collection/annotation/training. |
| Decision / fallback | G7: pass agreed new-task and compatibility criteria. Keep separate models/heads or narrow coverage if reuse fails; do not build the remaining four first. |

### E10 — Feedback credibility and user-value check

| Field | Experiment |
| --- | --- |
| Hypothesis / risks | Evidence-linked review helps users without overclaiming or exposing private data; R10/R11/R16/R19. |
| Inputs / dependencies | Accepted observations/evaluated predictions, consented review participants, synthetic privacy failure cases and predeclared value/comprehension limits. |
| Procedure / metrics | Audit every sentence/source; test unavailable/contradictory inputs, calibration/error-coverage, network/logging boundaries; compare event-linked review with playback on review accuracy/time and understanding. |
| Resources / effort | Local prototype and reviewer time; 6–16 engineer hours plus participation; no LLM/API needed. |
| Decision / fallback | G8: pass traceability and agreed value/false-acceptance limits. Keep navigation/templates only, suppress claims, or remove unused model output on failure. |

## 11. Pre-implementation operational checklist

- [ ] Read current handoff, applicable instructions, accepted decisions and this register; identify task-dependent risk and gate IDs.
- [ ] State the smallest measurable task, why it matters, simpler alternative and fallback; preserve approved scope.
- [ ] Check for unresolved Critical dependencies. Do not start major dependent work; permit only a bounded, authorized experiment resolving them, with no implied spending/privacy exception.
- [ ] Verify dataset access, intended-use terms, provenance, consent and independent label/evaluation availability; mark unknowns explicitly.
- [ ] Record predeclared protocol/threshold owners before final-test inspection. Unset required criteria cannot produce a passing gate.
- [ ] Check compute/tool/device access and estimated effort; obtain user-owned time/spend decisions before commitments.
- [ ] Enumerate data flows, logging, retention/deletion and training reuse; preserve no-video-upload and session-only boundaries.
- [ ] Specify feature/model/calibration versions, compatibility, stale-job protection, rollback and offline behavior.
- [ ] Define focused tests, independent evaluation, required source review and actual-device checks; distinguish each evidence type.
- [ ] Plan supported failure cases and abstention; preserve workouts if analysis fails.
- [ ] Follow existing isolated-worktree/integration practice; keep private artifacts and personal paths out of public changes.
- [ ] At completion, record aggregate evidence, gate disposition, residual risks and next trigger here as needed; update handoff/status once, not after every explanation.

## 12. Open decisions, review triggers and gate records

Open user-owned decisions: initial task/capture contract and permitted participants; acceptable product accuracy/coverage/timing and device budgets; annotation/review resources; experiment time/financial caps; any retention/transmission or training-reuse policy; store/native tooling access. Open engineering questions: upstream pose observability, stable phase definitions, sufficient independent data, learned gain, supported mobile runtime and actual value versus playback.

Recommended order differs from the existing proposed six-exercise plan: **E1/E2/E3 and early E4 → E5/E6 → E7 → justified E8/integration → E10 before claims → E9 and further expansion**. Do not wait until all six analyzers exist to evaluate real footage. This is a recommendation for the next approved plan, not silent approval or replacement of D-061's pending design.

Reassess at gate decisions, experiment effort limits, before release, after material data/annotation/model/feature/runtime changes, new exercise/view/equipment/population, privacy flow changes or changed prices/budgets. Archive superseded assessments with rationale; do not overwrite failed experiments as if they passed.

For each future gate decision record: date, owner, scope, protocol/version, exact experiment evidence, metrics and denominators, agreed criteria, decision (Passed / Failed / Inconclusive / Not applicable), limitations, fallback and next trigger. A passing gate applies only to that scope/version. Record public-safe aggregates here or in STATUS; keep identifiable source artifacts in approved private storage with controlled access and deletion ownership.

| Gate | Current disposition | Missing evidence |
| --- | --- | --- |
| G1 data | NOT RUN | Usable cleared target sample, participant/evaluation plan, measured collection feasibility. |
| G2 labels | NOT RUN | Independent annotation agreement and chosen criteria. |
| G3 baseline | NOT RUN | Independent evaluator, frozen manifests and measured baseline. |
| G4 learned value | NOT RUN | Fair trained-model comparison and useful-improvement decision. |
| G5 devices | NOT RUN | Named physical-device end-to-end and lifecycle/resource evidence. |
| G6 economics | CONDITIONAL / NOT RUN | Architecture decision, workload, prices and approved budget; local-only decision can make remote scope not applicable. |
| G7 expansion | NOT RUN | Independently evaluated second exercise and regression evidence. |
| G8 feedback | NOT RUN | Traceability, calibration where used, abstention and user-value/comprehension study. |

Tooling note (D-062, 2026-11-09): offline `ml/` tooling now provides the
mechanics for E2 agreement reports, E5 evaluator/baselines, E6 elbow parity and
sampling checks, and E7 seeded TCN-versus-baseline comparison. It is tested
only on synthetic data, so every gate above remains NOT RUN.

## 13. Evidence references and research limits

Repository authority/source links are inline in Sections 1–2; detailed historical verification remains in [STATUS.md](../STATUS.md). Dataset checks and their failures are inline in Section 3. No archives, model weights, private clips or pose traces were downloaded/uploaded for this document. No application/dependency/schema/deployment changes or new performance tests were made. Source inspection is not real-device or scientific validation.

Additional primary references supporting the proposed experiments, not establishing GymBro results:

- [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker): estimated pose outputs and platform interfaces; world coordinates are not measured biomechanics.
- [MS-TCN](https://arxiv.org/abs/1903.01945): temporal segmentation architecture/metrics; target-domain performance remains untested.
- [Grouped evaluation](https://scikit-learn.org/stable/modules/cross_validation.html): separating related subjects/groups; unknown identities constrain claims.
- [Calibration](https://proceedings.mlr.press/v70/guo17a.html): temperature scaling baseline; calibration does not establish technique correctness or robustness to unseen conditions.
- [Skeleton privacy](https://arxiv.org/abs/2111.15129): reduced imagery exposure does not make pose sequences necessarily anonymous.
- [PyTorch ONNX tutorial](https://docs.pytorch.org/tutorials/beginner/onnx/export_simple_model_to_onnx_tutorial.html): compare exported execution, then validate task metrics.
- [ONNX quantization](https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html): representative calibration and hardware/accuracy caveats.
- [CUDA semantics](https://docs.pytorch.org/docs/main/notes/cuda.html): asynchronous GPU work needs appropriate timing/synchronization.
- [Model measurement](https://developers.google.com/edge/litert/models/measurement): initialization/steady-state/application measurements differ.
- [FastAPI deployment](https://fastapi.tiangolo.com/deployment/concepts/): multiple processes can duplicate resident model memory; serving is not a reason to add a GPU.
- [MLflow tracking](https://mlflow.org/docs/latest/ml/tracking/): local experiment tracking is possible; private artifact destinations must be controlled.

Research availability and prices can change. Recheck the original terms, actual archives, runtime support and quotes before their dependent implementation; a dated citation is not perpetual permission or compatibility evidence.
