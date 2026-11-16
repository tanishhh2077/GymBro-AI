import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PoseResult } from "@/types";
import { AnnotationPanel } from "./AnnotationPanel";
import { createUnsavedChanges, UnsavedChangesContext, type UnsavedChanges } from "./unsavedChanges";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
type SaveFn = (text: string, filename: string, format: "json" | "csv") => Promise<"download" | "share">;
let save: ReturnType<typeof vi.fn<SaveFn>>;
let props: Parameters<typeof AnnotationPanel>[0];
let now = 0;
let registry: UnsavedChanges;

const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));
const pose: PoseResult = {
  frames: [{ index: 0, time: 0, landmarks, worldLandmarks: null }, { index: 1, time: 0.5, landmarks: null, worldLandmarks: null }],
  fps: 30, duration: 5, width: 1280, height: 720, delegate: "CPU",
  coverage: { totalFrames: 2, framesWithPose: 1, detectionRate: 0.5, meanVisibility: 0.9 },
};

function render(overrides: Partial<typeof props> = {}) {
  props = { ...props, ...overrides };
  act(() => root.render(<UnsavedChangesContext.Provider value={registry}><AnnotationPanel {...props} /></UnsavedChangesContext.Provider>));
}
const at = (time: number) => { now = time; };
const key = (k: string, target: EventTarget = window) =>
  act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
const button = (name: string) => {
  const found = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(name));
  if (!found) throw new Error(`Missing button ${name}`);
  return found;
};
const marks = () => [...container.querySelectorAll('ol[aria-label="Marks in time order"] li')].map((li) => li.textContent);
const input = (label: string) =>
  [...container.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))!.querySelector("input")!;
function type(label: string, value: string) {
  const el = input(label);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { setter.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function click(b: HTMLElement) { await act(async () => { b.click(); }); }
function fillDetails(sawOverlay: "Yes" | "No" = "No") {
  type("Recording ID", "p01-bench-1");
  type("Annotator nickname", "annotator-a");
  type("Consent reference", "self");
  act(() => { input("I have not seen").click(); });
  const radio = [...container.querySelectorAll('input[type="radio"]')].find((r) => r.parentElement?.textContent?.trim() === sawOverlay) as HTMLInputElement;
  act(() => { radio.click(); });
}
function markOneRep() {
  at(1); key("s"); at(1.5); key("b"); at(2); key("e");
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  save = vi.fn<SaveFn>(async () => "download");
  now = 0;
  registry = createUnsavedChanges();
  props = { open: true, getTime: () => now, duration: 5, pose, onSeek: vi.fn(), modelVisible: false, onShowModel: vi.fn(), onHideModel: vi.fn(), save };
  render();
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("AnnotationPanel", () => {
  it("records keyboard marks at the current video time in time order", () => {
    at(2); key("e"); at(1); key("S"); at(1.5); key("b");
    expect(marks().map((m) => m?.split("Remove")[0])).toEqual(["1.00 sRep start", "1.50 sBottom", "2.00 sRep end"]);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Bottom marked at 1.50 s");
  });

  it("ignores shortcut letters typed into a text field", () => {
    key("s", input("Recording ID"));
    expect(marks()).toEqual([]);
  });

  it("alternates the hidden key between the start and end of a hidden stretch", async () => {
    at(3); key("h");
    expect(button("Can label again")).toBeTruthy();
    at(3.5); key("h");
    expect(button("Can't label from here")).toBeTruthy();
    markOneRep();
    fillDetails();
    await click(button("Save marks"));
    const rows = (save.mock.calls[0][0] as string).split(/\r?\n/).filter((r) => /^\d/.test(r)).map((r) => { const [t, e] = r.split(","); return [Number(t), e]; });
    expect(rows).toEqual([[0, "coverage_start"], [1, "rep_start"], [1.5, "bottom"], [2, "rep_end"],
      [3, "unknown_start"], [3.5, "unknown_end"], [5, "coverage_end"]]);
  });

  it("shows a problem beside a mark and refuses to save until marks and details are valid", async () => {
    at(2); key("e");
    expect(container.textContent).toContain("Problem:");
    await click(button("Save labels"));
    expect(save).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Recording ID");
  });

  it("saves labels as a gymbro.annotation file with the annotator's own statements", async () => {
    markOneRep();
    fillDetails("No");
    await click(button("Save labels"));
    expect(save).toHaveBeenCalledTimes(1);
    const [text, filename, format] = save.mock.calls[0];
    expect([filename, format]).toEqual(["p01-bench-1.annotation.json", "json"]);
    const saved = JSON.parse(text);
    expect(saved).toMatchObject({
      format: "gymbro.annotation", version: 1, recordingId: "p01-bench-1", annotatorId: "annotator-a",
      blind: true, modelAssisted: false, coverage: { start: 0, end: 5 },
      repetitions: [{ start: 1, bottom: 1.5, end: 2 }],
      provenance: { kind: "consented-private", consentRef: "self" },
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain("saved to your downloads");
  });

  it("marks labels model-assisted when the overlay was watched before or shown during labeling", async () => {
    markOneRep();
    fillDetails("Yes");
    await click(button("Save labels"));
    expect(JSON.parse(save.mock.calls[0][0]).modelAssisted).toBe(true);

    save.mockClear();
    act(() => { [...container.querySelectorAll('input[type="radio"]')].find((r) => r.parentElement?.textContent?.trim() === "No")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    render({ modelVisible: true });
    render({ modelVisible: false });
    await click(button("Save labels"));
    expect(JSON.parse(save.mock.calls[0][0]).modelAssisted).toBe(true);
  });

  it("saves the marks CSV and the pose trace under the recording ID", async () => {
    markOneRep();
    fillDetails();
    await click(button("Save marks"));
    expect(save.mock.calls[0].slice(1)).toEqual(["p01-bench-1.marks.csv", "csv"]);
    expect(save.mock.calls[0][0]).toContain("time_s,event,note");
    await click(button("Save pose data"));
    const [trace, name] = save.mock.calls[1];
    expect(name).toBe("p01-bench-1.pose-trace.json");
    const parsed = JSON.parse(trace);
    expect(parsed).toMatchObject({ format: "gymbro.pose-trace", version: 1, recordingId: "p01-bench-1" });
    expect(parsed.frames[1].landmarks).toBeNull();
  });

  it("offers no pose save without a pose result and reports a failed save", async () => {
    render({ pose: undefined });
    expect([...container.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Save pose data"))).toBe(false);
    save.mockRejectedValueOnce(new Error("Disk full."));
    markOneRep();
    fillDetails();
    await click(button("Save labels"));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Disk full.");
  });

  it("stops shortcuts and hides itself while closed without losing marks", () => {
    markOneRep();
    render({ open: false });
    key("s");
    expect(container.querySelector("section")?.hasAttribute("hidden")).toBe(true);
    render({ open: true });
    expect(marks()).toHaveLength(3);
  });

  it("rounds a mark at the very end of the clip down so it stays inside the clip", () => {
    render({ duration: 10.0335 });
    at(10.0335); key("e");
    expect(marks()[0]).toContain("10.03 s");
    expect(container.textContent).not.toContain("outside the clip");
  });

  it("records who labeled and the blind/model-assisted answers as CSV comment lines", async () => {
    markOneRep();
    fillDetails("Yes");
    await click(button("Save marks"));
    const lines = (save.mock.calls[0][0] as string).split("\n");
    expect(lines.slice(0, 4)).toEqual([
      "# GymBro AI app labeling v1",
      "# recordingId=p01-bench-1 annotatorId=annotator-a rubricVersion=draft-exercise-reps-0",
      "# blind=true modelAssisted=true",
      "time_s,event,note",
    ]);
  });

  it("registers unsaved marks with the app's leave guard until they are saved", async () => {
    expect(registry.forms.size).toBe(0);
    markOneRep();
    expect(registry.forms.size).toBe(1);
    fillDetails();
    await click(button("Save labels"));
    expect(registry.forms.size).toBe(0);
    at(3); key("s");
    expect(registry.forms.size).toBe(1);
  });

  it("has nothing unsaved once every mark is removed again", async () => {
    markOneRep();
    fillDetails();
    await click(button("Save labels"));
    for (let i = 0; i < 3; i++) await click(button("Undo last mark"));
    expect(marks()).toEqual([]);
    expect(registry.forms.size).toBe(0);
  });

  it("names only the details the pose file needs when its save is refused", async () => {
    await click(button("Save pose data"));
    const message = container.querySelector('[role="alert"]')?.textContent ?? "";
    expect(message).toContain("Recording ID");
    expect(message).toContain("Consent reference");
    expect(message).not.toContain("Annotator nickname");
    expect(save).not.toHaveBeenCalled();
  });
});


it('keeps marks across exercise changes and saves the chosen id in CSV comments', async () => {
  render({ exerciseId: 'back-squat' });
  markOneRep(); fillDetails();
  render({ exerciseId: 'calf-raise' });
  expect(marks()).toHaveLength(3);
  await click(button('Save marks'));
  expect(save.mock.calls[0][0]).toContain('# exerciseId=calf-raise');
  expect(input('Rubric version').value).toBe('draft-exercise-reps-0');
});
