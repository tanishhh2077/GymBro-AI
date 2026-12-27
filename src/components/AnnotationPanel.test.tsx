import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PoseResult } from "@/types";
import { labelInNameMismatches } from "@/testNames";
import { AnnotationPanel } from "./AnnotationPanel";
import { FirstRunIntro } from "./FirstRunIntro";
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

  // In Chromium, S and B pressed on the Settings sheet's Close button marked a rep behind the sheet.
  it("ignores shortcut letters pressed inside a dialog open over the player", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const close = document.createElement("button");
    dialog.append(close);
    document.body.append(dialog);
    at(1); key("s", close); key("b", close);
    dialog.remove();
    expect(marks()).toEqual([]);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("");
    // The player's own buttons still take shortcuts.
    key("s", button("Undo last mark"));
    expect(marks()).toHaveLength(1);
  });

  // The intro's backdrop is outside its dialog box, so a tap on it, or on the
  // intro's text, leaves focus on <body> while the intro still covers the player.
  it("ignores shortcut letters while a modal is open, even with focus on the page body", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const introRoot = createRoot(host);
    act(() => introRoot.render(<FirstRunIntro onClose={() => {}} />));
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    expect(document.activeElement).toBe(document.body);
    at(1); key("s", document.body); key("b", document.body);
    expect(marks()).toEqual([]);
    act(() => introRoot.unmount());
    // An open Radix sheet marks itself with data-state rather than aria-modal.
    const sheet = document.createElement("div");
    sheet.setAttribute("role", "dialog");
    sheet.dataset.state = "open";
    document.body.append(sheet);
    key("s", document.body);
    expect(marks()).toEqual([]);
    // A sheet that is closing has given the page back.
    sheet.dataset.state = "closed";
    key("s", document.body);
    expect(marks()).toHaveLength(1);
    sheet.remove();
    host.remove();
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

const editButton = (event: string) => {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label^="Edit time of ${event} at"]`);
  expect(found, `Edit action for ${event}`).not.toBeNull();
  return found!;
};

it("edits the same mark and exports its corrected time in JSON and CSV", async () => {
  markOneRep(); fillDetails();
  await click(editButton("Bottom"));
  expect(input("Mark time (seconds)").value).toBe("1.5");
  type("Mark time (seconds)", "1.65");
  await click(button("Save time"));
  expect(marks()).toHaveLength(3);
  await click(button("Save labels"));
  expect(JSON.parse(save.mock.calls[0][0]).repetitions).toEqual([{ start: 1, bottom: 1.65, end: 2 }]);
  await click(button("Save marks"));
  expect(save.mock.calls[1][0]).toContain("1.65,bottom,");
  expect(editButton("Bottom")).toBe(document.activeElement);
});

it.each(["", "-0.1", "5.01"])("rejects invalid edit time %s without changing the mark", async (value) => {
  markOneRep();
  await click(editButton("Bottom"));
  type("Mark time (seconds)", value);
  await click(button("Save time"));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Enter a time");
  expect(marks()).toHaveLength(3);
  expect(container.querySelector('button[aria-label="Go to Bottom at 1.50 s"]')).not.toBeNull();
  expect(input("Mark time (seconds)").value).toBe(value);
});

it("cancels a draft without changing a saved mark or its clean state", async () => {
  markOneRep(); fillDetails(); await click(button("Save labels"));
  await click(editButton("Bottom")); type("Mark time (seconds)", "1.7");
  expect(registry.forms.size).toBe(1);
  expect(button("Save labels").disabled).toBe(true);
  await click(button("Cancel edit"));
  expect(registry.forms.size).toBe(0);
  expect(container.querySelector('button[aria-label="Go to Bottom at 1.50 s"]')).not.toBeNull();
  expect(editButton("Bottom")).toBe(document.activeElement);
});

it("rechecks ordering after an edit and keeps corrected saved labels dirty", async () => {
  markOneRep(); fillDetails(); await click(button("Save labels"));
  await click(editButton("Bottom")); type("Mark time (seconds)", "2.5"); await click(button("Save time"));
  expect(marks()[2]).toContain("Bottom");
  expect(container.textContent).toContain("Problem:");
  expect(registry.forms.size).toBe(1);
  await click(button("Save labels"));
  expect(save).toHaveBeenCalledTimes(1);
  await click(editButton("Bottom")); type("Mark time (seconds)", "1.75"); await click(button("Save time"));
  await click(button("Save labels"));
  expect(save).toHaveBeenCalledTimes(2);
  expect(registry.forms.size).toBe(0);
});

it("keeps an unfinished edit while the panel is closed and removes it with its mark", async () => {
  markOneRep();
  await click(editButton("Bottom")); type("Mark time (seconds)", "1.8");
  render({ open: false }); render({ open: true });
  expect(input("Mark time (seconds)").value).toBe("1.8");
  key("s", input("Mark time (seconds)"));
  expect(marks()).toHaveLength(3);
  await click(container.querySelector<HTMLButtonElement>('button[aria-label="Remove Bottom at 1.50 s"]')!);
  expect(container.querySelector('input[aria-label="Mark time (seconds)"]')).toBeNull();
  expect(marks()).toHaveLength(2);
});

it.each([["Rep start", "0"], ["Rep end", "5"]])("accepts a %s edit at the clip boundary %s", async (event, value) => {
  markOneRep(); fillDetails();
  await click(editButton(event)); type("Mark time (seconds)", value); await click(button("Save time"));
  await click(button("Save labels"));
  const rep = JSON.parse(save.mock.calls[0][0]).repetitions[0];
  expect(event === "Rep start" ? rep.start : rep.end).toBe(Number(value));
});

it("refills a tiny edited time in ordinary decimals and counts it as unchanged", async () => {
  markOneRep(); fillDetails();
  await click(editButton("Rep start")); type("Mark time (seconds)", "0.0000001"); await click(button("Save time"));
  await click(button("Save labels"));
  // String(1e-7) is "1e-7", which reads as a code and made the untouched draft look changed.
  await click(editButton("Rep start"));
  expect(input("Mark time (seconds)").value).toBe("0.0000001");
  expect(registry.forms.size).toBe(0);
});

it("rejects a non-finite number and leaves the existing mark unchanged", async () => {
  markOneRep();
  await click(editButton("Bottom")); type("Mark time (seconds)", "1e309"); await click(button("Save time"));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Enter a time");
  expect(container.querySelector('button[aria-label="Go to Bottom at 1.50 s"]')).not.toBeNull();
});

it("drops the editor when undo removes its mark", async () => {
  markOneRep(); await click(editButton("Rep end")); type("Mark time (seconds)", "2.1");
  await click(button("Undo last mark"));
  expect(container.querySelector('input[aria-label="Mark time (seconds)"]')).toBeNull();
  expect(marks()).toHaveLength(2);
});

const VIDEO = new Blob([new Uint8Array(16)], { type: "video/mp4" });

describe("AnnotationPanel recording ID from the video file", () => {
  const HINT = "Filled from the video file, so the same copied video gets the same ID on every phone. You can change it.";
  const hintShown = () => container.textContent?.includes(HINT) ?? false;
  async function settle() { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); }

  it("fills an empty Recording ID from the clip once the panel opens", async () => {
    const fingerprint = vi.fn(async () => "vid-0123456789ab");
    act(() => root.unmount());
    root = createRoot(container);
    render({ open: false, videoFile: VIDEO, fingerprint });
    expect(fingerprint).not.toHaveBeenCalled();
    render({ open: true });
    await settle();
    expect(fingerprint).toHaveBeenCalledTimes(1);
    expect(fingerprint).toHaveBeenCalledWith(VIDEO, expect.any(AbortSignal));
    expect(input("Recording ID").value).toBe("vid-0123456789ab");
    expect(hintShown()).toBe(true);
    render({ open: false }); render({ open: true });
    await settle();
    expect(fingerprint).toHaveBeenCalledTimes(1);
  });

  it("never overwrites an ID the annotator typed, even if the fingerprint arrives later", async () => {
    let resolve!: (id: string) => void;
    const fingerprint = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    render({ videoFile: VIDEO, fingerprint });
    type("Recording ID", "p01-squat-1");
    await act(async () => { resolve("vid-0123456789ab"); });
    expect(input("Recording ID").value).toBe("p01-squat-1");
    expect(hintShown()).toBe(false);
  });

  it("hides the hint once the filled ID is edited", async () => {
    render({ videoFile: VIDEO, fingerprint: async () => "vid-0123456789ab" });
    await settle();
    type("Recording ID", "vid-0123456789ab-b");
    expect(hintShown()).toBe(false);
  });

  it("leaves the field empty and quiet when the file cannot be read", async () => {
    render({ videoFile: VIDEO, fingerprint: async () => { throw new Error("revoked"); } });
    await settle();
    expect(input("Recording ID").value).toBe("");
    expect(hintShown()).toBe(false);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("AnnotationPanel recording ID across closing and StrictMode", () => {
  it("still fills the ID when the panel closes before the fingerprint arrives", async () => {
    let resolve!: (id: string) => void;
    render({ videoFile: VIDEO, fingerprint: () => new Promise<string>((r) => { resolve = r; }) });
    render({ open: false });
    await act(async () => { resolve("vid-0123456789ab"); });
    render({ open: true });
    expect(input("Recording ID").value).toBe("vid-0123456789ab");
  });

  it("fills the ID under StrictMode's effect replay", async () => {
    const fingerprint = vi.fn(async () => "vid-0123456789ab");
    act(() => root.render(
      <StrictMode><UnsavedChangesContext.Provider value={registry}>
        <AnnotationPanel {...props} videoFile={VIDEO} fingerprint={fingerprint} />
      </UnsavedChangesContext.Provider></StrictMode>));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(input("Recording ID").value).toBe("vid-0123456789ab");
  });
});

describe("AnnotationPanel recording ID release", () => {
  it("cancels the fingerprint and applies nothing when the clip's panel unmounts mid-hash", async () => {
    let signal!: AbortSignal;
    let resolve!: (id: string) => void;
    const fingerprint = vi.fn((_file: Blob, s: AbortSignal) => { signal = s; return new Promise<string>((r) => { resolve = r; }); });
    const error = vi.spyOn(console, "error");
    render({ videoFile: VIDEO, fingerprint });
    expect(signal.aborted).toBe(false);
    act(() => root.unmount());
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve("vid-0123456789ab"); });
    expect(error).not.toHaveBeenCalled();
    root = createRoot(container);
  });
});

describe("Save all files", () => {
  type SaveAllFn = (files: ReadonlyArray<{ text: string; filename: string; format: "json" | "csv" }>) => Promise<"download" | "share">;
  let saveAll: ReturnType<typeof vi.fn<SaveAllFn>>;
  const poseBox = () => input("Include pose data");
  beforeEach(() => {
    saveAll = vi.fn<SaveAllFn>(async () => "share");
    render({ saveAll });
  });

  it("saves the same labels and marks as the single buttons in one call, without pose data by default", async () => {
    markOneRep(); fillDetails();
    expect(poseBox().checked).toBe(false);
    await click(button("Save labels"));
    await click(button("Save marks"));
    await click(button("Save all files"));
    expect(saveAll).toHaveBeenCalledTimes(1);
    expect(saveAll.mock.calls[0][0]).toEqual([
      { text: save.mock.calls[0][0], filename: "p01-bench-1.annotation.json", format: "json" },
      { text: save.mock.calls[1][0], filename: "p01-bench-1.marks.csv", format: "csv" },
    ]);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Labels and marks handed to the share sheet.");
  });

  it("adds the pose trace only when the annotator ticks it", async () => {
    markOneRep(); fillDetails();
    act(() => { poseBox().click(); });
    await click(button("Save pose data"));
    await click(button("Save all files"));
    const files = saveAll.mock.calls[0][0];
    expect(files.map((f) => f.filename)).toEqual(["p01-bench-1.annotation.json", "p01-bench-1.marks.csv", "p01-bench-1.pose-trace.json"]);
    expect(files[2].text).toBe(save.mock.calls[0][0]);
  });

  it("offers no pose option without a pose result", () => {
    render({ pose: undefined });
    expect([...container.querySelectorAll("label")].some((l) => l.textContent?.startsWith("Include pose data"))).toBe(false);
  });

  it("refuses invalid marks or details before saving anything", async () => {
    at(1); key("e");
    await click(button("Save all files"));
    expect(saveAll).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/Recording ID/);
  });

  it("clears the leave guard after saving all files", async () => {
    markOneRep(); fillDetails();
    expect(registry.forms.size).toBe(1);
    await click(button("Save all files"));
    expect(registry.forms.size).toBe(0);
  });

  it("reports a cancelled share sheet neutrally and keeps the marks unsaved", async () => {
    markOneRep(); fillDetails();
    saveAll.mockRejectedValueOnce(new Error("Share canceled"));
    await click(button("Save all files"));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Share sheet closed; the files may not have been saved.");
    expect(registry.forms.size).toBe(1);
  });
});

it("reports a cancelled single save neutrally too", async () => {
  markOneRep(); fillDetails();
  save.mockRejectedValueOnce(new Error("Share canceled"));
  await click(button("Save labels"));
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.querySelector('[role="status"]')?.textContent).toBe("Share sheet closed; the files may not have been saved.");
  expect(registry.forms.size).toBe(1);
});

// DESIGN.md: no card nested in the video player's panel. The notice is text with its control.
it.each([true, false])("states the overlay visibility (shown: %s) as text, not a box inside the player", (modelVisible) => {
  render({ modelVisible });
  const notice = [...container.querySelectorAll("p")].find(p => /^The pose overlay and angle chart are (visible|hidden)/.test(p.textContent ?? ""))!;
  expect(notice).toBeDefined();
  expect(notice.parentElement!.className).not.toMatch(/(^|\s)(border|rounded-\S+|bg-\S+)(\s|$)/);
});

// Voice control finds a button by the words on it, so each name starts from the words the button shows.
it("names every mark control with its visible words, including Edit time and its form", async () => {
  markOneRep();
  expect(labelInNameMismatches(container)).toEqual([]);
  await click(button("Edit time"));
  expect(container.querySelector('form[aria-label="Edit Rep start time"]')).not.toBeNull();
  expect(labelInNameMismatches(container)).toEqual([]);
});
