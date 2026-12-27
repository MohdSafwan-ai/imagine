"use client";

import { memo, useEffect, useRef } from "react";
import type { ChatMessage, RoomReaction } from "@/types";
import { cn } from "@/lib/utils";

interface RoomChatProps {
  messages: ChatMessage[];
  reactions: RoomReaction[];
  roomName: string;
  className?: string;
}

export const RoomChat = memo(function RoomChat({
  messages,
  reactions,
  roomName,
  className,
}: RoomChatProps) {
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  return (
    <section
      aria-label="Room chat"
      className={cn("relative flex h-full min-h-0 flex-col", className)}
    >
      {/* Floating reactions column on right edge */}
      {reactions.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-1 z-10 flex flex-col items-center gap-1"
        >
          {reactions.map((r) => (
            <span
              key={r.id}
              className="animate-wt-float text-2xl drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)]"
            >
              {r.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Live message feed + scrolling system welcome card (scrolls together while upper stage stays pinned) */}
      <div className="flex-1 min-h-0 space-y-2.5 overflow-y-auto overscroll-contain pr-8 pb-2">
        <div
          data-testid="system-welcome-banner"
          className="liquid-glass rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-[#E4E4E7]"
        >
          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-sky-400 align-middle shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
          <span className="font-semibold text-[#A1A1AA]">system:</span> Welcome to{" "}
          <span className="font-medium text-white">{roomName}</span>. Tap empty slots to
          join voice chat or tap 😊 to send personal stickers!
        </div>

        {messages.map((msg) => {
          if (msg.isSystem) {
            return (
              <p
                key={msg.id}
                className="animate-msg-in text-xs leading-relaxed text-[#A1A1AA]"
              >
                <span className="font-semibold text-[#94A3B8]">system:</span>{" "}
                {msg.text}
              </p>
            );
          }

          if (msg.stickerUrl) {
            return (
              <div key={msg.id} className="animate-msg-in flex flex-col items-start gap-1">
                <span
                  className={cn(
                    "text-xs font-semibold",
                    msg.isHost ? "text-sky-300" : "text-white"
                  )}
                >
                  {msg.senderName}
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={msg.stickerUrl}
                  alt={msg.text || "Sticker"}
                  className="max-h-28 max-w-[132px] rounded-2xl object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.6)]"
                />
              </div>
            );
          }

          return (
            <p
              key={msg.id}
              className="animate-msg-in break-words text-sm leading-snug text-[#F4F4F5]"
            >
              <span
                className={cn(
                  "font-semibold",
                  msg.isHost ? "text-sky-300" : "text-white"
                )}
              >
                {msg.senderName}:
              </span>{" "}
              <span className="text-[#D4D4D8]">{msg.text}</span>
            </p>
          );
        })}
        <div ref={scrollEndRef} />
      </div>
    </section>
  );
});
