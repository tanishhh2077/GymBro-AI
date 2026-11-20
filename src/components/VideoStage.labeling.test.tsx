import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clip } from "@/types";
import { analysisExercise } from "@/core/analysisExercises";
import { VideoStage } from "./VideoStage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));
function clip(): Clip {
  return {
    id: "a", name: "bench.mp4", source: "upload", angle: "side", url: "blob:a", status: "ready",
    pose: {
      frames: [{ index: 0, time: 0, landmarks, worldLandmarks: null }],
      fps: 30, duration: 5, width: 1600, height: 900, delegate: "GPU",
      coverage: { totalFrames: 1, framesWithPose: 1, detectionRate: 1, meanVisibility: 0.9 },
    },
  };
}
const q = (s: string) => container.querySelector(s);
const button = (name: string) => {
  const found = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(name));
  if (!found) throw new Error(`Missing button ${name}`);
  return found;
};
const modelShown = () => ({
  overlay: !!q("canvas"),
  chart: !!q('section[aria-label="Estimated 2D knee angles"]'),
  badges: !!q('[aria-label="Pose coverage summary"]'),
});
const click = (b: HTMLElement) => act(() => { b.click(); });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={clip()} retainMedia={() => () => {}} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("rep labeling in the video player", () => {
  it("hides every piece of model output while labeling until the annotator asks for it", () => {
    expect(modelShown()).toEqual({ overlay: true, chart: true, badges: true });
    click(button("Label reps"));
    expect(modelShown()).toEqual({ overlay: false, chart: false, badges: false });
    expect(button("Close rep labeling").getAttribute("aria-expanded")).toBe("true");
    click(button("Show them"));
    expect(modelShown()).toEqual({ overlay: true, chart: true, badges: true });
    expect(container.textContent).toContain("saved as model-assisted");
  });

  it("keeps marks when the panel is closed and reopened, and counts the reveal as model-assisted", () => {
    click(button("Label reps"));
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" })); });
    expect(container.querySelector('ol[aria-label="Marks in time order"]')?.textContent).toContain("Rep start");
    click(button("Close rep labeling"));
    expect(q("section[aria-labelledby='label-reps-heading']")?.hasAttribute("hidden")).toBe(true);
    expect(modelShown().overlay).toBe(true);
    // Shortcuts are inactive while the panel is closed.
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "e" })); });
    click(button("Label reps"));
    const marks = container.querySelector('ol[aria-label="Marks in time order"]')!;
    expect(marks.querySelectorAll("li")).toHaveLength(1);
    expect(container.textContent).toContain("The overlay was shown while labeling");
  });

  it("lets labeling start during processing so no model output is shown when it finishes", () => {
    const processing: Clip = { ...clip(), status: "processing", pose: undefined };
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={processing} retainMedia={() => () => {}} />));
    click(button("Label reps"));
    expect(q('section[aria-labelledby="label-reps-heading"]')).toBeNull();
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={clip()} retainMedia={() => () => {}} />));
    expect(modelShown()).toEqual({ overlay: false, chart: false, badges: false });
    expect(container.textContent).toContain("Label reps for the accuracy study");
    expect(container.textContent).not.toContain("saved as model-assisted");
  });
});
