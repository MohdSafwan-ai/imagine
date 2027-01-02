"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Maximize2, User } from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import { AppFullscreenPrompt } from "@/components/pwa/AppFullscreenPrompt";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  subscribeTabIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";
import { usePwaStatus } from "@/lib/pwa";

export interface HeaderProps {
  onOpenSettings?: () => void;
  onNavigateHome?: () => void;
}

export function Header({ onOpenSettings, onNavigateHome }: HeaderProps = {}) {
  void onOpenSettings;
  const [loginOpen, setLoginOpen] = useState(false);
  const [fullscreenPromptOpen, setFullscreenPromptOpen] = useState(false);
  const pwa = usePwaStatus();
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  useEffect(() => {
    let cancelled = false;
    void syncAuthSession().then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  return (
    <>
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] liquid-glass-bar pt-safe px-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-5 lg:px-6">
          {onNavigateHome ? (
            <button
              type="button"
              onClick={onNavigateHome}
              aria-label="Imaginé Home"
              className="liquid-press inline-flex min-h-[40px] min-w-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
            >
              <BrandLogo href="" />
            </button>
          ) : (
            <BrandLogo />
          )}

          <nav aria-label="Primary" className="flex shrink-0 items-center gap-2">
            {!pwa.isStandalone && (
              <button
                type="button"
                onClick={() => setFullscreenPromptOpen(true)}
                title="Fullscreen App (No Browser Bars)"
                aria-label="Open Fullscreen App setup"
                className="liquid-glass-pill liquid-press inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-white hover:border-sky-400/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 sm:w-auto sm:px-3.5 sm:text-sm"
              >
                <Maximize2 className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <span className="hidden whitespace-nowrap sm:inline">Full App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              title={isSignedIn ? "Manage account & Friend ID" : "Sign in or create account"}
              aria-label={isSignedIn ? `${identity.name} — Manage account` : "Sign In"}
              className={
                isSignedIn
                  ? "liquid-glass-pill liquid-press inline-flex h-10 w-10 min-h-[40px] shrink-0 items-center justify-center rounded-full p-0 text-xs font-semibold text-white hover:border-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 sm:w-auto sm:gap-2 sm:pl-1 sm:pr-3.5 sm:text-sm"
                  : "liquid-glass-pill liquid-press inline-flex h-10 w-10 min-h-[40px] shrink-0 items-center justify-center rounded-full p-0 text-xs font-semibold text-white hover:border-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 sm:w-auto sm:gap-2 sm:px-3.5 sm:text-sm"
              }
            >
              {isSignedIn ? (
                <>
                  <UserAvatar
                    avatarUrl={identity.avatarUrl}
                    initials={identity.initials}
                    avatarColor={identity.avatarColor}
                    alt={identity.name}
                    className="h-8 w-8 text-[10px] ring-1 ring-sky-400/35"
                  />
                  <span className="hidden max-w-[140px] truncate sm:inline">
                    {identity.name}
                  </span>
                </>
              ) : (
                <>
                  <User className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span className="hidden whitespace-nowrap sm:inline">Sign In</span>
                </>
              )}
            </button>
          </nav>
        </div>
      </header>

      <AccountLoginModal
        isOpen={loginOpen}
        identity={identity}
        onClose={() => setLoginOpen(false)}
      />

      <AppFullscreenPrompt
        isOpen={fullscreenPromptOpen}
        onClose={() => setFullscreenPromptOpen(false)}
      />
    </>
  );
}
