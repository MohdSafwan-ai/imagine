"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Download, ImageOff, Images, X } from "lucide-react";
import type { ChatMessage, RoomReaction } from "@/types";
import { PHOTO_MESSAGE_FALLBACK_TEXT } from "@/lib/chat-media";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import { cn } from "@/lib/utils";

interface RoomChatProps {
  messages: ChatMessage[];
  reactions: RoomReaction[];
  roomName: string;
  className?: string;
}

const NEAR_BOTTOM_THRESHOLD_PX = 90;

function getPhotoCaption(text?: string): string | null {
  const trimmed = text?.trim() ?? "";
  if (!trimmed || trimmed === PHOTO_MESSAGE_FALLBACK_TEXT) {
    return null;
  }
  return trimmed;
}

interface RoomPhotoImageProps {
  src: string;
  alt: string;
  className: string;
  fallbackClassName?: string;
  loading?: "lazy" | "eager";
  onLoad?: () => void;
}

/**
 * Shared photo renderer with per-URL broken-image fallback state.
 */
function RoomPhotoImage({
  src,
  alt,
  className,
  fallbackClassName,
  loading = "lazy",
  onLoad,
}: RoomPhotoImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasFailed = failedSrc === src;

  if (hasFailed) {
    return (
      <div
        role="img"
        aria-label={`${alt} (photo unavailable)`}
        className={cn(
          "flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-5 text-center text-zinc-400",
          fallbackClassName
        )}
      >
        <ImageOff className="h-5 w-5 text-zinc-500" aria-hidden="true" />
        <span className="text-xs font-medium text-zinc-400">
          Photo unavailable
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={loading}
      onLoad={onLoad}
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}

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
  const [activePhoto, setActivePhoto] = useState<ChatMessage | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);

  const galleryPhotos = useMemo(
    () => messages.filter((m) => Boolean(m.imageUrl)),
    [messages]
  );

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

  const handleImageLoad = useCallback(() => {
    if (!isNearBottomRef.current) return;
    scrollEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, []);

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
  const activeCaption = activePhoto ? getPhotoCaption(activePhoto.text) : null;

  return (
    <section
      aria-label="Room chat"
      className={cn("relative flex h-full min-h-0 flex-col", className)}
    >
      {/* Top-right Room Photo Gallery pill when shared photos exist */}
      {galleryPhotos.length > 0 && (
        <button
          type="button"
          onClick={() => setGalleryOpen(true)}
          aria-label="Open room photo gallery"
          className="liquid-glass-elevated liquid-press absolute right-2 top-1.5 z-20 inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-sky-400/30 px-3 py-1 text-xs font-semibold text-white shadow-[0_8px_22px_rgba(0,0,0,0.65)] hover:border-sky-300/60"
        >
          <Images className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
          <span>Gallery ({galleryPhotos.length})</span>
        </button>
      )}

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
        className={cn(
          "flex-1 min-h-0 space-y-2.5 overflow-y-auto overscroll-contain pr-8 pb-3",
          galleryPhotos.length > 0 && "pt-10"
        )}
      >
        <div
          data-testid="system-welcome-banner"
          className="liquid-glass rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-[#E4E4E7]"
        >
          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-sky-400 align-middle shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
          <span className="font-semibold text-[#A1A1AA]">system:</span> Welcome to{" "}
          <span className="font-medium text-white">{roomName}</span>. Tap empty slots to
          join voice chat, 📷 to send gallery photos, or 😊 for stickers!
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

          if (msg.imageUrl) {
            const caption = getPhotoCaption(msg.text);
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
                <button
                  type="button"
                  onClick={() => setActivePhoto(msg)}
                  aria-label={`View photo from ${msg.senderName}`}
                  className="liquid-press block overflow-hidden rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/75 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07090F]"
                >
                  <RoomPhotoImage
                    src={msg.imageUrl}
                    alt={caption ?? `Photo from ${msg.senderName}`}
                    loading="lazy"
                    onLoad={handleImageLoad}
                    className="block max-h-56 w-auto max-w-[250px] sm:max-w-[330px] rounded-2xl border border-white/15 bg-black/40 object-cover shadow-[0_12px_28px_rgba(0,0,0,0.55)] transition-transform hover:scale-[1.01]"
                    fallbackClassName="h-36 w-[220px] sm:w-[260px]"
                  />
                </button>
                {caption && (
                  <p
                    data-selectable="true"
                    className="mt-1 max-w-[320px] break-words text-sm leading-snug text-[#E4E4E7]"
                  >
                    {caption}
                  </p>
                )}
              </div>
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
                  onLoad={handleImageLoad}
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

      {/* Room Photo Gallery GlassSheetModal */}
      <GlassSheetModal
        isOpen={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        labelledBy="room-photo-gallery-title"
        maxWidthClassName="max-w-xl"
        showDragHandle
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="liquid-glass-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sky-300">
              <Images className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="room-photo-gallery-title"
                className="truncate text-base font-semibold text-white"
              >
                Room Gallery ({galleryPhotos.length})
              </h2>
              <p className="truncate text-xs text-[#A1A1AA]">
                Shared photos in {roomName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setGalleryOpen(false)}
            aria-label="Close room photo gallery"
            className="liquid-glass-pill liquid-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {galleryPhotos.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {galleryPhotos.map((photo) => {
              if (!photo.imageUrl) return null;
              const photoCaption = getPhotoCaption(photo.text);
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => {
                    setGalleryOpen(false);
                    setActivePhoto(photo);
                  }}
                  aria-label={`View photo from ${photo.senderName}`}
                  className="liquid-press group relative aspect-square w-full overflow-hidden rounded-2xl border border-white/15 bg-black/50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/75"
                >
                  <RoomPhotoImage
                    src={photo.imageUrl}
                    alt={photoCaption ?? `Photo from ${photo.senderName}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    fallbackClassName="h-full w-full rounded-none border-0"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pb-2 pt-6">
                    <p
                      className={cn(
                        "truncate text-xs font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]",
                        photo.isHost ? "text-sky-300" : "text-white"
                      )}
                    >
                      {photo.senderName}
                    </p>
                    {photoCaption && (
                      <p className="truncate text-[10px] text-zinc-300/90">
                        {photoCaption}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center text-xs text-[#A1A1AA]">
            No photos shared in this room yet.
          </p>
        )}
      </GlassSheetModal>

      {/* Fullscreen Photo Lightbox GlassSheetModal */}
      <GlassSheetModal
        isOpen={Boolean(activePhoto)}
        onClose={() => setActivePhoto(null)}
        labelledBy="chat-photo-lightbox-title"
        maxWidthClassName="max-w-2xl"
        showDragHandle
      >
        {activePhoto?.imageUrl && (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="chat-photo-lightbox-title"
                className={cn(
                  "truncate text-base font-semibold",
                  activePhoto.isHost ? "text-sky-300" : "text-white"
                )}
              >
                {activePhoto.senderName}
              </h2>
              {activePhoto.timestamp && (
                <span className="text-xs text-zinc-400">
                  {activePhoto.timestamp}
                </span>
              )}
            </div>

            <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-black/60">
              <RoomPhotoImage
                src={activePhoto.imageUrl}
                alt={activeCaption ?? `Photo from ${activePhoto.senderName}`}
                loading="eager"
                className="max-h-[65dvh] w-full object-contain rounded-2xl bg-black/60"
                fallbackClassName="h-56 w-full rounded-2xl border-0 bg-black/60"
              />
            </div>

            {activeCaption && (
              <p
                data-selectable="true"
                className="mt-3 break-words text-sm leading-relaxed text-[#E4E4E7]"
              >
                {activeCaption}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
              <a
                href={activePhoto.imageUrl}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-glass-pill liquid-press inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full border border-sky-400/35 px-4 py-2 text-xs font-semibold text-white hover:border-sky-300/60"
              >
                <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                <span>Save / Open</span>
              </a>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="liquid-btn-primary liquid-press inline-flex min-h-[42px] items-center justify-center rounded-full px-5 py-2 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </GlassSheetModal>
    </section>
  );
});
