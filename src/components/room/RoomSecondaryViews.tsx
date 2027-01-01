"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Camera,
  Check,
  Copy,
  Crown,
  Info,
  Loader2,
  Mic,
  MicOff,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Users,
} from "lucide-react";
import type { Participant } from "@/types";
import type { SyncTransportMode } from "@/lib/realtime/useRoomSync";
import type { VoiceConnectionStatus } from "@/lib/voice/useLiveKitVoice";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  signInWithProfile,
  subscribeTabIdentity,
} from "@/lib/identity";
import { saveProfileDetailsOnServer } from "@/lib/profiles";
import { showToast } from "@/lib/toast";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { cn } from "@/lib/utils";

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

interface ParticipantsPanelProps {
  participants: Participant[];
  roomCode: string;
}

export function ParticipantsPanel({
  participants,
  roomCode,
}: ParticipantsPanelProps) {
  const [copied, setCopied] = useState(false);

  const invitePath = `/room/${roomCode}?host=0`;
  const inviteUrl =
    typeof window !== "undefined" ? `${window.location.origin}${invitePath}` : invitePath;

  const handleCopyInvite = async () => {
    const ok = await copyTextVerified(inviteUrl);
    if (!ok) {
      showToast("Copy unavailable — select the invite link below.", "warning");
      return;
    }
    setCopied(true);
    showToast("Invite link copied!", "success");
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="liquid-glass rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Users className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
          <h2 className="truncate text-base font-semibold text-white">
            Participants ({participants.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          className="liquid-glass-pill liquid-press inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>

      {/* Copyable invite link & room code card */}
      <div className="liquid-glass-well mt-3 rounded-2xl px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#A1A1AA]">Invite Link</span>
          <span
            data-selectable="true"
            className="font-mono text-[11px] font-semibold text-sky-300"
          >
            {roomCode}
          </span>
        </div>
        <p
          data-selectable="true"
          className="mt-1 truncate font-mono text-xs text-zinc-200"
        >
          {inviteUrl}
        </p>
      </div>

      <ul className="mt-3.5 space-y-2.5">
        {participants.map((p) => (
          <li
            key={p.id}
            className="liquid-glass-well flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                avatarUrl={p.avatarUrl}
                initials={p.initials}
                avatarColor={p.avatarColor}
                alt={p.name}
                className="h-10 w-10 text-xs font-semibold ring-1 ring-white/20"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium text-white">
                    {p.isSelf ? `${p.name} (You)` : p.name}
                  </span>
                  {p.isHost && (
                    <span className="liquid-glass-pill inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-zinc-200">
                      <Crown className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                      Host
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA]">
                  {!p.isInVoice
                    ? "Listening live"
                    : p.isMuted
                      ? "Seated · Muted"
                      : p.isSpeaking
                        ? "Seated · Speaking"
                        : "Seated · Listening"}
                </p>
              </div>
            </div>

            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border",
                !p.isInVoice || p.isMuted
                  ? "liquid-glass-slot text-[#A1A1AA]"
                  : "liquid-glass-pill border-white/25 text-white"
              )}
              aria-label={p.isMuted || !p.isInVoice ? "Muted" : "Mic active"}
            >
              {!p.isInVoice || p.isMuted ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface SettingsPanelProps {
  identityId: string;
  displayName: string;
  avatarUrl?: string;
  initials?: string;
  avatarColor?: string;
  bio?: string;
  favoritePlace?: string;
  onChangeDisplayName: (name: string) => void;
  onOpenAccountModal: (mode: "switch" | "edit") => void;
  isHostMode: boolean;
  onToggleHostMode: () => void;
  lowLatencyAudio: boolean;
  onToggleLowLatencyAudio: () => void;
  syncMode: SyncTransportMode;
  voiceStatus: VoiceConnectionStatus;
  isStandalone?: boolean;
  onOpenAppMode?: () => void;
}

export function SettingsPanel({
  identityId,
  displayName,
  avatarUrl,
  initials = "IM",
  avatarColor = "from-[#1E293B] to-[#334155]",
  bio,
  favoritePlace,
  onChangeDisplayName,
  onOpenAccountModal,
  isHostMode,
  onToggleHostMode,
  lowLatencyAudio,
  onToggleLowLatencyAudio,
  syncMode,
  voiceStatus,
  isStandalone = false,
  onOpenAppMode,
}: SettingsPanelProps) {
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState("");

  const isSignedIn =
    identity.isSignedIn ||
    (identityId !== "user-pending" && identityId.startsWith("acct_"));
  const effectiveName = nameDraft ?? displayName;

  const handleSaveName = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = effectiveName.trim().slice(0, 40);
    if (!cleanName) {
      setSaveStatus("error");
      setSaveError("Display name cannot be empty.");
      return;
    }

    if (!isSignedIn) {
      onChangeDisplayName(cleanName);
      setNameDraft(null);
      setSaveError("");
      setSaveStatus("saved");
      showToast("Display name updated", "success");
      return;
    }

    setSaveStatus("saving");
    setSaveError("");

    const result = await saveProfileDetailsOnServer({
      displayName: cleanName,
      bio: bio ?? identity.bio ?? "",
      favoritePlace: favoritePlace ?? identity.favoritePlace ?? "",
      roleBadge: identity.roleBadge || "Member",
    });

    if (result.error || !result.profile || !result.profile.id.startsWith("acct_")) {
      setSaveStatus("error");
      setSaveError(result.error || "Could not save display name.");
      return;
    }

    signInWithProfile(result.profile);
    setNameDraft(null);
    setSaveStatus("saved");
    showToast("Display name saved to your account", "success");
  };

  return (
    <section className="space-y-4">
      <div className="liquid-glass rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-zinc-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Room Preferences</h2>
        </div>

        <div className="mt-4 space-y-3">
          {/* Clean Profile Card (no raw acct_ IDs, consolidated Edit Profile & DP + Manage Account) */}
          <div className="liquid-glass-well rounded-2xl p-3.5">
            <div className="flex min-w-0 items-start gap-3">
              <UserAvatar
                avatarUrl={avatarUrl}
                initials={initials}
                avatarColor={avatarColor}
                alt={displayName}
                className="h-11 w-11 shrink-0 text-xs ring-1 ring-white/25"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-white">
                    {displayName}
                  </p>
                  <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                    {isSignedIn ? "Account" : "Guest"}
                  </span>
                </div>
                {bio && <p className="mt-1 text-xs text-[#D4D4D8]">{bio}</p>}
                {favoritePlace && (
                  <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                    Place: {favoritePlace}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 xs:grid-cols-2">
              <button
                type="button"
                onClick={() => onOpenAccountModal("edit")}
                className="liquid-glass-pill liquid-press inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-sky-200 hover:border-white/30 hover:text-white"
              >
                <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Edit Profile &amp; DP</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAccountModal("switch")}
                className="liquid-btn-primary liquid-press inline-flex min-h-[38px] items-center justify-center rounded-full px-3 py-1.5 text-xs font-semibold"
              >
                Manage Account
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveName}
            className="liquid-glass-well rounded-2xl p-3.5"
          >
            <label
              htmlFor="display-name-input"
              className="block text-sm font-medium text-white"
            >
              Your Display Name
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="display-name-input"
                type="text"
                maxLength={40}
                value={effectiveName}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  if (saveStatus !== "idle") {
                    setSaveStatus("idle");
                    setSaveError("");
                  }
                }}
                className="liquid-glass-well min-h-[42px] w-full min-w-0 flex-1 rounded-xl px-3 text-base text-white focus:border-white/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={saveStatus === "saving"}
                className="liquid-btn-primary liquid-press inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-60"
              >
                {saveStatus === "saving" && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>{saveStatus === "saving" ? "Saving..." : "Save"}</span>
              </button>
            </div>
            {saveStatus === "saved" && (
              <p className="mt-2 text-xs text-emerald-300">
                {isSignedIn
                  ? "Display name saved to your account."
                  : "Display name updated for this tab."}
              </p>
            )}
            {saveStatus === "error" && saveError && (
              <p role="alert" className="mt-2 text-xs text-rose-300">
                {saveError}
              </p>
            )}
          </form>

          <button
            type="button"
            onClick={onToggleLowLatencyAudio}
            className="liquid-glass-well liquid-press flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Voice Noise Suppression</p>
              <p className="text-xs text-[#A1A1AA]">LiveKit audio clarity preference</p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                lowLatencyAudio
                  ? "liquid-btn-primary"
                  : "liquid-glass-pill text-[#A1A1AA]"
              )}
            >
              {lowLatencyAudio ? "On" : "Off"}
            </span>
          </button>

          {/* Read-only info chip when already Admin; interactive button when not Admin */}
          {isHostMode ? (
            <div className="liquid-glass-well flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl p-3.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Video Admin Control</p>
                <p className="text-xs text-[#A1A1AA]">
                  You currently control playback and video sources
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/12 px-3 py-1 text-xs font-semibold text-amber-200">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span>Admin</span>
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onToggleHostMode}
              className="liquid-glass-well liquid-press flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Video Admin Control</p>
                <p className="text-xs text-[#A1A1AA]">
                  Claim video playback and source control
                </p>
              </div>
              <span className="liquid-glass-pill shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold text-white">
                Take Control
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenAppMode?.()}
            disabled={!onOpenAppMode}
            className="liquid-glass-well liquid-press flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left disabled:opacity-60"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Smartphone className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <span className="truncate">Fullscreen App Mode</span>
              </p>
              <p className="text-xs text-[#A1A1AA]">
                {isStandalone
                  ? "Installed with browser bars hidden"
                  : "Hide browser address & bottom bars"}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                isStandalone
                  ? "border border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                  : "liquid-btn-primary"
              )}
            >
              {isStandalone ? "Installed" : "Remove Bars"}
            </span>
          </button>
        </div>
      </div>

      <div className="liquid-glass rounded-2xl p-4">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <div className="text-xs leading-relaxed text-[#E4E4E7]">
            <p className="font-semibold text-white">Realtime &amp; Voice Status</p>
            <p className="mt-1 text-[#A1A1AA]">
              Sync:{" "}
              <span className="text-white">
                {syncMode === "supabase"
                  ? "Supabase Realtime Connected"
                  : "Local Browser Tab Sync (add Supabase keys in .env.local for cross-device sync)"}
              </span>
            </p>
            <p className="mt-1 text-[#A1A1AA]">
              Voice: <span className="text-white">{voiceStatus}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

interface MorePanelProps {
  roomName: string;
  roomCode: string;
  currentMovieTitle: string;
  isController: boolean;
  onClearChat: () => void;
}

export function MorePanel({
  roomName,
  roomCode,
  currentMovieTitle,
  isController,
  onClearChat,
}: MorePanelProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <section className="liquid-glass space-y-3 rounded-2xl p-4">
      <div>
        <h2 className="text-base font-semibold text-white">Room Details</h2>
        <p className="mt-0.5 text-xs text-[#A1A1AA]">
          {roomName} • Code{" "}
          <span data-selectable="true" className="font-mono text-white">
            {roomCode}
          </span>
        </p>
        <p className="mt-1 text-xs text-[#A1A1AA]">
          Screening: <span className="text-white">{currentMovieTitle}</span>
        </p>
      </div>

      {isController && (
        <div className="space-y-2 pt-1">
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="liquid-glass-well liquid-press flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium text-white hover:border-rose-400/35 hover:text-rose-200"
            >
              <Trash2 className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
              <span>Clear Room Chat</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="liquid-glass-pill liquid-press min-h-[44px] flex-1 rounded-2xl px-3 py-2 text-xs font-semibold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClearChat();
                }}
                className="liquid-press inline-flex min-h-[44px] flex-[1.5] items-center justify-center gap-2 rounded-2xl border border-rose-400/45 bg-rose-600/85 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Tap again to clear chat</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
