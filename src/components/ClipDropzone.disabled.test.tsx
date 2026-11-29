import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ClipDropzone } from "./ClipDropzone";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

// The blocked message explains what to do next, so no ancestor may fade it.
it("keeps the blocked message at full opacity while only the controls fade", () => {
  act(() => root.render(<ClipDropzone onSelect={() => null} disabled disabledMessage="Remove the current clip to choose another" />));
  const message = [...container.querySelectorAll("div")].find(div => div.textContent === "Remove the current clip to choose another")!;
  expect(message).toBeDefined();
  for (let node: Element | null = message; node && node !== container; node = node.parentElement) {
    expect(node.className).not.toMatch(/(^|\s)opacity-/);
  }
  expect(container.querySelector("button")!.className).toMatch(/disabled:opacity-40/);
});
