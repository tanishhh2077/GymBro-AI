// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";
import config from "../tailwind.config.js";

async function compile(html, css = "@tailwind utilities;") {
  const result = await postcss([tailwindcss({ ...config, content: [{ raw: html, extension: "html" }] })])
    .process(css, { from: undefined });
  return result.css;
}

describe("touch feedback styles", () => {
  // iOS WebKit applies :hover on tap and keeps it until the next tap elsewhere,
  // so an ungated hover colour stays on a tab or button after the finger lifts.
  it("applies hover styles only on devices that can really hover", async () => {
    const css = await compile('<button class="hover:text-white"></button>');
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.hover\\:text-white:hover/);
  });

  it("gives every .btn a pressed state and no layout-property transition", async () => {
    const css = await compile('<button class="btn btn-ghost btn-primary"></button>',
      readFileSync(fileURLToPath(new URL("../src/index.css", import.meta.url)), "utf8"));
    const btn = /\n\.btn\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(btn).not.toMatch(/transition-property:\s*all/);
    expect(css).toMatch(/\.btn:active\s*\{[^}]*transform/);
  });
});
