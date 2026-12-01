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
Both fonts load locally without font-service requests.

`training-room.jpg` is a decorative equipment photograph by Danielle Cerullo:
https://unsplash.com/photos/woman-standing-surrounded-by-exercise-equipment-CQfNt66ttZM
It was downloaded at 1200px from Unsplash's image service, photo ID
`photo-1534438327276-14e5300c3a48`, JPEG quality 85. SHA-256:
`6a6e66b9b8920abe0b4a5d71a0c457f0c45261f0abbf42dd9e05f58f1feb9a2f`.
The https://unsplash.com/license permits commercial use and modification.
The original is unchanged; CSS crops to the left-hand equipment, excluding
people. It is bundled locally, never used as analysis input, and represents
neither the user's gym nor their workout. Credit is also available in Help.
