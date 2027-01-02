# Repository automation

Inherit [root guidance](../AGENTS.md) and the mobile design/plan.

- Use standard GitHub-hosted runners; no larger runners, enrollment, signing
  credentials, store deployment or publishing steps.
- Mac minutes cost ten times Linux ones. Start a build only when its result is
  needed, and choose `iphone` before `all`. Build `all` after changing `ios/`,
  `android/` or the native dependencies, and before a release.
- Run the browser suite once on a finished branch. A full passing run of the same
  source elsewhere counts, so don't repeat it here.
- Pin third-party actions to verified commit SHAs; minimize token permissions and
  avoid credential persistence, unneeded caches and broad artifact paths.
- Keep artifacts limited to compiled prototypes and empty-shell verification.
  No workout footage, observations, private logs, SDK paths or signing material.
- Source generation, shared checks, native compilation, simulator startup and
  physical-device acceptance are separate evidence. Report each honestly.
