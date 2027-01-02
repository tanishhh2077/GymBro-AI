import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clip } from "@/types";
import { analysisExercise } from "@/core/analysisExercises";
import { VideoStage } from "./VideoStage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
let retain: ReturnType<typeof vi.fn<(id: string) => () => void>>;
let releases: Array<{ attached: boolean; paused: boolean }>;
let states: WeakMap<HTMLMediaElement, { paused: boolean; duration: number }>;

function state(video: HTMLMediaElement) {
  let value = states.get(video);
  if (!value) { value = { paused: true, duration: 5 }; states.set(video, value); }
  return value;
}

function clip(status: Clip["status"] = "ready", id = "a"): Clip {
  return {
    id, name: "bench.mp4", source: "upload", angle: "side", url: `blob:${id}`, status,
    pose: {
      frames: [{ index: 0, time: 0, landmarks: null, worldLandmarks: null }],
      fps: 30, duration: 5, width: 1600, height: 900, delegate: "GPU",
      coverage: { totalFrames: 1, framesWithPose: 0, detectionRate: 0, meanVisibility: 0 },
    },
  };
}

function render(value = clip(), strict = false) {
  const stage = <VideoStage exercise={analysisExercise("bench-press")} clip={value} retainMedia={retain} />;
  act(() => root.render(strict ? <StrictMode>{stage}</StrictMode> : stage));
}

function find<T extends Element>(selector: string): T {
  const element = container.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}
const video = () => find<HTMLVideoElement>("video");
const range = () => find<HTMLInputElement>('input[type="range"]');
const play = () => find<HTMLButtonElement>('button[aria-label="Play"]');
const restart = () => find<HTMLButtonElement>('button[aria-label="Restart"]');
const alert = () => container.querySelector('[role="alert"]');
function emit(type: string) { act(() => { video().dispatchEvent(new Event(type)); }); }
async function click(button: HTMLButtonElement) { await act(async () => { button.click(); }); }

beforeEach(() => {
  states = new WeakMap();
  releases = [];
  retain = vi.fn(() => () => {
    const element = container.querySelector("video");
    releases.push({ attached: !!element?.getAttribute("src"), paused: !element || state(element).paused });
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) { return state(this).paused; });
  vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockImplementation(function (this: HTMLMediaElement) { return state(this).duration; });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    state(this).paused = true; this.dispatchEvent(new Event("pause"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    state(this).paused = false; this.dispatchEvent(new Event("play")); return Promise.resolve();
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

// The rule has its own tests; one test here needs a counted set.
const squat = vi.hoisted(() => ({ counted: false }));
vi.mock("@/core/repFindings", async original => {
  const real = await original<typeof import("@/core/repFindings")>();
  return { ...real, findSquatReps: (pose: Parameters<typeof real.findSquatReps>[0]) => squat.counted
    ? { status: "counted", version: real.REP_FINDINGS_VERSION, side: "left", reps: [{ start: 0, bottom: 1, end: 2 }], movementLeftOut: false, standouts: null, notCompared: [] } : real.findSquatReps(pose) };
});

const lifted = vi.hoisted(() => ({ counted: false }));
vi.mock("@/core/liftFindings", async original => {
  const real = await original<typeof import("@/core/liftFindings")>();
  return { ...real, findLift: (...[pose, lift]: Parameters<typeof real.findLift>) => lifted.counted
    ? { status: "counted", version: real.LIFT_FINDINGS_VERSION, lift, side: "left", reps: [{ start: 0, bottom: 1, end: 2 }], movementLeftOut: false, stoodUpAgain: false, takeaways: [], trace: { seconds: [0, 1, 2], depth: [0, 1, 0], rest: 0 } } : real.findLift(pose, lift) };
});

describe("VideoStage", () => {
  it.each([["deadlift", "deadlift", "deadlifting"], ["bench-press", "bench press", "bench pressing"]] as const)("replays a counted %s, and only that lift", (id, name, doing) => {
    lifted.counted = true;
    vi.stubGlobal("WebGL2RenderingContext", function () {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => root.render(<VideoStage exercise={analysisExercise(id)} clip={clip()} retainMedia={retain} />));
    expect(container.querySelector(`[aria-label="Your ${name}"] h3`)?.textContent).toBe("1 rep");
    expect(container.querySelector(`[aria-label="A 3D figure ${doing} in step with your video"]`)).not.toBeNull();
    expect(container.querySelector('[aria-label="Your squat"]')).toBeNull();
    act(() => root.render(<VideoStage exercise={analysisExercise("biceps-curl")} clip={clip()} retainMedia={retain} />));
    expect(container.querySelector(".replay-body")).toBeNull();
    expect(container.querySelector('[aria-label="Go to a rep"]')).toBeNull();
    lifted.counted = false;
    vi.unstubAllGlobals();
  });

  it("says why a bench press could not be read, without a figure", () => {
    render();
    expect(container.querySelector('[aria-label="Your bench press"]')?.textContent).toContain("Couldn\u2019t replay this one");
    expect(container.querySelector(".replay-body")).toBeNull();
  });

  it("shows squat findings beside the replay, for squats only, and hides them while labeling", async () => {
    const findings = () => container.querySelector('[aria-label="Your squat"]');
    render();
    expect(findings()).toBeNull();
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={clip()} retainMedia={retain} />));
    // This clip has no tracked legs, so it is refused while the replay stays usable.
    expect(findings()?.textContent).toContain("Couldn\u2019t replay this one");
    expect(play().disabled).toBe(false);
    await click([...container.querySelectorAll("button")].find(b => b.textContent === "Label reps")!);
    expect(findings()).toBeNull();
  });

  it("shows the count in the installed app, which is not a development build", () => {
    squat.counted = true;
    vi.stubEnv("DEV", false);
    act(() => root.render(<VideoStage exercise={analysisExercise("back-squat")} clip={clip()} retainMedia={retain} />));
    expect(container.querySelector('[aria-label="Your squat"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Go to a rep"]')).not.toBeNull();
    squat.counted = false;
    vi.unstubAllEnvs();
  });

  it("keeps rep labeling out of released builds, while a clip is processed and after", () => {
    vi.stubEnv("DEV", false);
    const labels = () => [...container.querySelectorAll("button")].filter(b => b.textContent === "Label reps");
    render(clip("processing"));
    expect(labels()).toEqual([]);
    render();
    expect(play().disabled).toBe(false);
    expect(labels()).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("names the seek control and reports selected playback speed without color", async () => {
    render();
    expect(range().getAttribute("aria-label")).toBeTruthy();
    const half = [...container.querySelectorAll("button")].find(button => button.textContent === "0.5×")!;
    await click(half);
    expect(half.getAttribute("aria-pressed")).toBe("true");
    expect(video().playbackRate).toBe(.5);
    expect([...container.querySelectorAll('[aria-pressed="true"]')]).toEqual([half]);
  });

  it("synchronizes paused scrubbing to the actual seeked position", () => {
    render();
    emit("loadedmetadata");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setValue.call(range(), "2");
      range().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(video().currentTime).toBe(2);
    video().currentTime = 1.25;
    emit("seeked");
    expect(Number(range().value)).toBe(1.25);
    expect(state(video()).paused).toBe(true);
  });

  it.each(["play", "restart"] as const)("shows actionable feedback after rejected %s", async (action) => {
    render();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("Playback blocked"));
    await click(action === "play" ? play() : restart());
    expect(alert()?.textContent).toMatch(/playback/i);
    expect(alert()?.textContent).toMatch(/try|remove/i);
    expect(play().disabled).toBe(false);
  });

  it("clears the playback failure after a successful retry", async () => {
    render();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("Blocked"));
    await click(play());
    expect(alert()).not.toBeNull();
    await click(play());
    expect(alert()).toBeNull();
    expect(find<HTMLButtonElement>('button[aria-label="Pause"]')).toBeTruthy();
  });

  it("advises retrying the same video when the pose model could not start", () => {
    // The engine reports every init failure at the initialization stage.
    render({
      ...clip("error", "init"), pose: undefined, errorKind: "init", errorStage: "initialization",
      error: "Failed to create PoseLandmarker.",
    });
    expect(alert()?.textContent).toContain("The pose model could not start");
    expect(alert()?.textContent).not.toContain("did not start in time");
    expect(alert()?.textContent).toContain("Remove the clip, then choose the same video again to retry.");
    expect(alert()?.textContent).not.toContain("try another");
    // A problem with the video itself still points to another clip.
    render({ ...clip("error", "bad"), pose: undefined, errorKind: "video-load", error: "The video could not be decoded." });
    expect(alert()?.textContent).toContain("Remove the clip to try another.");
  });

  // PoseEngine puts the SDK's own error text into every init message, for example
  // "Failed to create PoseLandmarker: TypeError: Failed to fetch" when the model file is blocked.
  it("leads a model start-up failure with a plain sentence and keeps the raw error under Details", () => {
    const raw = "Failed to create PoseLandmarker: TypeError: Failed to fetch";
    render({ ...clip("error", "init"), pose: undefined, errorKind: "init", errorStage: "initialization", error: raw });
    const failure = find('[role="alert"]');
    const details = failure.querySelector("details");
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(details!.querySelector("summary")?.textContent).toBe("Details");
    expect(details!.textContent).toContain(raw);
    // Outside the collapsed disclosure, only plain language and no guessed cause such as a network fault.
    const headline = failure.cloneNode(true) as HTMLElement;
    headline.querySelector("details")!.remove();
    const visible = headline.textContent!;
    expect(visible).toContain("No part of this video was analyzed.");
    expect(visible).not.toMatch(/PoseLandmarker|TypeError|fetch|network|connection|internet/i);
  });

  it("keeps showing a plain engine message directly for other failure kinds", () => {
    render({ ...clip("error", "bad"), pose: undefined, errorKind: "video-load", error: "The video could not be decoded." });
    expect(alert()?.querySelector("details")).toBeNull();
    expect(alert()?.textContent).toContain("The video could not be decoded.");
  });

  it("advises retrying the same video when the pose model did not start in time", () => {
    render({
      ...clip("error", "slow-start"), pose: undefined, errorKind: "timeout", errorStage: "initialization",
      error: "The pose model did not start within the time limit.",
    });
    expect(alert()?.textContent).toContain("The pose model did not start in time");
    expect(alert()?.textContent).not.toContain("Processing took too long");
    expect(alert()?.textContent).toContain("Remove the clip, then choose the same video again to retry.");
    expect(alert()?.textContent).not.toContain("try another");
  });

  it.each(["processing", "seek", "metadata", undefined] as const)(
    "keeps the video-specific advice for a %s timeout",
    (errorStage) => {
      render({
        ...clip("error", `slow-${errorStage}`), pose: undefined, errorKind: "timeout", errorStage,
        error: "Processing did not finish within the time limit.",
      });
      expect(alert()?.textContent).toContain("Processing took too long");
      expect(alert()?.textContent).toContain("Remove the clip to try another.");
      expect(alert()?.textContent).not.toContain("choose the same video again");
    },
  );

  it("updates restart time even if playback cannot start", async () => {
    render();
    emit("loadedmetadata");
    video().currentTime = 3;
    emit("timeupdate");
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("Blocked"));
    await click(restart());
    expect(video().currentTime).toBe(0);
    expect(Number(range().value)).toBe(0);
  });

  it("keeps an existing live region when a completed clip has no pose", async () => {
    render(clip("pending"));
    const region = container.querySelector('[role="status"]');
    expect(region).not.toBeNull();
    expect(region?.textContent).toBe("");
    render(clip("no-pose"));
    expect(container.querySelector('[role="status"]')).toBe(region);
    expect(region?.textContent).toMatch(/no pose detected/i);
    expect(play().disabled).toBe(false);
    expect(container.querySelector("canvas")).toBeNull();
    await click(play());
    expect(state(video()).paused).toBe(false);
  });

  it("labels target sampling and detection without source-fps or form-quality claims", () => {
    const value = clip();
    value.pose!.coverage.detectionRate = .5;
    render(value);
    expect(container.textContent).toMatch(/sampling target/i);
    expect(container.textContent).toContain("30 samples/s");
    expect(container.textContent).toMatch(/50% of sampled positions/i);
    expect(container.textContent).not.toMatch(/30fps|form score/i);
  });

  it.each([
    [4_123.4, "4.1"],
    [0, "0.0"],
    [123_456, "123.5"],
  ])("reports an observed processing time of %s ms as %s seconds", (ms, shown) => {
    render({ ...clip(), processingMs: ms });
    expect(container.textContent).toContain(`Processing took ${shown} seconds on this device`);
  });

  // DESIGN.md: rows of facts are text, not a cluster of badges.
  it("lists the pose coverage facts as plain text rather than chips", () => {
    render({ ...clip(), processingMs: 2_000 });
    const summary = find('[aria-label="Pose coverage summary"]');
    expect(summary.tagName).toBe("UL");
    expect(summary.getAttribute("role")).toBe("list");
    expect([...summary.querySelectorAll("li")].map(item => item.textContent?.trim())).toEqual([
      "GPU", "Sampling target: 30 samples/s", "0% of sampled positions with a pose", "Processing took 2.0 seconds on this device",
    ]);
    expect(summary.querySelector(".chip")).toBeNull();
  });

  it("shows no processing-time badge or placeholder when no time was observed", () => {
    render(clip("no-pose"));
    expect(container.textContent).not.toMatch(/processing took/i);
  });

  it("pins contain-fit and uses finite duration when browser metadata is unavailable", () => {
    render();
    state(video()).duration = Infinity;
    emit("loadedmetadata");
    expect(video().style.objectFit).toBe("contain");
    expect(Number(range().max)).toBe(5);
  });

  it("resets player state for a replacement source and ignores a late old play rejection", async () => {
    render();
    emit("loadedmetadata");
    video().currentTime = 3;
    emit("timeupdate");
    let reject!: (reason: Error) => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(new Promise<void>((_resolve, no) => { reject = no; }));
    await click(play());
    render(clip("ready", "b"));
    await act(async () => { reject(new Error("Old request")); });
    expect(video().getAttribute("src")).toBe("blob:b");
    expect(Number(range().value)).toBe(0);
    expect(alert()).toBeNull();
    expect(play().disabled).toBe(false);
  });

  it("detaches media before releasing a lease, including StrictMode setup/cleanup", () => {
    render(clip(), true);
    expect(retain).toHaveBeenCalledTimes(2);
    expect(video().getAttribute("src")).toBe("blob:a");
    expect(releases).toEqual([{ attached: false, paused: true }]);
    act(() => root.render(null));
    expect(releases).toEqual([{ attached: false, paused: true }, { attached: false, paused: true }]);
  });

  it("reflects real play, pause, and ended events", async () => {
    render(clip("no-pose"));
    await click(play());
    const pause = find<HTMLButtonElement>('button[aria-label="Pause"]');
    await click(pause);
    expect(play()).toBeTruthy();
    await click(play());
    state(video()).paused = true;
    emit("ended");
    expect(play()).toBeTruthy();
  });

  it("synchronizes angle evidence with paused seeks and delegates sample navigation", async () => {
    const c = clip();
    c.pose!.width = 200; c.pose!.height = 100;
    c.pose!.frames = [0, .5, 1].map((time, index) => {
      const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: 1 }));
      landmarks[11] = { x: .2, y: .4, z: 0, visibility: 1 };
      landmarks[13] = { x: .2, y: .6, z: 0, visibility: 1 };
      landmarks[15] = { x: .4, y: index === 1 ? .2 : .6, z: 0, visibility: 1 };
      return { index, time, landmarks, worldLandmarks: null };
    });
    render(c);
    expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('90°');
    video().currentTime = .5; emit("seeked");
    expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('45°');
    const next = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === 'Next sample')!;
    await click(next);
    expect(video().currentTime).toBe(1);
    emit("seeked");
    expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('90°');
    video().currentTime = 0; emit("seeked");
    expect(container.textContent).toContain('Observation 0');
  });

  it("clears the angle panel on a new processing source and retains no-pose replay", () => {
    render();
    expect(container.querySelector('[aria-label="Estimated 2D elbow angles"]')).toBeTruthy();
    render(clip("processing", "b"));
    expect(container.querySelector('[aria-label="Estimated 2D elbow angles"]')).toBeNull();
    render(clip("no-pose", "b"));
    expect(container.querySelector('[aria-label="Left elbow angle"]')?.textContent).toBe('Unavailable');
    expect(play().disabled).toBe(false);
  });

  it("provides accessible valuetext and bounds on the range scrubber", () => {
    render();
    emit("loadedmetadata");
    expect(range().getAttribute("aria-valuetext")).toBe("0:00 of 0:05");
    expect(range().getAttribute("aria-valuemin")).toBe("0");
    expect(range().getAttribute("aria-valuemax")).toBe("5");
    expect(range().getAttribute("aria-valuenow")).toBe("0");
  });

  it("supports keyboard scrubbing and toggle play with Space on the scrubber", async () => {
    render();
    emit("loadedmetadata");
    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(state(video()).paused).toBe(false);

    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(video().currentTime).toBeCloseTo(0.1, 2);

    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
    });
    expect(video().currentTime).toBeCloseTo(1.1, 2);

    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(video().currentTime).toBe(5);

    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    });
    expect(video().currentTime).toBe(0);
  });

  it("steps arrow keys from the playing video's own time, not the last time update", () => {
    render();
    emit("loadedmetadata");
    emit("timeupdate");
    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    // Playback moved on since the last time update (browsers send one about every 250 ms).
    video().currentTime = 2;
    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(video().currentTime).toBeCloseTo(2.1, 6);
    video().currentTime = 3;
    act(() => {
      range().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(video().currentTime).toBeCloseTo(2.9, 6);
  });

  it("toggles playback when clicking the video element directly", async () => {
    render();
    emit("loadedmetadata");
    await act(async () => { video().click(); });
    expect(state(video()).paused).toBe(false);
    await act(async () => { video().click(); });
    expect(state(video()).paused).toBe(true);
  });

  it("groups speed buttons with an accessible name and sets visible focus classes", () => {
    render();
    const group = container.querySelector('[role="group"][aria-label="Playback speed"]');
    expect(group).not.toBeNull();
    const toolbar = container.querySelector('[role="toolbar"][aria-label="Video controls"]');
    expect(toolbar).not.toBeNull();
  });

  it("reports exact progress on a progress bar without a per-frame live region", () => {
    const c = clip("processing", "proc");
    c.progress = { fraction: 0.42, processedFrames: 21, estimatedTotalFrames: 50, currentTime: 1.5, duration: 5 };
    render(c);
    const progressbar = container.querySelector('[role="progressbar"]');
    expect(progressbar).not.toBeNull();
    expect(progressbar?.getAttribute("aria-valuenow")).toBe("42");
    expect(progressbar?.getAttribute("aria-label")).toBeTruthy();
    // The workspace announces coarse steps; the ring's text changes every frame.
    const live = [...container.querySelectorAll('[aria-live], [role="status"]')].map((region) => region.textContent).join("");
    expect(live).not.toContain("42%");
    expect(live).not.toContain("21 frames");
  });

  // DESIGN.md: no decorative shapes; the warning icon and the title carry the failure.
  it("draws the failure's warning icon without a tinted disc behind it", () => {
    render({ ...clip("error", "e"), pose: undefined, errorKind: "detect", error: "Synthetic failure." });
    const alert = find('[role="alert"]');
    expect(alert.querySelector("svg")!.parentElement).toBe(alert);
    expect(alert.querySelector(".rounded-full, [class*='bg-danger']")).toBeNull();
  });

  // The video is processed on the device and never uploaded, so its name must not say otherwise.
  it("names the video without calling it uploaded", () => {
    render();
    expect(video().getAttribute("aria-label")).toBe("Selected video");
    expect(container.innerHTML).not.toMatch(/upload/i);
  });

  // A 160 x 240 portrait clip at 320 px with Larger text: an overlay sized to the
  // video's own box cut the icon off above the video and ran the advice over Play.
  it("lets a failure message widen and grow the stage instead of overflowing the video's box", () => {
    render({ ...clip("error", "e"), pose: undefined, errorKind: "init", error: "Failed to create PoseLandmarker." });
    const box = video().parentElement!;
    const failure = find('[role="alert"]');
    expect(box.contains(failure)).toBe(false);
    // Both share the full-width stage's one grid cell, so the taller of the two sets its height.
    expect(failure.parentElement).toBe(box.parentElement);
    expect(box.parentElement!.className).toMatch(/(^|\s)grid(\s|$)/);
    for (const element of [box, failure]) expect(element.className).toMatch(/(^|\s)col-start-1 row-start-1(\s|$)/);
    expect(failure.className).not.toMatch(/(^|\s)absolute(\s|$)/);
  });

  // The video's box is positioned, and positioned boxes paint above unpositioned ones,
  // so an unpositioned message sat under the video's decoded black frame in Chromium.
  it("paints the failure message above the video that shares its grid cell", () => {
    render({ ...clip("error", "e"), pose: undefined, errorKind: "init", error: "Failed to create PoseLandmarker." });
    const box = video().parentElement!;
    const failure = find('[role="alert"]');
    expect(box.className).toMatch(/(^|\s)relative(\s|$)/);
    expect(failure.className).toMatch(/(^|\s)relative(\s|$)/);
    // Equal stacking levels paint in document order, so the message must come after the box.
    expect(box.compareDocumentPosition(failure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws the progress ring in ivory, which stands out on the black overlay", () => {
    const c = clip("processing", "ring");
    c.progress = { fraction: 0.42, processedFrames: 21, estimatedTotalFrames: 50, currentTime: 1.5, duration: 5 };
    render(c);
    const rings = container.querySelectorAll('[role="progressbar"] circle');
    expect(rings[1]?.getAttribute("stroke")).toBe("rgb(var(--accent-rgb))");
  });

  // At 360 px with Larger text the buttons and time left the slider a few pixels wide.
  it("lets the time readout wrap below so the position slider keeps a usable width", () => {
    render();
    const row = range().parentElement!;
    expect(row.className).toMatch(/(^|\s)flex-wrap(\s|$)/);
    expect(range().className).toMatch(/(^|\s)min-w-\[6rem\](\s|$)/);
  });

  // DESIGN.md: no glass blur, glows or all-caps labels; panels use the panel radius.
  it.each([
    ["ready", clip()],
    ["processing", { ...clip("processing", "p"), pose: undefined, progress: { fraction: .3, processedFrames: 9, estimatedTotalFrames: 30, currentTime: 1, duration: 5 } }],
    ["error", { ...clip("error", "e"), pose: undefined, errorKind: "detect", error: "Synthetic failure." }],
  ] as const)("draws the %s player without blur, glow or all-caps text", (_name, value) => {
    render(value as Clip);
    expect(container.querySelector('[class*="backdrop-blur"], [class*="shadow-glow"], .uppercase')).toBeNull();
    expect(find('[role="region"][aria-label="Video player"]').className).toMatch(/(^|\s)rounded-xl(\s|$)/);
    expect(find('[role="group"][aria-label="Playback speed"]').textContent).toMatch(/^Speed/);
  });
});

it("seeks the actual video and updates both position controls from the chart", () => {
  render();
  const slider = container.querySelector<HTMLInputElement>('input[aria-label="Chart video position"]');
  expect(slider).not.toBeNull();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, "2.5");
    slider!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(video().currentTime).toBe(2.5);
  expect(range().value).toBe("2.5");
  act(() => { video().currentTime = 1.25; video().dispatchEvent(new Event("seeked")); });
  expect(slider!.value).toBe("1.25");
  expect(range().value).toBe("1.25");
});
