"use client";

import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Link2,
  LogOut,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Plus,
  Share2,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import type { Participant } from "@/types";
import type { LocalIdentity } from "@/lib/identity";
import type { SyncTransportMode } from "@/lib/realtime/useRoomSync";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};
const getCanNativeShareSnapshot = () =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";
const getFalse = () => false;

async function copyTextVerified(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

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
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const canNativeShare = useSyncExternalStore(
    emptySubscribe,
    getCanNativeShareSnapshot,
    getFalse
  );

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setConfirmClearChat(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setConfirmClearChat(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const invitePath = `/room/${roomCode}?host=0`;
  const getInviteUrl = () =>
    typeof window !== "undefined"
      ? `${window.location.origin}${invitePath}`
      : invitePath;

  const handleCopyInviteLink = async (closeMenuAfter = false) => {
    const inviteUrl = getInviteUrl();
    const ok = await copyTextVerified(inviteUrl);
    if (closeMenuAfter) {
      setMenuOpen(false);
      setConfirmClearChat(false);
    }
    if (!ok) {
      showToast("Could not copy automatically — copy the code or link below.", "warning");
      return;
    }
    setCopiedLink(true);
    showToast("Invite link copied!", "success");
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyRoomCode = async () => {
    const ok = await copyTextVerified(roomCode);
    if (!ok) {
      showToast("Could not copy automatically — select the room code above.", "warning");
      return;
    }
    setCopiedCode(true);
    showToast("Room code copied!", "success");
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleNativeShare = async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return;
    }
    try {
      await navigator.share({
        title: `Join ${roomName} on Imaginé`,
        text: `Watch together in "${roomName}" — Room Code: ${roomCode}`,
        url: getInviteUrl(),
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      await handleCopyInviteLink(false);
    }
  };

  // Only show friend chips when other participants are present (never duplicate self next to DP button)
  const friendParticipants = participants.filter((p) => !p.isSelf);
  const previewFriends = friendParticipants.slice(0, 2);
  const overflowFriendsCount = Math.max(0, friendParticipants.length - 2);

  return (
    <>
      <header className="relative z-30 shrink-0 border-b border-white/[0.08] liquid-glass-bar pt-safe px-safe">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-1.5 px-2 sm:h-16 sm:gap-2 sm:px-4 md:px-5 lg:px-6">
          {/* Left: Back button + Room logo + Name + Friend chips (only when friends join) + status */}
          <div className="flex min-w-0 flex-1 items-center gap-1 xs:gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={onRequestLeave}
              aria-label="Leave room"
              className="liquid-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#E4E4E7] hover:bg-white/[0.1] hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/imagine-logo.png"
                  alt="Imaginé"
                  className="hidden h-6 w-6 shrink-0 rounded-md object-cover ring-1 ring-white/20 xs:block"
                />

                <h1 className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                  {roomName}
                </h1>

                {friendParticipants.length > 0 && (
                  <div className="hidden xs:flex shrink-0 items-center -space-x-1.5 pl-0.5">
                    {previewFriends.map((p) => (
                      <UserAvatar
                        key={p.id}
                        avatarUrl={p.avatarUrl}
                        initials={p.initials}
                        avatarColor={p.avatarColor}
                        alt={p.name}
                        className="h-5 w-5 border border-[#07090F] text-[9px]"
                      />
                    ))}
                    {overflowFriendsCount > 0 && (
                      <span className="liquid-glass-pill flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[9px] font-semibold text-[#D4D4D8]">
                        +{overflowFriendsCount}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-0.5 flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-[#A1A1AA]">
                <span className="min-w-0 truncate font-mono">{roomCode}</span>
                <span aria-hidden="true" className="shrink-0">•</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[#D4D4D8]">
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

          {/* Right: + Invite pill, DP / Profile button, & ... options */}
          <div className="flex shrink-0 items-center gap-1 xs:gap-1.5">
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="liquid-glass-pill liquid-press inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white hover:border-white/30 hover:bg-white/[0.12] xs:px-3"
            >
              <Plus className="h-3.5 w-3.5 shrink-0 text-[#D4D4D8]" aria-hidden="true" />
              <span>Invite</span>
            </button>

            {/* Front DP / Profile pill */}
            <button
              type="button"
              onClick={onOpenAccountModal}
              aria-label="Open profile and change DP"
              title="Change DP or switch profile"
              className="liquid-glass-pill liquid-press relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full p-0 text-xs font-semibold text-white hover:border-white/35 hover:bg-white/[0.12] sm:w-auto sm:gap-1.5 sm:px-1.5 sm:pr-2.5"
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
                onClick={() => {
                  setMenuOpen((prev) => {
                    const next = !prev;
                    if (!next) setConfirmClearChat(false);
                    return next;
                  });
                }}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="More room options"
                className="liquid-glass-pill liquid-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:border-white/25 hover:text-white"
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
                    onClick={() => void handleCopyInviteLink(true)}
                    className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    <Share2 className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
                    <span>Copy invite link</span>
                  </button>
                  {!isHostMode && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleHostMode();
                        setMenuOpen(false);
                        setConfirmClearChat(false);
                      }}
                      className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                    >
                      <Crown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      <span>Take Video Control</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmClearChat(false);
                      onOpenAccountModal();
                    }}
                    className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    <UserCheck className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                    <span>Switch Account / Profile</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmClearChat(false);
                      onOpenMenuDrawer();
                    }}
                    className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                  >
                    <MoreHorizontal className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
                    <span>Admin Panel &amp; Settings</span>
                  </button>
                  {!isStandalone && onOpenAppMode && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmClearChat(false);
                        onOpenAppMode();
                      }}
                      className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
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
                        setConfirmClearChat(false);
                        onToggleDocFullscreen();
                      }}
                      className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white hover:bg-white/[0.08]"
                    >
                      {isDocFullscreen ? (
                        <Minimize2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                      ) : (
                        <Maximize2 className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
                      )}
                      <span>{isDocFullscreen ? "Exit Fullscreen" : "Fullscreen Browser"}</span>
                    </button>
                  )}
                  {isHostMode && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (!confirmClearChat) {
                          setConfirmClearChat(true);
                          return;
                        }
                        setConfirmClearChat(false);
                        setMenuOpen(false);
                        onClearChat();
                      }}
                      className={cn(
                        "liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm",
                        confirmClearChat
                          ? "bg-rose-500/18 font-semibold text-rose-200 hover:bg-rose-500/28"
                          : "text-white hover:bg-white/[0.08]"
                      )}
                    >
                      <Trash2
                        className={cn(
                          "h-4 w-4 shrink-0",
                          confirmClearChat ? "text-rose-300" : "text-[#A1A1AA]"
                        )}
                        aria-hidden="true"
                      />
                      <span>
                        {confirmClearChat ? "Tap again to clear chat" : "Clear chat"}
                      </span>
                    </button>
                  )}
                  <div className="my-1 border-t border-white/[0.08]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmClearChat(false);
                      onRequestLeave();
                    }}
                    className="liquid-press flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-rose-300 hover:bg-rose-500/15"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Leave Room</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Invite Friends GlassSheetModal */}
      <GlassSheetModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        labelledBy="invite-friends-title"
        maxWidthClassName="max-w-md"
        showDragHandle
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="liquid-glass-slot flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sky-300">
              <Share2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="invite-friends-title"
                className="truncate text-lg font-semibold text-white"
              >
                Invite Friends
              </h2>
              <p className="truncate text-xs text-[#A1A1AA]">
                Share {roomName} to watch together in sync
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInviteOpen(false)}
            aria-label="Close invite modal"
            className="liquid-glass-pill liquid-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Big copyable room code card */}
        <div className="liquid-glass-well mt-4 rounded-2xl px-4 py-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
            Room Code
          </p>
          <p
            data-selectable="true"
            className="mt-1 select-all font-mono text-2xl font-bold tracking-[0.2em] text-white sm:text-3xl"
          >
            {roomCode}
          </p>
          <p
            data-selectable="true"
            className="mt-2 truncate font-mono text-xs text-sky-300/90"
          >
            {getInviteUrl()}
          </p>
        </div>

        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            onClick={() => void handleCopyInviteLink(false)}
            className="liquid-btn-primary liquid-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold"
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Invite Link Copied!</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4" aria-hidden="true" />
                <span>Copy Invite Link</span>
              </>
            )}
          </button>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleCopyRoomCode()}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-white hover:border-white/30"
            >
              {copiedCode ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Code Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-zinc-300" aria-hidden="true" />
                  <span>Copy Room Code</span>
                </>
              )}
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="liquid-glass-pill liquid-press inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-sky-200 hover:border-sky-400/40 hover:text-white"
              >
                <Share2 className="h-4 w-4 text-sky-300" aria-hidden="true" />
                <span>Native Share</span>
              </button>
            )}
          </div>
        </div>
      </GlassSheetModal>
    </>
  );
});
