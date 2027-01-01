# The landing page

Inherit [root guidance](../AGENTS.md). This folder is a small website of its own.
It shares code with the app in `src/` and is never part of the app's build.

- **Not public.** Nothing publishes it, and a `noindex` line in `index.html` asks
  search engines to stay away. Publishing it, and removing that line, need the
  user's own yes.
- Commands: `npm run site:dev` (port 4183), `npm run site:build` (into
  `dist-site/`, which is not committed), `npx vitest run site`. The page's types
  are also checked by `npm run build`.
- `index.html` holds the sections, `page/` the words, controls and camera, and
  `figure/` the 3D figure. One figure stands still while the sections scroll past;
  `scene()` in `page/main.ts` says what each section shows.
- Take muscles, splits, exercises, units and names from `src/`, so the page can't
  promise what the app doesn't do. Sample numbers say so. Anything not built yet,
  such as Mitra, says it is coming later where people can try it.
- Plain words. No slogans, no promises about form accuracy, no medical claims.
- The words must still read well without the 3D figure, with reduced motion and at
  375 x 667. Look at the page at that size, 390 x 844, a tablet and a laptop.
- `public/figures/` holds packed figures; their sources and licences are in
  [BODY_FIGURE.md](../docs/BODY_FIGURE.md). The credits in the footer must stay.
  The body must stay the app's approved one; `figure/sameBody.test.ts` compares them.
  After any change to a figure file, look at both hands up close in every lift.
- `public/still-*.webp` are pictures of the opening that stand in until the figure
  is drawn. After a change to the material, render them again and update `STILLS`
  in `page/main.ts`, or the picture will jump.
