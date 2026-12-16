import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import "./index.css";
import { AccountRoot } from "./AccountRoot";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { registerServiceWorkerAfterLoad } from "./pwa/registerServiceWorker";
import { connectNativeBackButton } from "./mobile/nativeBackButton";
import { storageProtection } from "./core/storageProtection";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

createRoot(rootEl).render(
  <StrictMode>
    <AppErrorBoundary>
      <AccountRoot />
    </AppErrorBoundary>
  </StrictMode>,
);

registerServiceWorkerAfterLoad();
// Lives as long as the page, like the root it serves.
connectNativeBackButton({ isNative: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), app: NativeApp, document });
// Ask early so the workout library is protected even if Backup is never opened.
void storageProtection();
