// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

// The macOS-only OCR check cannot run on Windows, so this keeps its expected
// words tied to the screens a fresh install actually opens on.
const swift = read("./check-simulator-screen.swift");

function labels(name) {
  const list = new RegExp(`let ${name} = \\[([^\\]]*)\\]`).exec(swift)?.[1];
  return [...(list ?? "").matchAll(/"([^"]*)"/g)].map((match) => match[1]);
}

describe("iOS simulator startup check", () => {
  // A fresh install opens on Home with the first-run intro on top of it.
  const startup = normalize([
    read("../src/App.tsx"),
    read("../src/core/names.ts"),
    read("../src/components/FirstRunIntro.tsx"),
    read("../src/components/WorkoutHome.tsx"),
  ].join(" "));

  it("requires the brand fragment that the startup screen shows", () => {
    const brand = labels("brandLabels");
    expect(brand.length).toBeGreaterThan(0);
    for (const label of brand) expect(startup).toContain(label);
  });

  it("accepts only interface labels that the startup screen shows", () => {
    const screen = labels("screenLabels");
    expect(screen.length).toBeGreaterThan(0);
    for (const label of screen) expect(startup).toContain(label);
  });

  it("does not accept the splash image's own text as the interface", () => {
    for (const label of labels("screenLabels")) expect(["narova"]).not.toContain(label);
  });
});
