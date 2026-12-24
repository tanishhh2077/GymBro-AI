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
  // Measured in Chromium at 320 px with Larger text: a 1.5fr share left the weight 95 px for "9999.75 kg", which needs
  // 113 px, so overflow-wrap broke it as "9999.75 k" / "g". Reps ("888", 39 px) and RPE ("9.5", 25 px; its "RPE"
  // heading 31 px) need far less; the 1.8fr share gives the weight 116 px and keeps every heading inside its cell.
  it("gives the weight column enough of the row for a four-digit weight with decimals and its unit", () => {
    const columns = /\.set-table tr\s*\{[^}]*grid-template-columns:([^;]*);/.exec(css)?.[1] ?? "";
    const shares = [...columns.matchAll(/minmax\(0,\s*([\d.]+)fr\)/g)].map((match) => Number(match[1]));
    expect(shares).toHaveLength(4);
    const total = shares.reduce((sum, share) => sum + share, 0);
    expect(shares[2] / total).toBeGreaterThanOrEqual(0.45);
  });
});
