"use client";

import {
  Crown,
  Film,
  Lock,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  UserCheck,
} from "lucide-react";
import type { Participant } from "@/types";
import { UserAvatar } from "@/components/layout/UserAvatar";

interface HostControlsProps {
  isPlaying: boolean;
  isController: boolean;
  controllerName?: string;
  currentMovieTitle: string;
  participants?: Participant[];
  onTogglePlay: () => void;
  onSeekBackward: () => void;
  onSeekForward: () => void;
  onOpenMoviePicker: () => void;
  onTakeControl: () => void;
  onHandOffControl?: (participant: Participant) => void;
}

export function HostControls({
  isPlaying,
  isController,
  controllerName,
  currentMovieTitle,
  participants = [],
  onTogglePlay,
  onSeekBackward,
  onSeekForward,
  onOpenMoviePicker,
  onTakeControl,
  onHandOffControl,
}: HostControlsProps) {
  const otherParticipants = participants.filter((p) => !p.isSelf);

  return (
    <section
      aria-labelledby="host-controls-heading"
      className="liquid-glass rounded-2xl p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="liquid-glass-slot flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white">
            <Crown className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          </span>
          <h2
            id="host-controls-heading"
            className="truncate text-sm font-semibold text-white sm:text-base"
          >
            Admin Panel
          </h2>
        </div>

        <span className="liquid-glass-pill inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[#D4D4D8]">
          {isController ? (
            <>
              <Crown className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate">You Control Video</span>
            </>
          ) : (
            <>
              <Lock className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
              <span className="truncate">Admin: {controllerName || "Host"}</span>
            </>
          )}
        </span>
      </div>

      {!isController ? (
        <div className="liquid-glass-well mt-3 space-y-2.5 rounded-xl px-3 py-3">
          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            Playback, seeking, and video source selection are currently controlled by{" "}
            <span className="font-semibold text-white">{controllerName || "the room Host"}</span>{" "}
            so everyone watches in sync.
          </p>
          <button
            type="button"
            onClick={onTakeControl}
            className="liquid-btn-primary liquid-press inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold sm:text-sm"
          >
            <Crown className="h-4 w-4 shrink-0 text-[#07090F]" aria-hidden="true" />
            <span>Take Video Control &amp; Choose Source</span>
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={onTogglePlay}
              className="liquid-btn-primary liquid-press inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-3 py-2.5 text-xs font-semibold sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4 shrink-0 text-[#07090F]" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0 text-[#07090F]" aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onSeekBackward}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-xs font-medium text-white sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <RotateCcw className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
              <span>-10s</span>
            </button>

            <button
              type="button"
              onClick={onSeekForward}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-xs font-medium text-white sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <RotateCw className="h-4 w-4 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
              <span>+10s</span>
            </button>

            <button
              type="button"
              onClick={onOpenMoviePicker}
              title={`Current: ${currentMovieTitle}`}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-xs font-medium text-white sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <Film className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
              <span className="truncate">Choose Video</span>
            </button>
          </div>

          {otherParticipants.length > 0 && onHandOffControl && (
            <div className="liquid-glass-well rounded-xl p-2.5">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                <span>Pass video control to a friend:</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {otherParticipants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Pass video control to ${p.name}`}
                    onClick={() => onHandOffControl(p)}
                    className="liquid-glass-pill liquid-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-white hover:border-white/30"
                  >
                    <UserAvatar
                      avatarUrl={p.avatarUrl}
                      initials={p.initials}
                      avatarColor={p.avatarColor}
                      alt={p.name}
                      className="h-4 w-4 text-[8px]"
                    />
                    <span className="max-w-[110px] truncate">{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
