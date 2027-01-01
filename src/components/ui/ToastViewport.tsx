"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { dismissToast, useToasts, type ToastTone } from "@/lib/toast";
import { cn } from "@/lib/utils";

const TONE_STYLES: Record<ToastTone, string> = {
  info: "border-white/15 text-zinc-100",
  success: "border-emerald-400/35 text-emerald-100",
  warning: "border-amber-400/35 text-amber-100",
  error: "border-rose-400/35 text-rose-100",
};

export function ToastViewport() {
  const toasts = useToasts();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center gap-2 px-4 pt-safe mt-3"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={cn(
            "liquid-glass-elevated animate-toast-in pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full px-4 py-2.5 text-xs font-medium shadow-[0_14px_34px_rgba(0,0,0,0.65)]",
            TONE_STYLES[toast.tone]
          )}
        >
          {toast.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : toast.tone === "warning" || toast.tone === "error" ? (
            <AlertCircle
              className={cn(
                "h-4 w-4 shrink-0",
                toast.tone === "error" ? "text-rose-400" : "text-amber-300"
              )}
              aria-hidden="true"
            />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="liquid-press ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
