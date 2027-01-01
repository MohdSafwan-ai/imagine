"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Crown,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  UserMinus,
  Volume2,
  X,
} from "lucide-react";
import type { Participant } from "@/types";
import type { VoiceConnectionStatus } from "@/lib/voice/types";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { cn } from "@/lib/utils";

interface VoiceChatProps {
  participants: Participant[];
  voiceStatus: VoiceConnectionStatus;
  voiceError: string | null;
  canPlaybackAudio: boolean;
  isSeated?: boolean;
  isMuted?: boolean;
  listenerHint?: string | null;
  compactWhenTyping?: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onStepDown?: () => void;
  onToggleMute?: () => void;
  onReconnectVoice?: () => void;
  onUnlockAudio: () => void;
  onDismissError: () => void;
}

const TOTAL_SEATS = 12;
const SEAT_CIRCLE_SIZE_CLASS =
  "h-10 w-10 xs:h-11 xs:w-11 sm:h-11 sm:w-11 md:h-10 md:w-10 lg:h-11 lg:w-11";

export const VoiceChat = memo(function VoiceChat({
  participants,
  voiceStatus,
  voiceError,
  canPlaybackAudio,
  isSeated,
  isMuted,
  listenerHint,
  compactWhenTyping = false,
  onJoinSeat,
  onStepDown,
  onToggleMute,
  onReconnectVoice,
  onUnlockAudio,
  onDismissError,
}: VoiceChatProps) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [manualCompact, setManualCompact] = useState(false);
  const selfSeatRef = useRef<HTMLDivElement>(null);

  const voicePeers = participants.filter((p) => p.isInVoice);
  const userIsSeated = Boolean(isSeated);
  const isCompact = compactWhenTyping || manualCompact;
  const isConnecting = voiceStatus === "connecting";
  const isReconnecting = voiceStatus === "reconnecting";
  const isConnected = voiceStatus === "connected";
  const showStatusStrip =
    isConnecting || isReconnecting || (isConnected && !canPlaybackAudio);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        selfSeatRef.current &&
        !selfSeatRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  // Assign each active voice participant deterministically to a seat (0..11)
  const seats: Array<Participant | null> = Array.from(
    { length: TOTAL_SEATS },
    () => null
  );
  const unseated: Participant[] = [];

  voicePeers.forEach((peer) => {
    if (
      typeof peer.seatIndex === "number" &&
      peer.seatIndex >= 0 &&
      peer.seatIndex < TOTAL_SEATS &&
      !seats[peer.seatIndex]
    ) {
      seats[peer.seatIndex] = peer;
    } else {
      unseated.push(peer);
    }
  });

  unseated.forEach((peer) => {
    const emptyIdx = seats.findIndex((slot) => slot === null);
    if (emptyIdx !== -1) {
      seats[emptyIdx] = peer;
    }
  });

  const firstEmptySeat = seats.findIndex((slot) => slot === null);

  const renderOccupiedSeat = (
    occupant: Participant,
    idx: number,
    compactTile: boolean
  ) => {
    const isActivelySpeaking = occupant.isSpeaking && !occupant.isMuted;
    const selfMuted = isMuted ?? occupant.isMuted;
    const colIndex = idx % 6;
    const isBottomRow = !compactTile && idx >= 6;
    const mobileHorizontalAlign =
      colIndex === 0
        ? "left-0"
        : colIndex === 5
          ? "right-0"
          : "left-1/2 -translate-x-1/2";
    const desktopHorizontalAlign =
      idx === 0
        ? "md:left-0 md:right-auto md:translate-x-0"
        : idx >= 10
          ? "md:right-0 md:left-auto md:translate-x-0"
          : "md:left-1/2 md:right-auto md:-translate-x-1/2";
    const horizontalMenuAlign = compactTile
      ? "left-0"
      : `${mobileHorizontalAlign} ${desktopHorizontalAlign}`;
    const verticalMenuAlign = isBottomRow
      ? "bottom-full mb-1.5 md:bottom-auto md:top-full md:mt-1 md:mb-0"
      : "top-full mt-1";

    return (
      <div
        key={occupant.id}
        ref={occupant.isSelf ? selfSeatRef : undefined}
        className={cn(
          "relative flex min-w-0 flex-col items-center text-center animate-fade-up",
          compactTile && "max-w-[60px]",
          occupant.isSelf && profileMenuOpen && "z-40"
        )}
      >
        <div className="relative">
          {isActivelySpeaking && (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "animate-voice-ripple pointer-events-none absolute inset-0 rounded-full ring-2",
                  occupant.isSelf ? "ring-[#38BDF8]/80" : "ring-[#22C55E]/80"
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "animate-voice-ripple-delayed pointer-events-none absolute inset-0 rounded-full ring-2",
                  occupant.isSelf ? "ring-[#38BDF8]/55" : "ring-[#22C55E]/55"
                )}
              />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (occupant.isSelf) {
                setProfileMenuOpen((prev) => !prev);
              }
            }}
            aria-haspopup={occupant.isSelf ? "menu" : undefined}
            aria-expanded={occupant.isSelf ? profileMenuOpen : undefined}
            aria-label={`${occupant.name}${
              occupant.isMuted ? " (muted)" : isActivelySpeaking ? " (speaking)" : ""
            }${occupant.isSelf ? " — open seat options" : ""}`}
            className={cn(
              "relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
              compactTile
                ? "h-9 w-9"
                : SEAT_CIRCLE_SIZE_CLASS,
              occupant.isSelf ? "liquid-press cursor-pointer" : "cursor-default",
              isActivelySpeaking
                ? occupant.isSelf
                  ? "ring-2 ring-[#38BDF8] ring-offset-2 ring-offset-[#07090F] shadow-[0_0_20px_rgba(56,189,248,0.5)]"
                  : "ring-2 ring-[#22C55E] ring-offset-2 ring-offset-[#07090F] shadow-[0_0_20px_rgba(34,197,94,0.45)]"
                : "ring-1 ring-white/25"
            )}
          >
            <UserAvatar
              avatarUrl={occupant.avatarUrl}
              initials={occupant.initials}
              avatarColor={occupant.avatarColor}
              alt={occupant.name}
              className="h-full w-full text-xs font-semibold"
            />

            {occupant.isHost && (
              <span
                title="Host"
                className="liquid-glass-pill absolute -left-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full text-amber-300"
              >
                <Crown className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            )}

            {occupant.isMuted ? (
              <span className="liquid-glass-pill absolute -bottom-1 left-1/2 -translate-x-1/2 flex h-4 w-4 items-center justify-center rounded-full text-rose-300">
                <MicOff className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            ) : isActivelySpeaking ? (
              <span
                aria-hidden="true"
                className="liquid-glass-pill absolute -bottom-1 left-1/2 -translate-x-1/2 flex h-4 items-end justify-center gap-[2px] rounded-full px-1.5 pb-[4px]"
              >
                <span
                  className={cn(
                    "animate-voice-bar-1 h-[8px] w-[2px] rounded-full",
                    occupant.isSelf
                      ? "bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                      : "bg-[#4ADE80] shadow-[0_0_6px_rgba(74,222,128,0.85)]"
                  )}
                />
                <span
                  className={cn(
                    "animate-voice-bar-2 h-[10px] w-[2px] rounded-full",
                    occupant.isSelf
                      ? "bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                      : "bg-[#4ADE80] shadow-[0_0_6px_rgba(74,222,128,0.85)]"
                  )}
                />
                <span
                  className={cn(
                    "animate-voice-bar-3 h-[9px] w-[2px] rounded-full",
                    occupant.isSelf
                      ? "bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                      : "bg-[#4ADE80] shadow-[0_0_6px_rgba(74,222,128,0.85)]"
                  )}
                />
                <span
                  className={cn(
                    "animate-voice-bar-4 h-[7px] w-[2px] rounded-full",
                    occupant.isSelf
                      ? "bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                      : "bg-[#4ADE80] shadow-[0_0_6px_rgba(74,222,128,0.85)]"
                  )}
                />
              </span>
            ) : null}
          </button>
        </div>

        {occupant.isSelf && profileMenuOpen && (
          <div
            role="menu"
            aria-label="Profile seat actions"
            className={cn(
              "liquid-glass-elevated animate-popover-in absolute z-50 min-w-[152px] rounded-2xl p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.75)]",
              horizontalMenuAlign,
              verticalMenuAlign
            )}
          >
            {onToggleMute && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onToggleMute();
                }}
                className="liquid-press flex w-full min-h-[38px] items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-white hover:bg-white/[0.1]"
              >
                {selfMuted ? (
                  <>
                    <Mic className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                    <span>Unmute</span>
                  </>
                ) : (
                  <>
                    <MicOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>Mute</span>
                  </>
                )}
              </button>
            )}
            <div className="my-1 border-t border-white/[0.08]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuOpen(false);
                onStepDown?.();
              }}
              className="liquid-press flex w-full min-h-[38px] items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-rose-200 hover:bg-rose-500/15 hover:text-white"
            >
              <UserMinus className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
              <span>Step Down</span>
            </button>
          </div>
        )}

        <span className="mt-1 max-w-full truncate text-[10px] sm:text-[11px] font-medium text-[#E4E4E7]">
          {occupant.name}
        </span>
      </div>
    );
  };

  return (
    <section aria-label="Voice chat seats" className="space-y-2">
      {/* Compact Voice Lounge Header Toggle Pill */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setManualCompact((prev) => !prev)}
          aria-expanded={!isCompact}
          className="liquid-glass-pill liquid-press inline-flex min-h-[28px] items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[#D4D4D8] hover:border-white/30 hover:text-white"
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              voiceStatus === "connected"
                ? "bg-emerald-400"
                : voiceStatus === "connecting" || voiceStatus === "reconnecting"
                  ? "bg-sky-400 animate-pulse"
                  : voiceStatus === "error"
                    ? "bg-amber-400"
                    : "bg-zinc-500"
            )}
          />
          <span>
            Lounge: {voicePeers.length}/{TOTAL_SEATS}
          </span>
          {isCompact ? (
            <ChevronDown className="h-3 w-3 text-zinc-400" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3 w-3 text-zinc-400" aria-hidden="true" />
          )}
        </button>

        {isCompact && !userIsSeated && (
          <button
            type="button"
            disabled={isConnecting}
            onClick={() => {
              onJoinSeat(firstEmptySeat !== -1 ? firstEmptySeat : 0);
            }}
            className="liquid-glass-pill liquid-press inline-flex min-h-[28px] items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400/40 hover:text-white disabled:opacity-60"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>Join Seat</span>
          </button>
        )}
      </div>

      {/* Compact liquid-glass voice & listener status strip */}
      {showStatusStrip && (
        <div className="liquid-glass animate-msg-in flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs">
          {isConnecting ? (
            <span className="inline-flex items-center gap-2 text-zinc-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" aria-hidden="true" />
              <span>Connecting room audio...</span>
            </span>
          ) : isReconnecting ? (
            <>
              <span className="inline-flex items-center gap-2 text-amber-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" aria-hidden="true" />
                <span>Reconnecting voice...</span>
              </span>
              {!canPlaybackAudio && (
                <button
                  type="button"
                  onClick={onUnlockAudio}
                  className="liquid-btn-primary liquid-press inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Enable Audio</span>
                </button>
              )}
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-2 text-[#E4E4E7]">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span>Audio paused — tap to hear voice</span>
              </span>
              <button
                type="button"
                onClick={onUnlockAudio}
                className="liquid-btn-primary liquid-press inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enable Audio</span>
              </button>
            </>
          )}
        </div>
      )}

      {listenerHint && (
        <div
          role="status"
          className="animate-msg-in flex items-center gap-2 rounded-2xl border border-sky-400/35 bg-sky-500/12 px-3.5 py-2 text-xs font-medium text-sky-100"
        >
          <MicOff className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
          <span className="min-w-0 leading-snug">{listenerHint}</span>
        </div>
      )}

      {voiceError && (
        <div
          role="alert"
          className="animate-msg-in flex items-start justify-between gap-2 rounded-2xl border border-amber-500/35 bg-[#1a1308]/92 px-3.5 py-2.5 text-xs text-amber-100"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <p className="leading-snug">{voiceError}</p>
              {voiceStatus === "error" && (
                <button
                  type="button"
                  onClick={() => (onReconnectVoice ? onReconnectVoice() : onJoinSeat(0))}
                  className="liquid-press inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Reconnect</span>
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss voice notice"
            className="liquid-press shrink-0 rounded-full p-0.5 text-amber-200 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isCompact ? (
        voicePeers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            {seats.map((occupant, idx) =>
              occupant ? renderOccupiedSeat(occupant, idx, true) : null
            )}
          </div>
        )
      ) : (
        /* 12-slot Circular Liquid Glass Voice Seat Grid (6x2 mobile, 12x1 cinema row on md+) */
        <div className="grid grid-cols-6 gap-x-1.5 gap-y-1.5 sm:gap-x-2.5 sm:gap-y-2 md:grid-cols-12 md:gap-x-1.5 md:gap-y-1">
          {seats.map((occupant, idx) => {
            if (!occupant) {
              return (
                <div
                  key={`seat-${idx}`}
                  className="flex min-w-0 flex-col items-center text-center"
                >
                  <button
                    type="button"
                    disabled={isConnecting || userIsSeated}
                    onClick={() => {
                      if (!userIsSeated && !isConnecting) {
                        onJoinSeat(idx);
                      }
                    }}
                    aria-label={
                      userIsSeated
                        ? `Empty voice slot ${idx + 1}`
                        : `Tap to take voice seat ${idx + 1}`
                    }
                    className={cn(
                      "liquid-glass-slot liquid-press flex items-center justify-center rounded-full text-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                      SEAT_CIRCLE_SIZE_CLASS,
                      !userIsSeated && !isConnecting
                        ? "hover:scale-105 hover:border-white/35 hover:text-white/90"
                        : "cursor-default opacity-75"
                    )}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="mt-1 h-3 text-[10px] text-transparent select-none">
                    •
                  </span>
                </div>
              );
            }

            return renderOccupiedSeat(occupant, idx, false);
          })}
        </div>
      )}
    </section>
  );
});
