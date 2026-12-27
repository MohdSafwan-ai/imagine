import { Crown, Mic, MicOff } from "lucide-react";
import type { Participant } from "@/types";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { cn } from "@/lib/utils";

interface ParticipantAvatarProps {
  participant: Participant;
  compact?: boolean;
}

export function ParticipantAvatar({
  participant,
  compact = false,
}: ParticipantAvatarProps) {
  const isActivelySpeaking =
    participant.isInVoice && participant.isSpeaking && !participant.isMuted;

  return (
    <div
      className={cn(
        "flex shrink-0 flex-col items-center text-center snap-start",
        compact ? "w-[68px]" : "w-[74px] sm:w-auto"
      )}
    >
      <div className="relative">
        {isActivelySpeaking && (
          <span
            aria-hidden="true"
            className="animate-voice-ripple pointer-events-none absolute inset-0 rounded-full ring-2 ring-[#38BDF8]/70"
          />
        )}
        <UserAvatar
          avatarUrl={participant.avatarUrl}
          initials={participant.initials}
          avatarColor={participant.avatarColor}
          alt={participant.name}
          className={cn(
            "h-12 w-12 text-sm font-semibold transition-all",
            isActivelySpeaking
              ? "ring-2 ring-[#38BDF8] ring-offset-2 ring-offset-[#07090F] shadow-[0_0_18px_rgba(56,189,248,0.45)]"
              : "ring-1 ring-white/20",
            !participant.isInVoice && "opacity-55 grayscale-[30%]"
          )}
        />

        {participant.isHost && (
          <span
            title="Room Host"
            aria-label="Room Host"
            className="liquid-glass-pill absolute -left-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full text-amber-300"
          >
            <Crown className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
        )}

        <span
          aria-label={
            !participant.isInVoice
              ? "Not in voice"
              : participant.isMuted
                ? "Microphone muted"
                : "Microphone active"
          }
          className={cn(
            "liquid-glass-pill absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full",
            !participant.isInVoice
              ? "text-[#A1A1AA]"
              : participant.isMuted
                ? "text-rose-300"
                : "text-white"
          )}
        >
          {!participant.isInVoice || participant.isMuted ? (
            <MicOff className="h-2.5 w-2.5" aria-hidden="true" />
          ) : (
            <Mic className="h-2.5 w-2.5" aria-hidden="true" />
          )}
        </span>
      </div>

      <span className="mt-1.5 max-w-full truncate text-xs font-medium text-white">
        {participant.isSelf ? "You" : participant.name}
      </span>

      <span
        className={cn(
          "max-w-full truncate text-[10px]",
          isActivelySpeaking ? "font-medium text-[#38BDF8]" : "text-[#A1A1AA]"
        )}
      >
        {!participant.isInVoice
          ? "Text only"
          : participant.isMuted
            ? "Muted"
            : isActivelySpeaking
              ? "Speaking"
              : "In voice"}
      </span>
    </div>
  );
}
