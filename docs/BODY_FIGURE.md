# The 3D body: files, sources and licences

`src/body3d/` draws a sculpted man and woman with WebGL 2, the browser's direct
route to the graphics chip. The figures come from three packed files in
`public/models/body/`, which the app serves itself. Nothing is fetched from
another site.

| File | Holds | SHA-256 |
|------|-------|---------|
| `male.body` | the man, his waking pose and six squat poses | `82bff0627c81135fdb5a1570eeb2c4d5a2f2515c8b638badcde0ebe80c83331b` |
| `female.body` | the same for the woman | `a89ad3d478b7913ef7ef93c15ae751caf41695c54831b5362369f48e5c8baedc` |
| `organs.body` | the heart and the brain | `8c1a3f9ac5471431eecc7774d0f8cfc1aff3ed50331155ebc362f9f6604084b6` |

## Sources and licences

- **Bodies:** Blender Studio Human Base Meshes v1.4.1, by Dan Ulrich and team.
  CC0, so no credit is required. Posed, clothed and given hair for this app.
- **Muscle areas:** drawn for Sorma as outlines on these bodies. They decide which
  point of the skin belongs to which muscle, and the slight swell of each muscle.
- **Joint weights:** ecorche-body, from MakeHuman. CC0. They decide how the skin
  follows each joint.
- **Heart and brain:** BodyParts3D, © The Database Center for Life Science, via
  open-anatomy-3d. CC BY 4.0. Simplified.

`organs.body` needs its credit under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The credits are visible
in the app under Help, and must stay there while the files ship.

Do not take muscle areas from another atlas or from an older copy of these files.
To change one, edit the outlines and repack.

## File format

A 4-byte length, a JSON description, then deflated numbers.
`src/body3d/figureFile.ts` reads it and explains the packing. Each figure has
three lists of triangles over the same points: about 36,000 for the whole body,
60,000 for closer views and 18,000 for the shadow. There is no list for a view
of the face alone; that needs about 105,000 and a repack.

The programs that made the files need the original sculptures and are not in
this repository.

## Changing or copying a figure

The hands were repaired and approved on 2026-12-27. An older copy later brought the
earlier hands back, so a test refuses any `.body` or `.figure` file whose SHA-256 is
not on this page. Before listing one:

1. Prefer these files over a new copy.
2. If a copy is needed, compare it standing, in metres, with `pointsMissingFrom` in
   `src/body3d/testSameBody.ts`, in a test that stays beside the copy.
3. Look at both hands up close, standing and in every lift, on the man and the woman.
   The checksum only shows that a file changed, not that it looks right.

## What has and has not been shown

On the user's iPhone in Safari, on 2026-12-27, the version before this one held
60 frames a second while waking and turning and about 55 in the squat, the lit
muscles and close views. The lighter shadows and closer views in this version
have not been timed on a phone, and neither has the installed app.
