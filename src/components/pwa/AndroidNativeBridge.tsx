"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { App as CapacitorApp } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { isAndroidNativeApp } from "@/lib/android-native";

const TRUSTED_WEB_HOST = "watchtogether-sigma.vercel.app";

export function AndroidNativeBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!isAndroidNativeApp()) {
      return;
    }

    let backListenerHandle: { remove: () => Promise<void> } | null = null;
    let urlListenerHandle: { remove: () => Promise<void> } | null = null;
    let active = true;

    void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: "#07090F" }).catch(() => {});
    void SplashScreen.hide().catch(() => {});

    void CapacitorApp.addListener("appUrlOpen", (event) => {
      if (!active || !event.url) return;
      try {
        const parsed = new URL(event.url);
        if (parsed.hostname !== TRUSTED_WEB_HOST) return;
        const targetPath = `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
        router.push(targetPath);
      } catch {
        // Ignore malformed external deep links
      }
    })
      .then((handle) => {
        if (active) {
          urlListenerHandle = handle;
        } else {
          void handle.remove();
        }
      })
      .catch(() => {});

    void CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
        return;
      }

      if (typeof document !== "undefined") {
        const openDialog = document.querySelector('[role="dialog"]');
        if (openDialog) {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
          return;
        }
      }

      if (canGoBack && window.location.pathname !== "/") {
        window.history.back();
        return;
      }

      if (window.location.pathname !== "/") {
        router.push("/");
        return;
      }

      void CapacitorApp.minimizeApp().catch(() => {});
    })
      .then((handle) => {
        if (active) {
          backListenerHandle = handle;
        } else {
          void handle.remove();
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      void backListenerHandle?.remove();
      void urlListenerHandle?.remove();
    };
  }, [router]);

  return null;
}
