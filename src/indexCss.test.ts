// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./index.css", import.meta.url)), "utf8");

function ruleBody(selector: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
}

describe("index.css card style", () => {
  // Measured 2026-11-26 in Chromium at phone size: a Routines scroll dropped
  // 26-61 frames with blurred cards and 3 without; cards sit on a flat background.
  it("keeps backdrop blur off cards so long lists scroll without repainting every card", () => {
    const card = ruleBody(".card");
    expect(card).toBeDefined();
    // Follow one level of @apply into this file's own component classes.
    const applied = /@apply([^;]*);/.exec(card!)?.[1].trim().split(/\s+/) ?? [];
    const own = applied.map((name) => ruleBody(`.${name}`)).filter((body): body is string => body !== undefined);
    for (const body of [card!, ...own]) expect(body).not.toMatch(/backdrop-(blur|filter)/);
  });

  it("fades screens by opacity only, so fixed-position dialogs inside a screen never move", () => {
    const rule = ruleBody(".screen-fade") ?? "";
    const name = /animation:\s*([\w-]+)/.exec(rule)?.[1];
    expect(name).toBeDefined();
    const frames = new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`).exec(css)?.[1] ?? "";
    expect(frames).toMatch(/opacity/);
    expect(frames).not.toMatch(/transform|translate|scale/);
  });
});

describe("index.css native controls", () => {
  // Without this, checked radios and checkboxes show the browser's own blue in both themes.
  it("tints native radios, checkboxes and sliders with the theme accent token on the page body", () => {
    expect(ruleBody("body")).toMatch(/accent-color:\s*rgb\(var\(--accent-rgb\)\)/);
  });
});

describe("index.css form fields", () => {
  // Each component writes its own border utility on fields. One later rule with a
  // higher specificity outranks those utilities, so every outline uses the 3:1 token.
  it("draws every text field, select and text area outline in the field border token", () => {
    // A bare "select" in a comma list loses to a class utility; :is() lifts it.
    const rules = [...css.matchAll(/:is\((input[^{}]*,\s*select,\s*textarea)\)\s*\{([^}]*)\}/g)];
    const outline = rules.find((rule) => /border-color:\s*rgb\(var\(--field-border-rgb\)\)/.test(rule[2]));
    expect(outline).toBeDefined();
    const before = css.slice(0, outline!.index);
    const depth = (before.match(/\{/g)?.length ?? 0) - (before.match(/\}/g)?.length ?? 0);
    // Depth 0: outside @layer, so Tailwind emits it after the utilities it must outrank.
    expect(depth).toBe(0);
  });
});

describe("index.css Progress weekly totals", () => {
  // At 320 px with Larger text a third of the row is too narrow for "3h 42m 26s", and the grid broke it over three
  // lines. A wrapping row moves a stat wider than its share to a row of its own instead.
  it("wraps a stat too wide for its share to its own row rather than breaking inside the value", () => {
    expect(ruleBody(".weekly-metrics")).toMatch(/display:\s*flex;[^]*flex-wrap:\s*wrap/);
    const stat = ruleBody(".weekly-metrics > div") ?? "";
    // min-width: 0 would let a stat squeeze below its value; max-width caps the stat at the row instead.
    expect(stat).not.toMatch(/min-width:\s*0/);
    expect(stat).toMatch(/max-width:\s*100%/);
    // "anywhere" would break the value at any character before the stat moved; break-word breaks only a value too
    // long for a whole row.
    expect(ruleBody(".weekly-metrics dd")).toMatch(/overflow-wrap:\s*break-word/);
    // A full-width item ordered between the two groups starts the volumes on a new row under its hairline.
    expect(ruleBody(".weekly-metrics::before")).toMatch(/order:\s*1;[^]*flex-basis:\s*100%/);
    expect(ruleBody(".weekly-metrics > div:nth-child(n+4)")).toMatch(/order:\s*2/);
  });
});

describe("index.css phone set table", () => {
  const phone = /@media \(max-width: 639px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const column = (n: number) => {
    const rule = [...phone.matchAll(/([^{}]+)\{([^}]*)\}/g)].find(([, selector]) =>
      selector.includes(`.set-table th:nth-child(${n})`) && selector.includes(`.set-table td:nth-child(${n})`));
    const flex = /flex:\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)rem/.exec(rule?.[2] ?? "");
    return flex ? { grow: Number(flex[1]), basis: Number(flex[3]) } : undefined;
  };
  // Unbroken widths in rem, measured in Chromium with the bundled fonts: the "Warm-up" label 3.06, "1000" reps 2.61,
  // "9999.75 kg" 5.65 and the "RPE" heading 1.55. At 320 px with Larger text fractional shares gave the set column
  // 2.65rem and reps 2.13rem, so "Warm-up" spilled into the reps column, "1000" broke as "100" / "0" and "RPE" ran
  // past the row. Each cell also has .5rem of side padding.
  it("starts each column at the width of its widest valid text and padding, in rem so it follows the text size", () => {
    const widest = [3.06, 2.61, 5.65, 1.55];
    widest.forEach((text, index) => {
      const found = column(index + 1);
      expect(found, `column ${index + 1}`).toBeDefined();
      expect(found!.basis, `column ${index + 1}`).toBeGreaterThanOrEqual(text + 0.5);
    });
    const grows = [1, 2, 3, 4].map((n) => column(n)!.grow);
    expect(Math.max(...grows)).toBe(grows[2]);
  });

  // The four columns together need 15.25rem; a 320 px screen at Larger text gives the row 14rem.
  it("wraps a column that does not fit to a line of its own instead of squeezing it", () => {
    expect(/\.set-table tr\s*\{([^}]*)\}/.exec(phone)?.[1]).toMatch(/display:\s*flex;[^]*flex-wrap:\s*wrap/);
    // min-width: 0 keeps a long weight in one row from widening its column there; the heading row would not follow.
    expect(/\.set-table th, \.set-table td\s*\{([^}]*)\}/.exec(phone)?.[1]).toMatch(/min-width:\s*0/);
    expect(/\.set-table tbody td:last-child\s*\{([^}]*)\}/.exec(phone)?.[1]).toMatch(/flex:\s*1 1 100%/);
  });
});

describe("index.css focus rings", () => {
  // Screen headings and other script-focused elements had no author outline, so Chromium drew its own "auto" ring.
  // That ring also wraps the heading's text box, which line-height 1 makes taller than the heading, so the
  // Workout heading showed two overlapping boxes, in the browser's colour rather than the theme's.
  it("draws one solid ring in the focus token on an element the app focuses with script", () => {
    const rule = /:where\(\[tabindex="-1"\]\):focus-visible\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/outline:\s*2px solid rgb\(var\(--accent-rgb\)\)/);
    expect(rule![1]).toMatch(/outline-offset:\s*4px/);
    // Inside @layer base, so Tailwind emits it before the utilities and a component's own outline-none still wins.
    const before = css.slice(0, rule!.index);
    const opened = before.lastIndexOf("@layer base {");
    expect(opened).toBeGreaterThanOrEqual(0);
    const inside = before.slice(opened);
    expect((inside.match(/\{/g)?.length ?? 0) - (inside.match(/\}/g)?.length ?? 0)).toBe(1);
  });

  // A set row fills the set table's scroll box, which clips anything outside it: a ring 4px out kept only its top and
  // bottom edges (measured at 390 x 844), so the focused row looked like two divider lines.
  it("draws a focused set row's ring inside the row, where the table's scroll box cannot clip it", () => {
    const offset = /outline-offset:\s*(-?[\d.]+)px/.exec(ruleBody(".set-table tr:focus-visible") ?? "")?.[1];
    expect(offset).toBeDefined();
    expect(Number(offset)).toBeLessThanOrEqual(-2);
  });
});

describe("index.css keyboard focus near the bottom edge", () => {
  // Measured in Chromium at 390 x 844: Tab scrolled the next control only just into the viewport, under the docked
  // tab bar and rest timer, on every screen with more than one screenful (WCAG 2.4.11).
  it("keeps the page's scroll padding at least as tall as the tab bar plus the docked rest timer", () => {
    const docked = /bottom:\s*calc\(([^;]*)\);/.exec(ruleBody(".rest-panel--docked") ?? "")?.[1];
    // The docked timer sits on the tab bar, so its bottom offset is the tab bar's height.
    expect(docked).toBe("3.5rem + 1px + var(--app-safe-bottom)");
    const padding = /scroll-padding-bottom:\s*calc\(([^;]*)\);/.exec(ruleBody("html") ?? "")?.[1] ?? "";
    expect(padding).toContain(docked);
    expect(padding).toContain("var(--docked-rest-height, 0px)");
  });

  // The last control on a long workout (Discard workout) stayed under open timer controls, with no page left to scroll.
  it("leaves room below the page's last control for the docked timer even with its controls open", () => {
    expect(ruleBody(".app-has-docked-timer .app-safe-bottom")).toMatch(/padding-bottom:\s*max\([^;]*var\(--docked-rest-height, 0px\)/);
  });

  it("drops the extra padding while the on-screen keyboard hides the tab bar and undocks the timer", () => {
    expect(ruleBody("html:has(.app-keyboard-open)")).toMatch(/scroll-padding-bottom:\s*\.5rem/);
  });
});
