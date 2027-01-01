"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import type { ChatMessage, RoomReaction } from "@/types";
import { cn } from "@/lib/utils";

interface RoomChatProps {
  messages: ChatMessage[];
  reactions: RoomReaction[];
  roomName: string;
  className?: string;
}

const NEAR_BOTTOM_THRESHOLD_PX = 90;

export const RoomChat = memo(function RoomChat({
  messages,
  reactions,
  roomName,
  className,
}: RoomChatProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const [scrolledUpAtCount, setScrolledUpAtCount] = useState<number | null>(null);

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;
    if (messages.length === 0) return;
    if (!isNearBottomRef.current) return;

    scrollEndRef.current?.scrollIntoView({
      behavior: prevCount === 0 ? "auto" : "smooth",
      block: "nearest",
    });
  }, [messages.length]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;

    if (nearBottom) {
      if (scrolledUpAtCount !== null) {
        setScrolledUpAtCount(null);
      }
    } else if (scrolledUpAtCount === null) {
      setScrolledUpAtCount(messages.length);
    }
  };

  const handleJumpToLatest = () => {
    isNearBottomRef.current = true;
    setScrolledUpAtCount(null);
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const unreadCount =
    scrolledUpAtCount !== null ? Math.max(0, messages.length - scrolledUpAtCount) : 0;
  const showJumpPill = scrolledUpAtCount !== null;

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

      {/* Live message feed + scrolling system welcome card */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 space-y-2.5 overflow-y-auto overscroll-contain pr-8 pb-3"
      >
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
                data-selectable="true"
                className="animate-msg-in break-words text-xs leading-relaxed text-[#A1A1AA]"
              >
                <span className="font-semibold text-[#94A3B8]">system:</span>{" "}
                <span>{msg.text}</span>
                {msg.timestamp && (
                  <span className="ml-1.5 text-[10px] text-zinc-500">
                    {msg.timestamp}
                  </span>
                )}
              </p>
            );
          }

          if (msg.stickerUrl) {
            return (
              <div key={msg.id} className="animate-msg-in flex flex-col items-start gap-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      msg.isHost ? "text-sky-300" : "text-white"
                    )}
                  >
                    {msg.senderName}
                  </span>
                  {msg.timestamp && (
                    <span className="text-[10px] text-zinc-500">{msg.timestamp}</span>
                  )}
                </div>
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
              data-selectable="true"
              className="animate-msg-in break-words text-sm leading-snug text-[#F4F4F5]"
            >
              <span
                className={cn(
                  "font-semibold",
                  msg.isHost ? "text-sky-300" : "text-white"
                )}
              >
                {msg.senderName}
              </span>
              {msg.timestamp && (
                <span className="ml-1.5 text-[10px] font-normal text-zinc-500">
                  {msg.timestamp}
                </span>
              )}
              <span className="text-zinc-400">: </span>
              <span data-selectable="true" className="text-[#D4D4D8]">
                {msg.text}
              </span>
            </p>
          );
        })}
        <div ref={scrollEndRef} />
      </div>

      {/* Floating Jump-to-latest pill when user scrolls up */}
      {showJumpPill && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center">
          <button
            type="button"
            onClick={handleJumpToLatest}
            className="liquid-glass-elevated liquid-press pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-sky-400/35 px-3.5 py-1 text-xs font-semibold text-white shadow-[0_10px_28px_rgba(0,0,0,0.75)] hover:border-sky-300/60"
          >
            <ArrowDown className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            <span>Jump to latest</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-sky-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#07090F]">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      )}
    </section>
  );
});
