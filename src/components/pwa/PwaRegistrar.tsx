"use client";

import { useEffect } from "react";
import { initPwaListeners } from "@/lib/pwa";

export function PwaRegistrar() {
  useEffect(() => {
    const cleanupListeners = initPwaListeners();

    const registerServiceWorker = async () => {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
        return;
      }

      try {
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      } catch {
        // Ignore service worker registration errors in unsupported or restricted contexts
      }
    };

    void registerServiceWorker();

    return () => {
      cleanupListeners();
    };
  }, []);

  return null;
}
