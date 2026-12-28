import type { PluginListenerHandle } from "@capacitor/core";

export interface NativeBackButtonOptions {
  isNative: boolean;
  platform: string;
  app: { addListener(event: "backButton", listener: (event: { canGoBack: boolean }) => void): Promise<PluginListenerHandle> };
  document: Document;
  onError?: (message: string) => void;
}

/**
 * Android's back gesture closes the open Settings sheet or intro, as Android users expect.
 * Without a listener Capacitor only goes back through page history, which the app never adds,
 * so back did nothing at all. A screen with its own back button uses that. Elsewhere back keeps the earlier behavior.
 */
export function connectNativeBackButton(options: NativeBackButtonOptions): () => void {
  if (!options.isNative || options.platform !== "android") return () => {};
  const report = options.onError ?? ((message: string) => console.warn(message));
  const doc = options.document;
  let disposed = false;
  let owned: PluginListenerHandle | undefined;

  const onBack = ({ canGoBack }: { canGoBack: boolean }) => {
    if (disposed) return;
    // Both dialogs close on Escape: the Radix sheet listens on the document and the intro on itself.
    // Escape goes only to an open dialog because History's search field clears itself on Escape.
    const dialog = [...doc.querySelectorAll<HTMLElement>('[role="dialog"]')]
      .filter(element => element.getAttribute("data-state") !== "closed").at(-1);
    if (dialog) {
      const active = doc.activeElement;
      const target = active && dialog.contains(active) ? active : dialog;
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      return;
    }
    // The lifting screens have their own back button, and it always names the right place to go.
    const back = doc.querySelector<HTMLElement>("[data-app-back]");
    if (back) back.click();
    else if (canGoBack) doc.defaultView?.history.back();
  };
  const release = (handle: PluginListenerHandle) => {
    void handle.remove().catch(() => report("Could not release the native back button listener."));
  };

  try {
    void options.app.addListener("backButton", onBack).then(handle => {
      if (disposed) release(handle);
      else owned = handle;
    }, () => {
      if (!disposed) report("Native back button handling could not be connected.");
    });
  } catch {
    report("Native back button handling could not be connected.");
  }

  return () => {
    if (disposed) return;
    disposed = true;
    if (owned) { release(owned); owned = undefined; }
  };
}
