// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { WEB_ICONS, decodeOwnPng, encodePng, parseLogo, renderLogo } from "./generate-web-icons.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const logo = parseLogo(readFileSync(`${root}resources/logo.svg`, "utf8"));
const pixel = (rgb, size, x, y) => [...rgb.subarray((y * size + x) * 3, (y * size + x) * 3 + 3)];

describe("web icon generation", () => {
  it("reads the dumbbell strokes and colours from the shared logo", () => {
    expect(logo.background).toEqual([0x05, 0x07, 0x0d]);
    expect(logo.stroke).toEqual([0x4a, 0xde, 0x80]);
    expect(logo.segments).toHaveLength(5);
  });
  it("draws the mark in the middle and the dark background at the edges", () => {
    const rgb = renderLogo(logo, 64);
    expect(pixel(rgb, 64, 0, 0)).toEqual(logo.background);
    expect(pixel(rgb, 64, 32, 32)).toEqual(logo.stroke); // centre of the bar
  });
  it("rejects shapes it cannot draw instead of silently dropping them", () => {
    expect(() => parseLogo(readFileSync(`${root}resources/logo.svg`, "utf8").replace('d="M4', 'd="C4')))
      .toThrow(/unsupported path command/);
  });
  it("round-trips its own PNG encoding", () => {
    const rgb = renderLogo(logo, 16);
    expect(decodeOwnPng(encodePng(16, rgb))).toEqual({ width: 16, height: 16, rgb });
  });
  it("matches full 16-sample rendering on every pixel, including edges", () => {
    // Reference: sample all 16 points of every pixel with no early exit.
    const reference = (size) => {
      const rgb = Buffer.alloc(size * size * 3); const unit = logo.size / size;
      for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
          let covered = 0;
          for (let sy = 0; sy < 4; sy++) {
            for (let sx = 0; sx < 4; sx++) {
              const px = (column + (sx + 0.5) / 4) * unit; const py = (row + (sy + 0.5) / 4) * unit;
              if (logo.segments.some(([x1, y1, x2, y2]) => {
                const dx = x2 - x1; const dy = y2 - y1; const length = dx * dx + dy * dy;
                const t = length ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / length)) : 0;
                return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) <= logo.radius;
              })) covered++;
            }
          }
          for (let channel = 0; channel < 3; channel++) {
            rgb[(row * size + column) * 3 + channel] =
              Math.round(logo.background[channel] * (1 - covered / 16) + logo.stroke[channel] * (covered / 16));
          }
        }
      }
      return rgb;
    };
    for (const size of [48, 97]) {
      const expected = reference(size);
      expect(renderLogo(logo, size).equals(expected), `size ${size}`).toBe(true);
      // Partly covered edge pixels must occur, or the comparison would not test the edge path.
      expect(expected.some((value, i) => i % 3 === 1 && value !== logo.background[1] && value !== logo.stroke[1])).toBe(true);
    }
  });
  it.each(WEB_ICONS)("keeps the committed $file regenerated from the current logo", ({ file, size }) => {
    const png = readFileSync(`${root}${file}`);
    expect(statSync(`${root}${file}`).size).toBeLessThan(16 * 1024);
    const decoded = decodeOwnPng(png);
    expect(decoded.width).toBe(size);
    expect(decoded.height).toBe(size);
    // Compare every byte without Vitest allocating an entry pair per RGB byte.
    expect(decoded.rgb.equals(renderLogo(logo, size))).toBe(true);
  });
});
