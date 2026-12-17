import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keys, keysThenSubmit, type Keystroke } from "@/testDropped";
import { AnnotationPanel } from "./AnnotationPanel";
import { createUnsavedChanges, UnsavedChangesContext } from "./unsavedChanges";

// A dropped comma turns a typed 1,5 s into 15 s, which a clip of 15 s or longer accepts, so a rep mark in the
// study's labels would move without a word; the time must not be saved until it is retyped.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const DROPPED_TIME = "A typed character was not accepted, so this time may be wrong. Select the time and retype it with a point for decimals, or delete it.";
/** "1,5" typed over the selected time in a field whose browser drops the comma: it ends up holding 15. */
const COMMA: readonly Keystroke[] = [["1", "1"], [",", null], ["5", "15"]];
/** "1.5" typed over the selected time. */
const RETYPED: readonly Keystroke[] = [["1", "1"], [".", "1"], ["5", "1.5"]];
let root: Root; let container: HTMLDivElement; let now: number;

const alerts = () => [...container.querySelectorAll("[role=alert]")].map(alert => alert.textContent);
const timeField = () => container.querySelector<HTMLInputElement>('input[aria-label="Mark time (seconds)"]')!;
const markAt = (event: string, time: string) => container.querySelector(`button[aria-label="Go to ${event} at ${time}"]`);
async function click(selector: string) { await act(async () => { container.querySelector<HTMLButtonElement>(selector)!.click(); }); }
const button = (name: string) => [...container.querySelectorAll("button")].find(b => b.textContent?.trim() === name)!;
async function press(name: string) { await act(async () => { button(name).click(); }); }
async function mark(key: string, time: number) {
  now = time;
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
}

beforeEach(async () => {
  now = 0;
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<UnsavedChangesContext.Provider value={createUnsavedChanges()}>
    <AnnotationPanel open getTime={() => now} duration={20} onSeek={vi.fn()} modelVisible={false} onShowModel={vi.fn()} onHideModel={vi.fn()} />
  </UnsavedChangesContext.Provider>));
  await mark("s", 1); await mark("b", 3); await mark("e", 4);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it("flags a mark time that dropped a comma and moves nothing until it is retyped", async () => {
  await click('button[aria-label="Edit time of Bottom at 3.00 s"]');
  const field = timeField();
  await keys(field, COMMA);
  expect(field.value).toBe("15");
  expect(alerts()).toEqual([DROPPED_TIME]);
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(field.getAttribute("aria-describedby")).toBe(container.querySelector("[role=alert]")!.id);
  await press("Save time");
  expect(markAt("Bottom", "3.00 s")).not.toBeNull();
  expect(markAt("Bottom", "15.00 s")).toBeNull();
  expect(timeField().value).toBe("15");
  expect(alerts()).toContain("Time not saved. Retype the time first.");
  expect(document.activeElement).toBe(field);
  await keys(field, RETYPED);
  expect(alerts()).toEqual([]);
  await press("Save time");
  expect(markAt("Bottom", "1.50 s")).not.toBeNull();
  expect(timeField()).toBeNull();
});

it("refuses a dropped comma when Save follows the last key with no timer turn in between", async () => {
  await click('button[aria-label="Edit time of Bottom at 3.00 s"]');
  await keysThenSubmit(timeField(), COMMA);
  expect(markAt("Bottom", "3.00 s")).not.toBeNull();
  expect(timeField().value).toBe("15");
});

it.each([
  ["0.25", [["0", "0"], [".", "0"], ["2", "0.2"], ["5", "0.25"]], "0.25 s"],
  ["12", [["1", "1"], ["2", "12"]], "12.00 s"],
] as const)("moves a mark to an ordinary typed time %s with no flag", async (_, typed, shown) => {
  await click('button[aria-label="Edit time of Rep start at 1.00 s"]');
  await keys(timeField(), typed);
  expect(alerts()).toEqual([]);
  await press("Save time");
  expect(markAt("Rep start", shown)).not.toBeNull();
});

it("drops the flag when Edit fills the field in with another mark's time", async () => {
  await click('button[aria-label="Edit time of Bottom at 3.00 s"]');
  await keys(timeField(), COMMA);
  expect(alerts()).toEqual([DROPPED_TIME]);
  await press("Cancel edit");
  await click('button[aria-label="Edit time of Rep end at 4.00 s"]');
  expect(timeField().value).toBe("4");
  expect(alerts()).toEqual([]);
  expect(timeField().getAttribute("aria-invalid")).not.toBe("true");
  await keys(timeField(), [["5", "5"]]);
  await press("Save time");
  expect(markAt("Rep end", "5.00 s")).not.toBeNull();
});
