# The 3D body: files, sources and licences

`src/body3d/` draws a sculpted man and woman with WebGL 2, the browser's direct
route to the graphics chip. The figures come from packed files in
`public/models/body/`, which the app serves itself. Nothing is fetched from
another site.

| File | Holds | SHA-256 |
|------|-------|---------|
| `male.body` | the man, his waking pose and six squat poses | `f7cc4b7e6ee4704523a23ee2e39eeee6dec70f1b4de807583a071e3fade19468` |
| `female.body` | the same for the woman | `b6d850d12ff0edb7999d094b4c750ff16469809d5bdac5bd6ca918ac220d6a01` |
| `organs.body` | the heart and the brain | `8c1a3f9ac5471431eecc7774d0f8cfc1aff3ed50331155ebc362f9f6604084b6` |
| `male-shares.body` | how much each point of the man belongs to an arm and to the head, for reshaping | `b1dcdf2972299b1d3497843269b3381697a07480d085ad89277576b91089afef` |
| `female-shares.body` | the same for the woman | `f99f70c9f081f7f4998f7edd682f468a7a0bc9196cd29bad0b4b927c4266f4c9` |
| `male-bench.body` | the man's bench press in five poses | `72714b9d8afbda7aeedf5bbc95c499bcb63230286ec5c5b7fc44229323d41ce0` |
| `male-deadlift.body` | his deadlift in six poses | `ddd0b9c9d643fc6992e37dede03d9c4d151b3cb401eb0de5b94e51e3aaebd446` |
| `female-bench.body` | the woman's bench press in five poses | `9bcf044a066c324182d9968a9c9afd4b3576eefea4ed29ee581a8ff592283fe6` |
| `female-deadlift.body` | her deadlift in six poses | `c3161fabfc42f1257072fea1e71eb60658e744c70d1da0a3754406aebc46402a` |

A lift file holds only where each point of its own figure goes, so it must be made
again when the points of `male.body` or `female.body` change. The app opens one only
when Check your form replays that lift.

## Sources and licences

- **Bodies:** Blender Studio Human Base Meshes v1.4.1, by Dan Ulrich and team.
  CC0, so no credit is required. Posed, clothed and given hair for this app.
- **Muscle areas:** drawn for Sorma as outlines on these bodies. They decide which
  point of the skin belongs to which muscle, and the slight swell of each muscle.
- **Joint weights:** from MakeHuman, CC0, via ecorche-body. They decide how the skin
  follows each joint.
- **Arm and head shares:** those joint weights, copied to each point from the
  nearest point of the same sculpture. Below the wrist a whole hand counts as arm,
  because its repaired fingers lie nearest to the thigh.
- **Heart and brain:** BodyParts3D, © The Database Center for Life Science, via
  open-anatomy-3d. CC BY 4.0. Simplified.

`organs.body` needs its credit under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The credits are visible
in the app under Help, and must stay there while the files ship.

Do not take muscle areas from another atlas or from an older copy of these files.
To change one, edit the outlines and repack.

## The landing page's copies

`site/public/figures/` holds the same man and woman for the landing page, packed
differently: one file for each body, one for how its skin follows the joints, and
one for each of the squat, bench press and deadlift. The joint weights come from
MakeHuman (CC0). Their muscle areas are the same ones drawn for the app, and the
page's footer names the sources. They are not in the app, but the app's bench press
and deadlift are made from them.

For those, each point of the app's figure follows the 14 points of the page's skin
that lie nearest to it, both standing and in the squat. No point is more than 7 mm
from its nearest one. The hands are the app's own closed hand from the squat.
`src/body3d/liftPoses.test.ts` checks the hands and their distance from the bar.

Their hands come from the app's files. The page's skin has about six times as many
points, so the original sculpted hand was bent onto the approved one: no approved
point is more than 6 mm from a point of the page's skin, standing or in the squat.
In the bench press and deadlift the closed hand from the squat is set on the bar
and the arm follows it. The deadlift was posed again on 2026-12-31:
the bar used to pass through the legs. `site/figure/sameBody.test.ts` checks all of
this. Both hands were looked at up close, standing and in every lift, on both
figures. SHA-256 of the files that were looked at:

| File | SHA-256 |
| --- | --- |
| `female-bench.figure` | `6de9ceaa69c216d5d011b5751b744e79eea21ca686979efd75b2acead856d33d` |
| `female-deadlift.figure` | `58f3869ef9675c66bdbb9f22b4048a3191b76c336f3adb7bd33437a4275c3c14` |
| `female-rig.figure` | `000424823b11a4794bb71681405dcf9a69c0c438113a47b0c3f3205c9d4dde94` |
| `female-squat.figure` | `76cf0496d6a12ac6973f7aa3477223294b7deff41ad7e1b2726e0239c9ab71c7` |
| `female.figure` | `4445f8285bb28c41ba533bdd56df0488a57f506acdff7eac11a106d5c925b746` |
| `male-bench.figure` | `ec2e0eb2512a5c12a8a62c752abef74cf4f7ffb01efc7a4a9a20eba30292b3c5` |
| `male-deadlift.figure` | `ffe363962ed749be32e8e8e89f61d9e80b3457a683e818c28fdd66e449f0eedd` |
| `male-rig.figure` | `aaaed4856837bbb721952ee27712f4cfbcbd9f50ad325ae0389b96eb56e8c55b` |
| `male-squat.figure` | `8a091f6472aaea590140c7c9e905d071fb10d7b6699b6dcf54143305904b9513` |
| `male.figure` | `c3c47341859713ae3c9557888c354e6bd12122205005c2b417686b056b434569` |

## File format

A 4-byte length, a JSON description, then deflated numbers.
`src/body3d/figureFile.ts` reads it and explains the packing. Each figure has
three lists of triangles over the same points: about 36,000 for the whole body,
60,000 for closer views and 18,000 for the shadow. There is no list for a view
of the face alone; that needs about 105,000 and a repack.

The programs that made the files need the original sculptures and are not in
this repository.

## The fibers on lit muscles

`src/body3d/fibres.ts` lists how the fibers of each muscle run and draws them as a
chart, one sheet for each muscle, for both figures and for the landing page. The
skin looks the chart up at every pixel. Fiber directions used to be stored at the
points of the skin, and the fine lines then broke at the edge of every triangle and
looked jagged. Near the edge between two muscles the skin knows its place on both
sheets, so the edge runs smoothly through the middle of triangles instead of tearing
along them. Drawing the chart takes about a second on a cloud machine, in a beside the page; until it is ready a lit muscle is plain red. The arm hangs
close to the ribs, so each only counts as the other's neighbor where their skin joins.

`src/body3d/muscleLook.ts` turns the chart into a shape for both: round bellies with
grooves between them, made of uneven strands, made of fine fibers. The line of sight is
followed down between the strands, so they hide and shade each other as the body turns.
Flat red with lines on it looked like a picture stuck on the body, and even, glossy
cords with metal tendons looked like a machine, so the shine is soft and tendons are a
dull tan.

`src/body3d/clothLook.ts` is the top and the shorts for both: a black ribbed knit with a
stitched hem that has some thickness. Over a lit muscle the yarn turns dark red.

## Someone's own shape

`src/body3d/reshape/` turns height, weight and any tape measurements into a body.
`reshaperFor(...)` opens once per figure, `fit({ height, weight, waist, ... })` takes
centimetres and kilograms and returns a `BodyShape`, and `BodyView.reshape(shape)`
glides the figure on screen into it; `null` is the sculpted figure again. The hands
move in one piece with the wrists, and smoothing is solved as heat spreading over the
skin, because averaging neighbours left rings at the clothing edges. The heights in
`PLACES` belong to this sculpture and need checking again for a new one.

Missing tapes are estimated from the US Army's ANSUR II survey (public data from
www.openlab.psu.edu/ansur2/), so very heavy bodies are the roughest guess.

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
