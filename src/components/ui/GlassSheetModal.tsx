"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface GlassSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  children: React.ReactNode;
  maxWidthClassName?: string;
  dismissDisabled?: boolean;
  showDragHandle?: boolean;
  panelClassName?: string;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * Unified Apple-style frosted bottom sheet on mobile & centered modal on tablet/desktop.
 * Includes smoked obsidian opacity (zero bleed-through), focus trap, Escape handling,
 * focus restoration, and swipe-down gesture on mobile.
 */
export function GlassSheetModal({
  isOpen,
  onClose,
  labelledBy,
  ariaLabel,
  children,
  maxWidthClassName = "max-w-md",
  dismissDisabled = false,
  showDragHandle = true,
  panelClassName,
}: GlassSheetModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;

    previousActiveRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const panel = panelRef.current;
    const focusTimer = window.setTimeout(() => {
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const preferred =
        Array.from(focusables).find(
          (el) => !el.getAttribute("aria-label")?.toLowerCase().includes("close")
        ) ?? focusables[0];
      if (preferred) {
        preferred.focus({ preventScroll: true });
      } else {
        panel.focus({ preventScroll: true });
      }
    }, 20);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!dismissDisabled) {
          event.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== "Tab" || !panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);

      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey) {
        if (
          document.activeElement === first ||
          !panel.contains(document.activeElement)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !panel.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      const prev = previousActiveRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [isOpen, dismissDisabled]);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (dismissDisabled) return;
    const panel = panelRef.current;
    if (!panel || panel.scrollTop > 4) return;
    if (event.touches.length !== 1) return;
    dragStartYRef.current = event.touches[0].clientY;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || dismissDisabled) return;
    const delta = event.touches[0].clientY - dragStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(180, delta * 0.7));
    }
  };

  const handleTouchEnd = () => {
    if (dragStartYRef.current === null) return;
    const shouldClose = !dismissDisabled && dragOffsetY > 72;
    dragStartYRef.current = null;
    setDragOffsetY(0);
    if (shouldClose) {
      onClose();
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={!labelledBy ? ariaLabel : undefined}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/78 backdrop-blur-md p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !dismissDisabled) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={
          dragOffsetY > 0
            ? {
                transform: `translate3d(0, ${dragOffsetY}px, 0)`,
                transition: "none",
              }
            : undefined
        }
        className={cn(
          "liquid-glass-elevated animate-sheet-in w-full max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-[28px] p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] focus:outline-none sm:rounded-[28px] sm:p-6",
          maxWidthClassName,
          panelClassName
        )}
      >
        {showDragHandle && (
          <div
            aria-hidden="true"
            className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-white/25 sm:hidden"
          />
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
