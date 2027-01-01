# The 3D body: files, sources and licences

`src/body3d/` draws a sculpted man and woman with WebGL 2, the browser's direct
route to the graphics chip. The figures come from three packed files in
`public/models/body/`, which the app serves itself. Nothing is fetched from
another site.

| File | Holds | SHA-256 |
|------|-------|---------|
| `male.body` | the man, his waking pose and six squat poses | `e54eb14ffbfa9dbda9c5533494c97d0c52968b1f9dc3ddc3c0d7c449e4acb885` |
| `female.body` | the same for the woman | `74a8ed0bfca07767a06d58fd37d6cc125b4701fa69339bdb3aaff8fa3581b892` |
| `organs.body` | the heart and the brain | `8c1a3f9ac5471431eecc7774d0f8cfc1aff3ed50331155ebc362f9f6604084b6` |

## Sources and licences

- **Bodies:** Blender Studio Human Base Meshes v1.4.1, by Dan Ulrich and team.
  CC0, so no credit is required. Posed, clothed and given hair for this app.
- **Muscle map:** adapted from Z-Anatomy and BodyParts3D, CC BY-SA 4.0. Which
  point of the skin belongs to which muscle comes from there.
- **Heart and brain:** BodyParts3D, © The Database Center for Life Science, via
  open-anatomy-3d. CC BY 4.0. Simplified.

Because the muscle map is stored inside them, `male.body` and `female.body` are
shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
`organs.body` is shared under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The drawing code does
not contain that material. The credits are visible in the app under Help, and
must stay there while the files ship.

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
