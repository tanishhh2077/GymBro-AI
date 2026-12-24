# GymBro AI visual design

This page records the visual identity chosen for the phone app and the rules
that keep it consistent. The general standards every screen follows are in
[AGENTS.md](../AGENTS.md#visual-design); the user's product and interaction goals
are in [PRODUCT_DIRECTION.md](PRODUCT_DIRECTION.md). Change this page when the
identity itself changes, not for ordinary screen work.

## Who it is for and what the screens must do

A person in a gym opens GymBro AI between sets, often with chalk or sweat on
their hands and a few seconds to spare. The screens exist to log a set, check
the last one and get back to lifting. The numbers (weight, reps, rest time,
totals) are the content; everything else supports finding and changing them.

## Identity: chalk and iron

The look borrows from the training floor itself rather than from generic app
templates: blued-steel and graphite surfaces like racks and rubber flooring,
chalk-white text, and the yellow of a competition 15 kg plate for the single
primary action.

| Role | Dark | Light | Token |
|------|------|-------|-------|
| Page (matches native window and system bars) | `#05070D` | `#F5F7FB` | `--ink-950-rgb` |
| Raised surface | `#0F1218` | `#FFFFFF` | `--ink-900-rgb` |
| Text | chalk `#F0F1EC` | iron `#101217` | `--foreground-rgb` |
| Primary action fill | plate yellow `#F2C230` | iron `#101217` | `--action-rgb` |
| Interactive text, focus ring | straw `#E9D696` | ochre `#7A5200` | `--accent-rgb` |
| Decorative marker (current tab) | plate yellow | plate yellow | `--marker-rgb` |
| Analysis | plate blue | plate blue | `--pink-rgb` (historic name) |
| Warning / danger | orange / red | dark orange / red | `--warn-rgb`, `--danger-rgb` |

- Saturated yellow appears only on the primary action of a screen and on the
  current-tab marker. Links and secondary controls never use it.
- In Light, yellow is never used as text or as a text background; the action is
  iron with chalk text.
- The page colours are mirrored in `index.html`, `public/manifest.webmanifest`,
  `capacitor.config.ts`, `android/.../values/styles.xml` and
  `src/store/useAppearance.ts`. Change them only together.
- `src/themeContrast.test.ts` enforces 4.5:1 for every text token on every
  surface, the action pair and field outlines. Add new text tokens to it.

## Type

- **Barlow Condensed SemiBold** (DIN-like, as stencilled on plates and racks)
  for screen titles, exercise names in the workout ledger, and numbers of record:
  set weight and reps, rest time, summary totals. Use the `.figure` class or
  `font-display` for new numbers of record. It has one weight; the browser is
  told never to synthesise bold.
- **Archivo** for everything else, in sentence case. No all-caps labels and no
  eyebrow text above headings.
- Both fonts are bundled locally with their licences shown in Help; adding a
  typeface means adding its file, provenance and licence text the same way.

## Layout and shape

- One loud element per screen. On Home it is the full-width Start or Resume
  workout slab; on the workout screen it is the set ledger's numbers.
- Sections are separated by hairlines and headings, not wrapped in cards.
  Rows inside a section are separated by hairlines. A box is used only when
  something is a distinct object (a dialog, sheet, timer or form field).
- Corners follow a hierarchy: controls `rounded-lg` (6 px), panels `rounded-xl`
  (8 px), sheets 12 px. No pills except genuinely circular controls.
- No drop shadows, glows, gradients or decorative photographs.
- The tab bar is docked to the bottom edge as on iOS and Android; the docked
  rest timer sits directly above it.

## Landing page

The first visit, on the website and in the phone apps, is a full page rather than
a pop-up. Its one loud element is the drawn squat: the lifter stands on a floor
line that crosses the window, and a visitor moves the rep with a slider or Play.
The plate is the blue of a competition 20 kg plate, drawn to the same scale as
the lifter. It is labelled as a drawing. Example numbers are labelled too, and
the page claims only what the app does. Logging is the primary action on narrow
windows and video analysis from 64rem up.

## Motion

Motion answers an action: a screen fades in when opened, a sheet slides up,
buttons press in. Nothing moves on its own. Reduced-motion settings remove all
of it.

## Checking a change

Render the changed screens at 390 × 844 (and the landing page and Analyze at
desktop width too) in both Dark and Light, with realistic
synthetic workouts, and look at them before calling the work done. Check text
size Larger, the on-screen keyboard state and the docked timer when the change
touches the workout screen.
