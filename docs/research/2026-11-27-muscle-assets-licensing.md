# Muscle diagram and exercise data licensing

Checked 2026-11-27. This resolves the sources named by the deferred Task C;
it does not authorize the feature or incorporate any third-party assets.

## Diagram geometry

The historical handoff at `c24d9d58` points through
[openGym's notice](https://github.com/DuarteSantos8/openGym/blob/main/NOTICE.md)
to **melihcolpan/MuscleMap**, rather than other projects with the same name.
The upstream
[MIT license at revision d53ddf4](https://github.com/melihcolpan/MuscleMap/blob/d53ddf4d480b65979f1008b203e6b6eda0e67e54/LICENSE)
permits use, modification and redistribution subject to retaining its copyright
and permission notice. The
[MaleFrontPaths.swift source](https://github.com/melihcolpan/MuscleMap/blob/d53ddf4d480b65979f1008b203e6b6eda0e67e54/Sources/MuscleMap/Data/MaleFrontPaths.swift)
also identifies the path data as MIT licensed. Sibling sources are
`MaleBackPaths.swift`, `FemaleFrontPaths.swift` and `FemaleBackPaths.swift`.

If integration is separately approved, derive the geometry from the original
upstream source and record the actual conversion and subsetting. openGym's
own application code and muscle-map corrections are identified as AGPL in
its notice; an upstream MIT grant does not make those additions MIT.

## Exercise data and media

For **hasaneyldrm/exercises-dataset**, the pinned
[license](https://github.com/hasaneyldrm/exercises-dataset/blob/7455efae41b330c265e7cd4b78dfa848e7ce5ebd/LICENSE)
and [notice](https://github.com/hasaneyldrm/exercises-dataset/blob/7455efae41b330c265e7cd4b78dfa848e7ce5ebd/NOTICE.md)
separate non-media exercise data from exercise media. The non-media data has
MIT terms; preserve that license's exact wording, which includes data files.

The images and videos are excluded from that grant. The notice attributes
them to Gym visual and directs downstream users to obtain the rights their
use requires. Attribution and a public download are not substitutes for those
rights. No images, videos or human data were downloaded for this check.

## Prospective credits

These are preparation for a future, approved integration, not a statement that
the materials are already distributed by GymBro AI:

- MuscleMap diagram geometry: Copyright (c) 2026 Melih Colpan; MIT License;
  source revision `d53ddf4d480b65979f1008b203e6b6eda0e67e54`.
- Exercise dataset, non-media portions: Copyright (c) 2026 Hasan Emir Yıldırım;
  MIT License; source revision `7455efae41b330c265e7cd4b78dfa848e7ce5ebd`.

Before distributing copied material, include each applicable full upstream
license, including its permission notice and disclaimer, alongside the credits.
Check the selected files against these pinned revisions and record modifications
truthfully. Published license terms do not establish biomechanical validity or
guarantee that upstream owns every right it purports to grant.

Verified by Codex with an independent source-identification agent. The exact
runtime model identifier was not exposed. No assets or feature code were added.
