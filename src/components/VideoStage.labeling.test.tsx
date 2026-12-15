import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clip } from "@/types";
import { analysisExercise } from "@/core/analysisExercises";
import { fingerprintVideo } from "@/core/videoFingerprint";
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

  it("offers touch step buttons only while labeling, sized for a finger", () => {
    expect(q('[aria-label="Step video for labeling"]')).toBeNull();
    click(button("Label reps"));
    const group = q('[aria-label="Step video for labeling"]')!;
    const names = [...group.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Back 1 second", "Back 0.1 seconds", "Forward 0.1 seconds", "Forward 1 second"]);
    for (const b of group.querySelectorAll("button")) expect(b.className).toMatch(/min-h-11/);
    click(button("Close rep labeling"));
    expect(q('[aria-label="Step video for labeling"]')).toBeNull();
  });

  it("pauses, then steps from the video's current time and clamps to the clip", () => {
    const video = q("video") as HTMLVideoElement;
    let current = 2;
    Object.defineProperty(video, "currentTime", { get: () => current, set: (t: number) => { current = t; }, configurable: true });
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    click(button("Label reps"));
    const step = (name: string) => click(q(`button[aria-label="${name}"]`) as HTMLElement);
    pause.mockClear();
    step("Forward 0.1 seconds");
    expect(pause).toHaveBeenCalled();
    expect(current).toBeCloseTo(2.1, 6);
    step("Back 1 second");
    expect(current).toBeCloseTo(1.1, 6);
    step("Back 1 second");
    step("Back 1 second");
    expect(current).toBe(0);
    current = 4.95;
    step("Forward 1 second");
    expect(current).toBe(5);
    expect(q('[aria-label="Video position"]')!.getAttribute("aria-valuenow")).toBe("5");
  });

  it("keeps model output hidden and the labels blind when stepping", () => {
    click(button("Label reps"));
    click(q('button[aria-label="Forward 1 second"]') as HTMLElement);
    click(q('button[aria-label="Back 0.1 seconds"]') as HTMLElement);
    expect(modelShown()).toEqual({ overlay: false, chart: false, badges: false });
    expect(container.textContent).not.toContain("saved as model-assisted");
    expect(container.textContent).not.toContain("The overlay was shown while labeling");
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

  it("hides the model's no-pose result while labeling until the annotator asks for it", () => {
    const base = clip();
    const noPose: Clip = { ...base, status: "no-pose", pose: { ...base.pose!,
      frames: [{ index: 0, time: 0, landmarks: null, worldLandmarks: null }],
      coverage: { totalFrames: 1, framesWithPose: 0, detectionRate: 0, meanVisibility: 0 } } };
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={noPose} retainMedia={() => () => {}} />));
    expect(container.textContent).toContain("No pose detected");
    click(button("Label reps"));
    expect(container.textContent).not.toContain("No pose detected");
    expect(modelShown()).toEqual({ overlay: false, chart: false, badges: false });
    click(button("Show them"));
    expect(container.textContent).toContain("No pose detected");
    expect(container.textContent).toContain("saved as model-assisted");
  });
});

describe("recording ID from the clip's file", () => {
  it("passes the selected file to the labeling panel, which fills the ID by slicing it, never fetching", async () => {
    const file = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], { type: "video/mp4" });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("no fetch"); });
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={{ ...clip(), file }} retainMedia={() => () => {}} />));
    click(button("Label reps"));
    const expected = await fingerprintVideo(file);
    const field = () => [...container.querySelectorAll("label")].find((l) => l.textContent?.startsWith("Recording ID"))!.querySelector("input")!;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(field().value).toBe(expected);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
