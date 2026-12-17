// @vitest-environment node
import { describe, expect, it } from "vitest";
import config from "../tailwind.config.js";

describe("theme motion and decoration", () => {
  // DESIGN.md: motion answers an action and nothing moves on its own, and no
  // surface uses a gradient. A looping utility in the theme invites both.
  it("defines no looping animation or gradient background", () => {
    const extend = config.theme.extend;
    for (const value of Object.values(extend.animation ?? {})) expect(value).not.toMatch(/infinite/);
    for (const value of Object.values(extend.backgroundImage ?? {})) expect(value).not.toMatch(/gradient/);
  });
});
