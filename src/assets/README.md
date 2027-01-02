# Imported visual assets

Images and fonts imported by application source belong here. Shared icons are
drawn inline in `src/components/icons.tsx`; navigation uses licensed Radix icons.
Publicly served model/runtime files belong under `public/`; see the
[public-file rules](../../AGENTS.md#static-files-in-public).

Follow [asset rules](AGENTS.md), keep the GymBro AI identity, and record permission
and provenance for replacements. This directory is not a place for workout footage.

`inter-latin-variable.woff2` is Inter, weights 100 to 900, cut to the Latin characters,
for every screen. It is the file from the approved phone mockup, bundled
locally without a font-service request. Other scripts fall back to the device's
system font. SHA-256:
`bedb874fcb5b396707b953520f0fd4d99072469dd2d7344fea970bc143075ebe`.
The SIL Open Font License 1.1 is in `inter-OFL.txt` and Help.
