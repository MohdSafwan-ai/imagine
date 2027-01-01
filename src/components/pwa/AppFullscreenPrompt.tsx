"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  MoreVertical,
  PlusSquare,
  Share,
  Sparkles,
  X,
} from "lucide-react";
import {
  toggleDocumentFullscreen,
  triggerNativeInstall,
  usePwaStatus,
} from "@/lib/pwa";

const emptySubscribe = () => () => {};
const getTrue = () => true;
const getFalse = () => false;

export function AppFullscreenPrompt({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const canPortal = useSyncExternalStore(emptySubscribe, getTrue, getFalse);

  if (!isOpen || !canPortal) {
    return null;
  }

  return createPortal(<AppFullscreenPromptContent onClose={onClose} />, document.body);
}

function AppFullscreenPromptContent({ onClose }: { onClose: () => void }) {
  const pwa = usePwaStatus();
  const [installing, setInstalling] = useState(false);
  const [togglingFullscreen, setTogglingFullscreen] = useState(false);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleNativeInstall = async () => {
    if (installing) return;
    setFeedbackNote("");
    setInstalling(true);
    const outcome = await triggerNativeInstall();
    setInstalling(false);

    if (outcome === "accepted") {
      setFeedbackNote(
        "App added! Launch Imaginé from your Home Screen for zero browser bars."
      );
    } else if (outcome === "dismissed") {
      setFeedbackNote(
        "Install prompt dismissed — you can still install from your browser menu anytime."
      );
    } else {
      setFeedbackNote(
        "Install prompt is currently unavailable — use the browser menu steps below."
      );
    }
  };

  const handleToggleFullscreen = async () => {
    if (togglingFullscreen) return;
    setFeedbackNote("");
    const wasFullscreen = pwa.isDocFullscreen;
    setTogglingFullscreen(true);
    const nowFullscreen = await toggleDocumentFullscreen();
    setTogglingFullscreen(false);

    if (!wasFullscreen && !nowFullscreen) {
      setFeedbackNote(
        "This browser blocked instant fullscreen — install to your Home Screen for true barless mode."
      );
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setFeedbackNote("Copy the address from the bar above and open it in Safari.");
    }
  };

  const isIos = pwa.platform === "ios-safari" || pwa.platform === "ios-other";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-fullscreen-title"
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-elevated animate-sheet-in w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-[28px] p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] xs:p-5 sm:rounded-[28px] sm:p-6">
        {/* Subtle mobile drag indicator */}
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden"
        />

        {/* Sheet Header */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5 xs:gap-3">
            <div className="liquid-glass-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sky-300">
              <Maximize2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300 xs:text-[11px]">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                Zero Browser Bars
              </p>
              <h2
                id="app-fullscreen-title"
                className="mt-0.5 text-base font-semibold leading-snug text-white xs:text-lg"
              >
                Fullscreen App (No Browser Bars)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close fullscreen setup"
            className="liquid-glass-pill liquid-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-[#A1A1AA] sm:text-[13px]">
          Run Imaginé full-screen without top URL bars or bottom browser buttons — no App
          Store needed.
        </p>

        {/* Platform-Tailored Action Content */}
        <div className="mt-4 space-y-3">
          {pwa.isStandalone ? (
            <>
              <div className="liquid-glass rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.08] p-4">
                <div className="flex items-start gap-3">
                  <div className="liquid-glass-slot flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-emerald-400/30 text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-200">
                      App Mode Active
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-white">
                      You are already in Fullscreen App mode
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-sky-100/75">
                      Imaginé is running edge-to-edge with zero browser toolbars.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center rounded-full px-5 text-sm font-semibold"
              >
                Close
              </button>
            </>
          ) : isIos ? (
            <>
              {pwa.platform === "ios-other" && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-400/[0.09] p-3 text-xs leading-relaxed text-amber-100">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1">
                      Open this link in{" "}
                      <strong className="font-semibold text-white">Safari</strong> first —
                      Apple only installs full-screen web apps from Safari.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="liquid-glass-pill liquid-press inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-white"
                    >
                      {copiedUrl ? (
                        <>
                          <Check
                            className="h-3 w-3 text-emerald-300"
                            aria-hidden="true"
                          />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-sky-300" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="liquid-glass space-y-3 rounded-2xl p-3.5 sm:p-4">
                {/* Step 1 */}
                <div className="flex items-start gap-3">
                  <div className="liquid-glass-slot flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sky-300">
                    <Share className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/15 px-1 text-[10px] font-bold text-white">
                        1
                      </span>
                      <p className="text-xs font-semibold text-white sm:text-sm">
                        Tap the{" "}
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-sky-200">
                          <Share className="h-3 w-3" aria-hidden="true" />
                          Share
                        </span>{" "}
                        button in Safari&apos;s bar
                      </p>
                    </div>
                    {pwa.platform === "ios-other" && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
                        Apple only installs full-screen web apps from Safari, not
                        third-party iOS browsers.
                      </p>
                    )}
                  </div>
                </div>

                <div aria-hidden="true" className="border-t border-white/[0.08]" />

                {/* Step 2 */}
                <div className="flex items-start gap-3">
                  <div className="liquid-glass-slot flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sky-300">
                    <PlusSquare className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/15 px-1 text-[10px] font-bold text-white">
                        2
                      </span>
                      <p className="text-xs font-semibold text-white sm:text-sm">
                        Scroll down and tap &quot;Add to Home Screen&quot;
                      </p>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      Open the Imaginé icon from your Home Screen for 100% edge-to-edge
                      full screen with zero Safari top or bottom bars.
                    </p>
                  </div>
                </div>
              </div>

              <div className="liquid-glass-well rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed text-[#D4D4D8]">
                <span className="font-semibold text-sky-300">Browsing right now?</span>{" "}
                Tap{" "}
                <span className="rounded border border-white/15 bg-white/[0.07] px-1 py-0.5 font-mono text-[10px] text-white">
                  aA
                </span>{" "}
                / address bar menu →{" "}
                <span className="font-medium text-white">Hide Toolbar</span> to shrink
                Safari&apos;s bars immediately.
              </div>

              <button
                type="button"
                onClick={onClose}
                className="liquid-glass-pill liquid-press inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 text-sm font-semibold text-white hover:border-white/30"
              >
                Got it
              </button>
            </>
          ) : (
            <>
              {pwa.canNativeInstall ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={installing}
                    onClick={() => void handleNativeInstall()}
                    className="liquid-btn-primary liquid-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-65"
                  >
                    {installing ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {installing ? "Opening Installer..." : "Install Fullscreen App"}
                    </span>
                  </button>
                  <p className="text-center text-xs leading-relaxed text-[#A1A1AA]">
                    Launches directly from your Home Screen without any Chrome bar.
                  </p>
                </div>
              ) : (
                <div className="liquid-glass space-y-2.5 rounded-2xl p-3.5 sm:p-4">
                  <p className="text-xs font-semibold text-white">
                    Install via Chrome Menu
                  </p>
                  <div className="flex items-start gap-2.5">
                    <div className="liquid-glass-slot flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sky-300">
                      <MoreVertical className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#D4D4D8]">
                      <span className="font-semibold text-white">1.</span> Tap Chrome{" "}
                      <span className="rounded border border-white/15 bg-white/[0.08] px-1 font-mono text-white">
                        ⋮
                      </span>{" "}
                      menu in the top corner.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <div className="liquid-glass-slot flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sky-300">
                      <PlusSquare className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#D4D4D8]">
                      <span className="font-semibold text-white">2.</span> Tap{" "}
                      <strong className="font-semibold text-white">
                        &quot;Add to Home screen&quot;
                      </strong>{" "}
                      /{" "}
                      <strong className="font-semibold text-white">
                        &quot;Install app&quot;
                      </strong>{" "}
                      — launches directly without any Chrome bar.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={togglingFullscreen}
                onClick={() => void handleToggleFullscreen()}
                className="liquid-glass-pill liquid-press inline-flex min-h-[46px] w-full items-center justify-between gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white hover:border-white/30 disabled:opacity-60"
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  {pwa.isDocFullscreen ? (
                    <Minimize2
                      className="h-4 w-4 shrink-0 text-sky-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <Maximize2
                      className="h-4 w-4 shrink-0 text-sky-300"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">Toggle Browser Fullscreen</span>
                </span>
                <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
                  {pwa.isDocFullscreen ? "Active" : "Now"}
                </span>
              </button>
            </>
          )}

          {feedbackNote && (
            <p
              role="status"
              className="liquid-glass-well rounded-2xl px-3.5 py-2.5 text-center text-xs leading-relaxed text-sky-200"
            >
              {feedbackNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
