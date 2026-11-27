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
