"use client";

import { useSyncExternalStore } from "react";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const listeners = new Set<() => void>();
const EMPTY_TOASTS: ToastItem[] = [];
let nextToastId = 1;
let currentToasts: ToastItem[] = EMPTY_TOASTS;
const dismissTimers = new Map<number, number>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function dismissToast(id: number): void {
  const timer = dismissTimers.get(id);
  if (timer !== undefined && typeof window !== "undefined") {
    window.clearTimeout(timer);
    dismissTimers.delete(id);
  }
  const next = currentToasts.filter((t) => t.id !== id);
  if (next.length !== currentToasts.length) {
    currentToasts = next;
    emit();
  }
}

/**
 * Show a lightweight frosted-glass status pill near the top safe area.
 */
export function showToast(
  message: string,
  tone: ToastTone = "info",
  durationMs = 2800
): number {
  const id = nextToastId++;
  currentToasts = [...currentToasts.slice(-2), { id, message, tone }];
  emit();

  if (typeof window !== "undefined" && durationMs > 0) {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, durationMs);
    dismissTimers.set(id, timer);
  }

  return id;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ToastItem[] {
  return currentToasts;
}

function getServerSnapshot(): ToastItem[] {
  return EMPTY_TOASTS;
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
