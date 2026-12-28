import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PluginListenerHandle } from "@capacitor/core";
import { AppSettings } from "@/components/AppSettings";
import { FirstRunIntro } from "@/components/FirstRunIntro";
import { connectNativeBackButton } from "./nativeBackButton";

// Android's back gesture reaches the page only through this listener; while the app has
// none, Capacitor's handler does nothing because the app never adds browser history.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

function fakeApp() {
  let listener: ((event: { canGoBack: boolean }) => void) | undefined;
  const remove = vi.fn(async () => {});
  const app = {
    addListener: vi.fn((_event: "backButton", callback: (event: { canGoBack: boolean }) => void) => {
      listener = callback;
      return Promise.resolve({ remove } as PluginListenerHandle);
    }),
  };
  return { app, remove, back: (canGoBack = false) => act(async () => listener!({ canGoBack })) };
}

function settings(onOpenChange: (open: boolean) => void) {
  return <AppSettings open onOpenChange={onOpenChange} appearance={null} onNavigate={() => false} hasAccount={false} introOpen={false} />;
}

it("closes the open Settings sheet on Android back", async () => {
  const native = fakeApp();
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app: native.app, document });
  const openChange = vi.fn();
  await act(async () => root.render(settings(openChange)));
  await native.back();
  expect(openChange).toHaveBeenCalledWith(false);
  disconnect();
});

it("closes the first-run intro on Android back", async () => {
  const native = fakeApp();
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app: native.app, document });
  const close = vi.fn();
  await act(async () => root.render(<FirstRunIntro onClose={close} />));
  await native.back();
  expect(close).toHaveBeenCalledOnce();
  disconnect();
});

it("keeps going back through page history when nothing is open, and otherwise does nothing", async () => {
  const native = fakeApp();
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app: native.app, document });
  const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const keys = vi.fn();
  document.addEventListener("keydown", keys);
  await native.back(false);
  expect(historyBack).not.toHaveBeenCalled();
  await native.back(true);
  expect(historyBack).toHaveBeenCalledOnce();
  // Escape also clears History's search field, so it is sent only to an open dialog.
  expect(keys).not.toHaveBeenCalled();
  document.removeEventListener("keydown", keys);
  disconnect();
});

it("registers only on Android and releases its own listener, including one delivered late", async () => {
  const ios = fakeApp();
  connectNativeBackButton({ isNative: true, platform: "ios", app: ios.app, document })();
  connectNativeBackButton({ isNative: false, platform: "web", app: ios.app, document })();
  expect(ios.app.addListener).not.toHaveBeenCalled();
  const android = fakeApp();
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app: android.app, document });
  await act(async () => {});
  disconnect();
  expect(android.remove).toHaveBeenCalledOnce();
  const late = fakeApp();
  connectNativeBackButton({ isNative: true, platform: "android", app: late.app, document })();
  await act(async () => {});
  expect(late.remove).toHaveBeenCalledOnce();
});

it("reports a registration the bridge refuses", async () => {
  const onError = vi.fn();
  const app = { addListener: vi.fn(() => Promise.reject(new Error("bridge"))) };
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app, document, onError });
  await act(async () => {});
  expect(onError).toHaveBeenCalledWith("Native back button handling could not be connected.");
  disconnect();
});

it("uses the screen's own back button, but only once open sheets are closed", async () => {
  const native = fakeApp();
  const disconnect = connectNativeBackButton({ isNative: true, platform: "android", app: native.app, document });
  const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const back = vi.fn(), close = vi.fn();
  await act(async () => root.render(<><button type="button" data-app-back onClick={back}>Back</button><FirstRunIntro onClose={close} /></>));
  await native.back(true);
  expect(close).toHaveBeenCalledOnce(); expect(back).not.toHaveBeenCalled();
  await act(async () => root.render(<button type="button" data-app-back onClick={back}>Back</button>));
  await native.back(true);
  expect(back).toHaveBeenCalledOnce(); expect(historyBack).not.toHaveBeenCalled();
  disconnect();
});
