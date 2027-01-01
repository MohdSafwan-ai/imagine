"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  Crown,
  LogOut,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Plus,
  Share2,
  Smartphone,
  Trash2,
  UserCheck,
} from "lucide-react";
import type { Participant } from "@/types";
import type { LocalIdentity } from "@/lib/identity";
import type { SyncTransportMode } from "@/lib/realtime/useRoomSync";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { cn } from "@/lib/utils";

interface RoomHeaderProps {
  roomName: string;
  roomCode: string;
  identity: LocalIdentity;
  participants: Participant[];
  isHostMode: boolean;
  syncMode: SyncTransportMode;
  isStandalone?: boolean;
  isDocFullscreen?: boolean;
  canDocFullscreen?: boolean;
  onToggleHostMode: () => void;
  onClearChat: () => void;
  onOpenMenuDrawer: () => void;
  onOpenAccountModal: () => void;
  onRequestLeave: () => void;
  onOpenAppMode?: () => void;
  onToggleDocFullscreen?: () => void;
}

export const RoomHeader = memo(function RoomHeader({
  roomName,
  roomCode,
  identity,
  participants,
  isHostMode,
  syncMode,
  isStandalone = false,
  isDocFullscreen = false,
  canDocFullscreen = true,
  onToggleHostMode,
  onClearChat,
  onOpenMenuDrawer,
  onOpenAccountModal,
  onRequestLeave,
  onOpenAppMode,
  onToggleDocFullscreen,
}: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/room/${roomCode}?host=0`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
    setCopied(true);
    setMenuOpen(false);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const previewAvatars = participants.slice(0, 2);
  const overflowCount = Math.max(0, participants.length - 2);

  return (
    <header className="relative z-30 shrink-0 border-b border-white/[0.08] liquid-glass-bar pt-safe px-safe">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-2.5 sm:h-16 sm:px-4 md:px-5 lg:px-6">
        {/* Left: Back button + Room logo + Name + Mini avatar stack + online subtitle */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onRequestLeave}
            aria-label="Leave room"
            className="liquid-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#E4E4E7] hover:bg-white/[0.1] hover:text-white"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/imagine-logo.png"
                alt="Imaginé"
                className="h-6 w-6 shrink-0 rounded-md object-cover ring-1 ring-white/20"
              />

              <h1 className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                {roomName}
              </h1>

              {/* Overlapping mini avatar stack */}
              <div className="hidden xs:flex items-center -space-x-1.5 shrink-0 pl-0.5">
                {previewAvatars.map((p) => (
                  <UserAvatar
                    key={p.id}
                    avatarUrl={p.avatarUrl}
                    initials={p.initials}
                    avatarColor={p.avatarColor}
                    alt={p.name}
                    className="h-5 w-5 border border-[#07090F] text-[9px]"
                  />
                ))}
                {overflowCount > 0 && (
                  <span className="liquid-glass-pill flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[9px] font-semibold text-[#D4D4D8]">
                    +{overflowCount}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-0.5 flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-[#A1A1AA]">
              <span className="min-w-0 truncate font-mono">Room: {roomCode}</span>
              <span aria-hidden="true" className="shrink-0">•</span>
              <span className="inline-flex items-center gap-1 shrink-0 text-[#D4D4D8]">
                <span>{participants.length} online</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full animate-pulse",
                    syncMode === "supabase"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                      : "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.75)]"
                  )}
                />
              </span>
            </div>
          </div>
        </div>

        {/* Right: + Invite pill, front DP / Profile pill, & ... options */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="liquid-glass-pill liquid-press inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white hover:border-white/30 hover:bg-white/[0.12] sm:px-3.5"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5 text-[#D4D4D8]" aria-hidden="true" />
                <span>Invite</span>
              </>
            )}
          </button>

          {/* Front DP / Profile pill: instant access to DP upload & user switch */}
          <button
            type="button"
            onClick={onOpenAccountModal}
            aria-label="Open profile and change DP"
            title="Change DP or switch profile"
            className="liquid-glass-pill liquid-press relative inline-flex min-h-[34px] items-center gap-1.5 rounded-full p-1 pr-2 text-xs font-semibold text-white hover:border-white/35 hover:bg-white/[0.12] sm:pr-2.5"
          >
            <span className="relative flex shrink-0">
              <UserAvatar
                avatarUrl={identity.avatarUrl}
                initials={identity.initials}
                avatarColor={identity.avatarColor}
                alt={identity.name}
                className="h-7 w-7 text-[10px] ring-1 ring-white/25"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#07090F] bg-sky-400 text-[#07090F] shadow-sm"
              >
                <Camera className="h-2 w-2" />
              </span>
            </span>
            <span className="hidden max-w-[78px] truncate sm:inline">
              {identity.name}
            </span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="More room options"
              className="liquid-glass-pill liquid-press flex h-9 w-9 items-center justify-center rounded-full text-[#D4D4D8] hover:border-white/25 hover:text-white"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="liquid-glass-elevated animate-popover-in absolute right-0 mt-2 w-64 origin-top-right rounded-[22px] p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyInvite}
                  className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                >
                  <Share2 className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
                  Copy invite link
                </button>
                {!isHostMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleHostMode();
                      setMenuOpen(false);
                    }}
                    className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    <Crown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    Take Video Control
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAccountModal();
                  }}
                  className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                >
                  <UserCheck className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  Switch Account / Profile
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMenuDrawer();
                  }}
                  className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                >
                  <MoreHorizontal className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
                  Admin Panel &amp; Settings
                </button>
                {!isStandalone && onOpenAppMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAppMode();
                    }}
                    className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    <Smartphone className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                    <span>Hide Browser Bars (App Mode)</span>
                  </button>
                )}
                {canDocFullscreen && onToggleDocFullscreen && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleDocFullscreen();
                    }}
                    className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    {isDocFullscreen ? (
                      <Minimize2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
                    )}
                    <span>{isDocFullscreen ? "Exit Fullscreen" : "Fullscreen Browser"}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClearChat();
                    setMenuOpen(false);
                  }}
                  className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                >
                  <Trash2 className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
                  Clear chat
                </button>
                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestLeave();
                  }}
                  className="liquid-press flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-rose-300 hover:bg-rose-500/15"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Leave Room
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
});
