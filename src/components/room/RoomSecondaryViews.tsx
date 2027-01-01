"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Camera,
  Check,
  Copy,
  Crown,
  Film,
  Info,
  Loader2,
  LogOut,
  Mic,
  MicOff,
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
import { UserAvatar } from "@/components/layout/UserAvatar";
import { cn } from "@/lib/utils";

interface ParticipantsPanelProps {
  participants: Participant[];
  roomCode: string;
}

export function ParticipantsPanel({
  participants,
  roomCode,
}: ParticipantsPanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="liquid-glass rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-zinc-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">
            Participants ({participants.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="liquid-glass-pill liquid-press inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
              <span>Invite</span>
            </>
          )}
        </button>
      </div>

      <ul className="mt-4 space-y-2.5">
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
                    <span className="liquid-glass-pill inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-zinc-200">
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
  quality: string;
  onChangeQuality: (quality: string) => void;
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
  quality,
  onChangeQuality,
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
  };

  return (
    <section className="space-y-4">
      <div className="liquid-glass rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-zinc-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Room Preferences</h2>
        </div>

        <div className="mt-4 space-y-3">
          <div className="liquid-glass-well rounded-2xl p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <UserAvatar
                  avatarUrl={avatarUrl}
                  initials={initials}
                  avatarColor={avatarColor}
                  alt={displayName}
                  className="h-11 w-11 text-xs ring-1 ring-white/25"
                />
                <div className="min-w-0">
                  <p className="text-xs font-mono text-sky-300">Active ID: {identityId}</p>
                  <p className="text-sm font-semibold text-white">{displayName}</p>
                  {bio && <p className="mt-0.5 text-xs text-[#D4D4D8]">{bio}</p>}
                  {favoritePlace && (
                    <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
                      Place: {favoritePlace}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenAccountModal("edit")}
                  className="liquid-glass-pill liquid-press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:border-white/30"
                >
                  <Camera className="h-3 w-3" aria-hidden="true" />
                  Change DP
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAccountModal("edit")}
                  className="liquid-glass-pill liquid-press rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAccountModal("switch")}
                  className="liquid-btn-primary liquid-press rounded-full px-2.5 py-1 text-[11px] font-semibold"
                >
                  Account
                </button>
              </div>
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
                className="liquid-glass-well min-h-[40px] min-w-0 flex-1 rounded-xl px-3 text-base text-white focus:border-white/40 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                disabled={saveStatus === "saving"}
                className="liquid-btn-primary liquid-press inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-60"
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

          <div className="liquid-glass-well flex items-center justify-between gap-3 rounded-2xl p-3.5">
            <div>
              <p className="text-sm font-medium text-white">Stream Quality</p>
              <p className="text-xs text-[#A1A1AA]">Preferred playback resolution</p>
            </div>
            <select
              aria-label="Stream quality"
              value={quality}
              onChange={(e) => onChangeQuality(e.target.value)}
              className="liquid-glass-pill min-h-[40px] rounded-full px-3.5 text-sm text-white focus:border-white/40 focus:outline-none"
            >
              <option value="1080p" className="bg-[#0B0E17] text-white">1080p</option>
              <option value="720p" className="bg-[#0B0E17] text-white">720p</option>
              <option value="Auto" className="bg-[#0B0E17] text-white">Auto</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleLowLatencyAudio}
            className="liquid-glass-well liquid-press flex w-full min-h-[56px] items-center justify-between gap-3 rounded-2xl p-3.5 text-left"
          >
            <div>
              <p className="text-sm font-medium text-white">Voice Noise Suppression</p>
              <p className="text-xs text-[#A1A1AA]">LiveKit audio clarity preference</p>
            </div>
            <span
              className={cn(
                "rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                lowLatencyAudio
                  ? "liquid-btn-primary"
                  : "liquid-glass-pill text-[#A1A1AA]"
              )}
            >
              {lowLatencyAudio ? "On" : "Off"}
            </span>
          </button>

          <button
            type="button"
            disabled={isHostMode}
            onClick={onToggleHostMode}
            className="liquid-glass-well liquid-press flex w-full min-h-[56px] items-center justify-between gap-3 rounded-2xl p-3.5 text-left disabled:opacity-80"
          >
            <div>
              <p className="text-sm font-medium text-white">Video Admin Control</p>
              <p className="text-xs text-[#A1A1AA]">
                {isHostMode
                  ? "You currently control playback and video sources"
                  : "Claim video playback and source control"}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-3.5 py-1 text-xs font-semibold transition-colors",
                isHostMode
                  ? "liquid-btn-primary"
                  : "liquid-glass-pill text-[#A1A1AA]"
              )}
            >
              {isHostMode ? "Admin" : "Take Control"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAppMode?.()}
            disabled={!onOpenAppMode}
            className="liquid-glass-well liquid-press flex w-full min-h-[56px] items-center justify-between gap-3 rounded-2xl p-3.5 text-left disabled:opacity-60"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Smartphone className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <span>Fullscreen App Mode</span>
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
  onOpenMoviePicker: () => void;
  onClearChat: () => void;
  onRequestLeave: () => void;
}

export function MorePanel({
  roomName,
  roomCode,
  currentMovieTitle,
  isController,
  onOpenMoviePicker,
  onClearChat,
  onRequestLeave,
}: MorePanelProps) {
  return (
    <section className="liquid-glass space-y-3 rounded-2xl p-4">
      <div>
        <h2 className="text-base font-semibold text-white">Room Details</h2>
        <p className="mt-0.5 text-xs text-[#A1A1AA]">
          {roomName} • Code <span className="font-mono text-white">{roomCode}</span>
        </p>
        <p className="mt-1 text-xs text-[#A1A1AA]">
          Screening: <span className="text-white">{currentMovieTitle}</span>
        </p>
      </div>

      <div className="space-y-2 pt-1">
        {isController && (
          <button
            type="button"
            onClick={onOpenMoviePicker}
            className="liquid-glass-well liquid-press flex w-full min-h-[48px] items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium text-white hover:border-white/25"
          >
            <Film className="h-4 w-4 text-zinc-300" aria-hidden="true" />
            Switch Video Source
          </button>
        )}

        <button
          type="button"
          onClick={onClearChat}
          className="liquid-glass-well liquid-press flex w-full min-h-[48px] items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium text-white hover:border-white/25"
        >
          <Trash2 className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
          Clear Room Chat
        </button>

        <button
          type="button"
          onClick={onRequestLeave}
          className="liquid-press flex w-full min-h-[48px] items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/12 px-4 py-3 text-left text-sm font-medium text-rose-200 hover:bg-rose-500/20"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Leave Watch Room
        </button>
      </div>
    </section>
  );
}
