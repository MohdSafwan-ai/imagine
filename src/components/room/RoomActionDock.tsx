"use client";

import { memo, useCallback, useState } from "react";
import {
  LayoutGrid,
  ListVideo,
  Mic,
  MicOff,
  Send,
  Smile,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { VoiceConnectionStatus } from "@/lib/voice/types";
import type { LocalIdentity } from "@/lib/identity";
import { StickerTray } from "@/components/room/StickerTray";
import { cn } from "@/lib/utils";

interface RoomActionDockProps {
  identity: LocalIdentity;
  isVideoMuted: boolean;
  voiceStatus: VoiceConnectionStatus;
  isSeated?: boolean;
  isMicMuted: boolean;
  isController?: boolean;
  controllerName?: string;
  onToggleVideoMute: () => void;
  onMicAction: () => void;
  onSendMessage: (text: string) => void;
  onSendSticker: (stickerUrl: string, label: string) => void;
  onSendReaction: (emoji: string) => void;
  onOpenMoviePicker: () => void;
  onLockedMoviePicker?: () => void;
  onOpenRoomDrawer: () => void;
  onOpenAccountSwitch: () => void;
  onChatFocusChange?: (focused: boolean) => void;
}

export const RoomActionDock = memo(function RoomActionDock({
  identity,
  isVideoMuted,
  voiceStatus,
  isSeated,
  isMicMuted,
  isController = true,
  controllerName,
  onToggleVideoMute,
  onMicAction,
  onSendMessage,
  onSendSticker,
  onSendReaction,
  onOpenMoviePicker,
  onLockedMoviePicker,
  onOpenRoomDrawer,
  onOpenAccountSwitch,
  onChatFocusChange,
}: RoomActionDockProps) {
  const [draft, setDraft] = useState("");
  const [trayOpen, setTrayOpen] = useState(false);

  const userIsSeated = Boolean(isSeated);
  const isVoiceConnecting =
    voiceStatus === "connecting" || voiceStatus === "reconnecting";

  const handleCloseTray = useCallback(() => {
    setTrayOpen(false);
  }, []);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft("");
    setTrayOpen(false);
  };

  return (
    <div className="relative z-30 shrink-0 border-t border-white/[0.08] liquid-glass-bar pb-safe px-safe">
      <div className="relative mx-auto max-w-[1440px] px-2 py-2 sm:px-4 md:px-5 lg:px-6 sm:py-2.5">
        {trayOpen && (
          <StickerTray
            key={identity.id}
            identity={identity}
            onSendReaction={onSendReaction}
            onSendSticker={onSendSticker}
            onOpenAccountSwitch={onOpenAccountSwitch}
            onClose={handleCloseTray}
          />
        )}

        {/* Bottom Dock: Speaker, Mic, Message Pill + Stickers/Emoji, Video Queue, Grid Menu */}
        <div className="flex min-w-0 items-center gap-1 xs:gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onToggleVideoMute}
            aria-label={isVideoMuted ? "Unmute room video" : "Mute room video"}
            className={cn(
              "liquid-press flex h-10 w-10 xs:h-11 xs:w-11 shrink-0 items-center justify-center rounded-full",
              isVideoMuted
                ? "border border-rose-400/30 bg-rose-500/18 text-rose-300"
                : "text-[#D4D4D8] hover:bg-white/[0.1] hover:text-white"
            )}
          >
            {isVideoMuted ? (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onMicAction}
            aria-label={
              !userIsSeated
                ? "Take a voice seat to talk"
                : isMicMuted
                  ? "Unmute microphone"
                  : "Mute microphone"
            }
            title={
              !userIsSeated
                ? "Listen-only mode — tap a + seat to talk"
                : isMicMuted
                  ? "Unmute microphone"
                  : "Mute microphone"
            }
            className={cn(
              "liquid-press flex h-10 w-10 xs:h-11 xs:w-11 shrink-0 items-center justify-center rounded-full",
              !userIsSeated
                ? "border border-white/10 bg-white/[0.04] text-[#71717A] hover:border-white/20 hover:text-[#A1A1AA]"
                : isMicMuted
                  ? "border border-rose-400/30 bg-rose-500/18 text-rose-300"
                  : "liquid-glass-pill border-[#38BDF8]/50 bg-[#38BDF8]/20 text-[#38BDF8] shadow-[0_0_18px_rgba(56,189,248,0.28)]",
              isVoiceConnecting && userIsSeated && "animate-pulse"
            )}
          >
            {!userIsSeated || isMicMuted ? (
              <MicOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <form
            onSubmit={handleSubmit}
            className="liquid-glass-well flex w-0 min-w-0 flex-1 items-center overflow-hidden rounded-full pl-3 pr-1 xs:pl-3.5 xs:pr-1.5 transition-colors focus-within:border-white/30"
          >
            <label htmlFor="dock-chat-input" className="sr-only">
              Type a message
            </label>
            <input
              id="dock-chat-input"
              type="text"
              maxLength={240}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => onChatFocusChange?.(true)}
              onBlur={() => onChatFocusChange?.(false)}
              placeholder="Message..."
              className="min-h-[40px] xs:min-h-[44px] w-full min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-[#A1A1AA] focus:outline-none"
            />
            {draft.trim() ? (
              <button
                type="submit"
                aria-label="Send message"
                className="liquid-btn-primary liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTrayOpen((prev) => !prev)}
                aria-label="Open stickers and reactions"
                aria-expanded={trayOpen}
                className={cn(
                  "liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-white/[0.08] hover:text-white",
                  trayOpen ? "text-sky-300" : "text-[#A1A1AA]"
                )}
              >
                <Smile className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={isController ? onOpenMoviePicker : (onLockedMoviePicker ?? onOpenRoomDrawer)}
            aria-label={
              isController
                ? "Change video source"
                : `Admin ${controllerName || "Host"} chooses video — open Admin Panel`
            }
            title={
              isController
                ? "Change video source"
                : `Controlled by ${controllerName || "Host"} — tap to open Admin Panel`
            }
            className={cn(
              "liquid-press flex h-10 w-10 xs:h-11 xs:w-11 shrink-0 items-center justify-center rounded-full",
              isController
                ? "text-[#D4D4D8] hover:bg-white/[0.1] hover:text-white"
                : "text-[#71717A] hover:bg-white/[0.08] hover:text-[#D4D4D8]"
            )}
          >
            <ListVideo className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenRoomDrawer}
            aria-label="Room controls, participants, and settings"
            className="liquid-press flex h-10 w-10 xs:h-11 xs:w-11 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/[0.1] hover:text-white"
          >
            <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
});
