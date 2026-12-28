# Imported visual assets

Images and fonts imported by application source belong here. Shared icons are
drawn inline in `src/components/icons.tsx`; navigation uses licensed Radix icons.
Publicly served model/runtime files belong under `public/`; see the
[public-file rules](../../AGENTS.md#static-files-in-public).

Follow [asset rules](AGENTS.md), keep the GymBro AI identity, and record permission
and provenance for replacements. This directory is not a place for workout footage.

`archivo-latin-variable.woff2` is the unmodified Archivo v25 Latin variable
font, weights 400–800, downloaded from Google's font distribution:
https://fonts.gstatic.com/s/archivo/v25/k3kPo8UDI-1M0wlSV9XAw6lQkqWY8Q82sLydOxI.woff2
SHA-256: `8f704806dbedeaaeca334b11ec348bc3ac3a439d6431544b3afb54f534ee4967`.
It is bundled locally; the app makes no font-service request. Other scripts
fall back to the device's system font. Copyright 2020 The Archivo Project
Authors. The full SIL Open Font License 1.1 is in `archivo-OFL.txt`, sourced
from https://github.com/google/fonts/blob/main/ofl/archivo/OFL.txt and
displayed in Help under Typeface license so shipped copies retain it.

`barlow-condensed-semibold.ttf` is the unmodified Barlow Condensed SemiBold
font from https://github.com/google/fonts/tree/main/ofl/barlowcondensed
(file `BarlowCondensed-SemiBold.ttf`). SHA-256:
`7b619d14bc2327509a9ef32b0890f709626f7ecc9ff61191c2a4314c5499d2d9`.
The full SIL Open Font License 1.1 is retained in `BARLOW-OFL.txt` and Help.
All three fonts load locally without font-service requests.

`inter-latin-variable.woff2` is Inter, weights 100 to 900, cut to the Latin characters,
for the lifting screens. It is the file from the approved phone mockup. SHA-256:
`bedb874fcb5b396707b953520f0fd4d99072469dd2d7344fea970bc143075ebe`.
The SIL Open Font License 1.1 is in `inter-OFL.txt` and Help.

`sign-in-figure.webp` is the head and shoulders on the sign-up screens: a still
rendered on 2026-12-27 from the project's own 3D scene, whose male body is
Blender Studio's Human Base Meshes 1.4.1 (CC0),
https://download.blender.org/demo/asset-bundles/human-base-meshes/. It is not a
real person. SHA-256: `a8708fff06ba9516dda3a08d6b0e31553c2747bb66f4bac9ab50d7c0dcec58be`.
