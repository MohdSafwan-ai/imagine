"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Camera, Maximize2, User } from "lucide-react";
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

export function Header() {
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
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.1] liquid-glass-bar pt-safe px-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 xs:px-4 sm:h-16 md:px-5 lg:px-6">
          <BrandLogo />

          <nav aria-label="Primary" className="flex min-w-0 items-center gap-1.5 xs:gap-2 shrink-0">
            {!pwa.isStandalone && (
              <button
                type="button"
                onClick={() => setFullscreenPromptOpen(true)}
                title="Fullscreen App (No Browser Bars)"
                aria-label="Open Fullscreen App setup"
                className="liquid-glass-pill liquid-press inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:min-w-0 sm:px-3.5 sm:text-sm"
              >
                <Maximize2 className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <span className="hidden sm:inline whitespace-nowrap">Full App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              title={isSignedIn ? "Manage account & DP" : "Sign in or create account"}
              aria-label={isSignedIn ? `${identity.name} — Manage account` : "Sign In"}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 xs:gap-2 rounded-full px-2.5 xs:px-3.5 py-1.5 text-xs font-semibold text-white hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:px-4 sm:text-sm"
            >
              {isSignedIn ? (
                <>
                  <UserAvatar
                    avatarUrl={identity.avatarUrl}
                    initials={identity.initials}
                    avatarColor={identity.avatarColor}
                    alt={identity.name}
                    className="h-6 w-6 text-[9px] ring-1 ring-white/25"
                  />
                  <span className="max-w-[64px] truncate xs:max-w-[104px] sm:max-w-[160px]">
                    {identity.name}
                  </span>
                  <Camera
                    className="h-3.5 w-3.5 shrink-0 text-sky-300/85"
                    aria-hidden="true"
                  />
                </>
              ) : (
                <>
                  <User className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span className="whitespace-nowrap">Sign In</span>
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
