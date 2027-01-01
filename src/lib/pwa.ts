"use client";

import { useSyncExternalStore } from "react";

export type PwaPlatform = "ios-safari" | "ios-other" | "android" | "desktop";

export interface PwaState {
  isStandalone: boolean;
  canNativeInstall: boolean;
  isDocFullscreen: boolean;
  platform: PwaPlatform;
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const SERVER_SNAPSHOT: PwaState = Object.freeze({
  isStandalone: false,
  canNativeInstall: false,
  isDocFullscreen: false,
  platform: "desktop",
});

const subscribers = new Set<() => void>();

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let appInstalledOverride = false;
let cachedClientSnapshot: PwaState | null = null;
let attachCount = 0;
let detachListeners: (() => void) | null = null;

function detectPlatform(): PwaPlatform {
  if (typeof navigator === "undefined") {
    return "desktop";
  }

  const ua = navigator.userAgent || "";
  const isIosDevice =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isIosDevice) {
    return /(crios|fxios|edgios|opios)/i.test(ua) ? "ios-other" : "ios-safari";
  }

  if (/android/i.test(ua)) {
    return "android";
  }

  return "desktop";
}

function computeIsStandalone(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (appInstalledOverride) {
    return true;
  }

  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) {
    return true;
  }

  try {
    if (window.matchMedia("(display-mode: standalone)").matches) {
      return true;
    }
    if (window.matchMedia("(display-mode: fullscreen)").matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors in restricted environments
  }

  return false;
}

function computeIsDocFullscreen(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

function getClientSnapshot(): PwaState {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }

  const isStandalone = computeIsStandalone();
  const canNativeInstall = deferredPrompt !== null && !isStandalone;
  const isDocFullscreen = computeIsDocFullscreen();
  const platform = detectPlatform();

  if (
    cachedClientSnapshot &&
    cachedClientSnapshot.isStandalone === isStandalone &&
    cachedClientSnapshot.canNativeInstall === canNativeInstall &&
    cachedClientSnapshot.isDocFullscreen === isDocFullscreen &&
    cachedClientSnapshot.platform === platform
  ) {
    return cachedClientSnapshot;
  }

  cachedClientSnapshot = Object.freeze({
    isStandalone,
    canNativeInstall,
    isDocFullscreen,
    platform,
  });

  return cachedClientSnapshot;
}

function getServerSnapshot(): PwaState {
  return SERVER_SNAPSHOT;
}

function notifySubscribers(): void {
  // Refresh snapshot eagerly before notifying React listeners
  getClientSnapshot();
  subscribers.forEach((listener) => listener());
}

function listenMediaQuery(query: string, onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }

  let mql: MediaQueryList;
  try {
    mql = window.matchMedia(query);
  } catch {
    return () => {};
  }

  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }

  if (typeof mql.addListener === "function") {
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }

  return () => {};
}

function attachDomListeners(): () => void {
  const handleBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  };

  const handleAppInstalled = () => {
    deferredPrompt = null;
    appInstalledOverride = true;
    notifySubscribers();
  };

  const handleDisplayModeChange = () => {
    notifySubscribers();
  };

  const handleFullscreenChange = () => {
    notifySubscribers();
  };

  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  window.addEventListener("appinstalled", handleAppInstalled);
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

  const unlistenStandalone = listenMediaQuery(
    "(display-mode: standalone)",
    handleDisplayModeChange
  );
  const unlistenFullscreen = listenMediaQuery(
    "(display-mode: fullscreen)",
    handleDisplayModeChange
  );

  return () => {
    window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.removeEventListener("appinstalled", handleAppInstalled);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    unlistenStandalone();
    unlistenFullscreen();
  };
}

/**
 * Attach idempotent global listeners for PWA installability, standalone display mode,
 * and browser fullscreen transitions. Safe no-op during SSR.
 */
export function initPwaListeners(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  attachCount += 1;
  if (attachCount === 1) {
    detachListeners = attachDomListeners();
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    attachCount = Math.max(0, attachCount - 1);
    if (attachCount === 0 && detachListeners) {
      detachListeners();
      detachListeners = null;
    }
  };
}

function subscribePwa(listener: () => void): () => void {
  subscribers.add(listener);
  const stopListening = initPwaListeners();
  return () => {
    subscribers.delete(listener);
    stopListening();
  };
}

/**
 * Subscribe cleanly to PWA install & fullscreen status using an SSR-safe,
 * referentially stable external store snapshot.
 */
export function usePwaStatus(): PwaState {
  return useSyncExternalStore(subscribePwa, getClientSnapshot, getServerSnapshot);
}

/**
 * Trigger the browser's cached native install prompt (`beforeinstallprompt`), if available.
 */
export async function triggerNativeInstall(): Promise<
  "accepted" | "dismissed" | "unavailable"
> {
  if (typeof window === "undefined" || !deferredPrompt) {
    return "unavailable";
  }

  const promptEvent = deferredPrompt;
  deferredPrompt = null;

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      appInstalledOverride = true;
    }
    notifySubscribers();
    return choice.outcome === "accepted" ? "accepted" : "dismissed";
  } catch {
    notifySubscribers();
    return "unavailable";
  }
}

/**
 * Enter or exit document fullscreen cleanly with safe handling for unsupported
 * mobile browsers such as iPhone Safari.
 */
export async function toggleDocumentFullscreen(): Promise<boolean> {
  if (typeof document === "undefined") {
    return false;
  }

  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    const isCurrentlyFullscreen = Boolean(
      document.fullscreenElement || doc.webkitFullscreenElement
    );

    if (isCurrentlyFullscreen) {
      if (typeof document.exitFullscreen === "function") {
        await document.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === "function") {
        await doc.webkitExitFullscreen();
      }
    } else if (typeof root.requestFullscreen === "function") {
      try {
        await root.requestFullscreen({ navigationUI: "hide" });
      } catch (err) {
        if (err instanceof TypeError) {
          await root.requestFullscreen();
        } else {
          throw err;
        }
      }
    } else if (typeof root.webkitRequestFullscreen === "function") {
      await root.webkitRequestFullscreen();
    } else {
      return false;
    }
  } catch {
    // Fullscreen API is unavailable or blocked (e.g., iPhone Safari)
  }

  const active = computeIsDocFullscreen();
  notifySubscribers();
  return active;
}
