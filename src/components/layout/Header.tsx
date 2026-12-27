"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Camera, User } from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  subscribeTabIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";

export function Header() {
  const [loginOpen, setLoginOpen] = useState(false);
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
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:h-16 md:px-5 lg:px-6">
          <BrandLogo />

          <nav aria-label="Primary" className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              title={isSignedIn ? "Manage account & DP" : "Sign in or create account"}
              aria-label={isSignedIn ? `${identity.name} — Manage account` : "Sign In"}
              className="liquid-glass-pill liquid-press inline-flex min-h-[38px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white hover:border-white/30 sm:min-h-[40px] sm:px-4 sm:text-sm"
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
                  <span className="max-w-[110px] truncate sm:max-w-[160px]">
                    {identity.name}
                  </span>
                  <Camera
                    className="h-3.5 w-3.5 shrink-0 text-sky-300/85"
                    aria-hidden="true"
                  />
                </>
              ) : (
                <>
                  <User className="h-4 w-4 text-sky-300" aria-hidden="true" />
                  <span>Sign In</span>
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
    </>
  );
}
