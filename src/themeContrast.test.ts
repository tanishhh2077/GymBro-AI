// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the real design tokens, so a colour change that makes text hard to read
// fails here instead of being noticed on a phone in daylight.
const css = readFileSync(new URL("./index.css", import.meta.url), "utf8");

type Rgb = readonly [number, number, number];

function tokens(selector: string): Record<string, Rgb> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing theme block ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  const out: Record<string, Rgb> = {};
  for (const [, name, r, g, b] of block.matchAll(/--([a-z0-9-]+)-rgb:\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
    out[name] = [Number(r), Number(g), Number(b)];
  }
  return out;
}

/** WCAG 2.x relative luminance. */
function luminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const themes = { dark: ":root", light: ':root[data-theme="light"]' } as const;
const surfaces = ["ink-950", "ink-900", "ink-850", "ink-800"] as const;
const textOnSurface = [
  "foreground", "body", "secondary", "muted", "subtle", "accent", "warn", "danger", "electric", "pink-text",
] as const;

describe("theme contrast (WCAG 2.x, normal text needs 4.5:1)", () => {
  for (const [theme, selector] of Object.entries(themes)) {
    const palette = tokens(selector);

    it(`${theme}: the contrast helper agrees with known WCAG values`, () => {
      expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
      expect(contrast([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 1);
    });

    it(`${theme}: every text colour is readable on every page surface`, () => {
      const below: Record<string, number> = {};
      for (const text of textOnSurface) {
        for (const surface of surfaces) {
          const ratio = contrast(palette[text], palette[surface]);
          if (ratio < 4.5) below[`${text} on ${surface}`] = ratio;
        }
      }
      expect(below).toEqual({});
    });

    it(`${theme}: button text is readable on the accent colour`, () => {
      expect(contrast(palette["on-accent"], palette.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${theme}: primary-action text is readable on the action colour`, () => {
      expect(contrast(palette["on-action"], palette.action)).toBeGreaterThanOrEqual(4.5);
    });

    // Tailwind's reset greys every placeholder with #9ca3af, 2.5:1 on a white field; a text area left on it was
    // measured at that ratio in Light. The app's own rule must cover both kinds of text field.
    it(`${theme}: placeholder text in inputs and text areas is readable on every page surface`, () => {
      const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, "");
      const rule = [...uncommented.matchAll(/([^{}]*::placeholder[^{}]*)\{([^}]*)\}/g)]
        .find(([, selector]) => /(^|,)\s*input::placeholder/.test(selector));
      expect(rule, "placeholder rule").toBeDefined();
      const selectors = rule![1].split(",").map((part) => part.trim());
      expect(selectors).toEqual(expect.arrayContaining(["input::placeholder", "textarea::placeholder"]));
      const token = /color:\s*rgb\(var\(--([a-z0-9-]+)-rgb\)\)/.exec(rule![2])?.[1];
      expect(token, "placeholder colour token").toBeDefined();
      const below: Record<string, number> = {};
      for (const surface of surfaces) {
        const ratio = contrast(palette[token!], palette[surface]);
        if (ratio < 4.5) below[surface] = ratio;
      }
      expect(below).toEqual({});
    });

    // WCAG 1.4.11: an empty text field is found only by its outline, which needs 3:1.
    it(`${theme}: form field borders stand out from every page surface`, () => {
      const below: Record<string, number> = {};
      for (const surface of surfaces) {
        const ratio = contrast(palette["field-border"], palette[surface]);
        if (ratio < 3) below[surface] = ratio;
      }
      expect(below).toEqual({});
    });

    // WCAG 1.4.11: the video scrubber's track shows how far the thumb can travel. At 12% chalk it measured
    // 1.29:1 (Light) and 1.35:1 (Dark) against the player's control bar.
    it(`${theme}: the video scrubber track stands out from every page surface`, () => {
      const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, "");
      const tracks = [...uncommented.matchAll(/\.scrubber::-(?:webkit-slider-runnable|moz-range)-track\s*\{([^}]*)\}/g)];
      expect(tracks).toHaveLength(2);
      for (const [, body] of tracks) {
        const token = /background:\s*rgb\(var\(--([a-z0-9-]+)-rgb\)\)\s*;/.exec(body)?.[1];
        expect(token, `opaque track colour in ${body.trim()}`).toBeDefined();
        const below: Record<string, number> = {};
        for (const surface of surfaces) {
          const ratio = contrast(palette[token!], palette[surface]);
          if (ratio < 3) below[surface] = ratio;
        }
        expect(below).toEqual({});
      }
    });
  }
});
