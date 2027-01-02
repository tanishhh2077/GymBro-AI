# Sorma visual design

This page records the visual identity of the app and the rules that keep it
consistent. The user chose it on 2026-12-26
([D-078](DECISIONS.md#d-078-black-with-ivory-light-and-a-landing-page)) and it is on
every screen ([D-103](DECISIONS.md#d-103-one-look-on-every-screen-and-less-text-before-the-content)).
The general standards every screen follows are in
[AGENTS.md](../AGENTS.md#visual-design); the user's product and interaction goals
are in [PRODUCT_DIRECTION.md](PRODUCT_DIRECTION.md). Change this page when the
identity itself changes, not for ordinary screen work.

## Who it is for and what the screens must do

A person in a gym opens Sorma between sets, often with chalk or sweat on
their hands and a few seconds to spare. The screens exist to log a set, check
the last one and get back to lifting. The numbers (weight, reps, rest time,
totals) are the content; everything else supports finding and changing them.

## Identity: black with ivory light

A dark room with one warm light on a metallic body. There is no light version.

| Role | Color | Token |
|------|-------|-------|
| Page | `#0A0A0A` | `--ink-950-rgb`, `--lift-bg` |
| Raised surface, fields | `#161513` | `--ink-900-rgb`, `--lift-raised` |
| Text, main action fill, focus ring | ivory `#F1ECE2` | `--foreground-rgb`, `--action-rgb`, `--lift-ink` |
| Quiet text | `#A39E95` | `--muted-rgb`, `--lift-dim` |
| Field outline | `#726D64` | `--field-border-rgb` |
| Warning, deleting | `#FF9D7A` | `--warn-rgb`, `--danger-rgb` |
| Video analysis | blue `#78AAFF` | `--pink-rgb` (historic name) |

- A screen has one ivory filled button, its main action. Other buttons are
  raised with a thin outline, and links are quiet text.
- Worked muscles are red with visible fibers. Red is used for nothing else.
- The app-wide tokens are in `:root` of `src/index.css`. The full-screen figure
  screens use `src/lift/lift.css`; ordinary pages add `src/components/pages.css`.
- `src/themeContrast.test.ts` enforces 4.5:1 for every text token on every
  surface, the action pair and field outlines. Add new text tokens to it.
- The phone's launch screen and window still use `#05070D`
  (`capacitor.config.ts`, `public/manifest.webmanifest`, `android/.../styles.xml`),
  which looks the same. Change them together.

## Type

Inter, bundled with its licence, in sentence case: weight 300 and tight spacing for
screen titles, 200 to 300 for large numbers, 400 and 500 for the rest. No all-caps
labels and no eyebrow text above headings. Adding a typeface means adding its file,
provenance and licence text.

## Words

- Little text at first. What a person needs to act is on the screen; how a number is
  worked out goes in a `ReadMore` under it.
- Dates and times come from `src/core/dateText.ts`, such as "Tue, Dec 29".

## Layout and shape

- One loud element per screen. On Home it is the body, with Lift as the one filled
  button.
- Sections are separated by thin rules and headings, not wrapped in cards. A box is
  used only for a distinct object: a dialog, sheet, timer, video picker or field.
- Buttons are fully rounded, fields 16 px, and sheets and panels 26 px.
- Pages opened from Home, Settings or a list start with `PageBack`.
- No glows, gradients on controls or decorative photographs.
- The tab bar is docked to the bottom edge as on iOS and Android; the docked
  rest timer sits directly above it.

## Motion

Motion answers an action: a screen fades in when opened, a sheet slides up,
buttons press in. Reduced-motion settings remove all of it.

## Checking a change

Render the changed screens at 390 × 844 with no data and with realistic synthetic
workouts, and look at them before calling the work done. Check text size Larger, a
320 px wide phone, the on-screen keyboard state and the docked timer when the change
touches the workout screen.
