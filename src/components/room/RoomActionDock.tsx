"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ImagePlus,
  LayoutGrid,
  ListVideo,
  Loader2,
  Mic,
  MicOff,
  Send,
  Smile,
  Sticker,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { VoiceConnectionStatus } from "@/lib/voice/types";
import type { LocalIdentity } from "@/lib/identity";
import { MAX_CHAT_PHOTO_BYTES, prepareGalleryPhotoFile } from "@/lib/chat-media";
import { prepareGalleryStickerFile } from "@/lib/stickers";
import { showToast } from "@/lib/toast";
import { StickerTray } from "@/components/room/StickerTray";
import { cn } from "@/lib/utils";

interface PendingPhoto {
  file: File;
  previewUrl: string;
  name: string;
}

interface RoomActionDockProps {
  roomCode: string;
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
  onSendPhoto: (imageUrl: string, caption: string) => void;
  onSendSticker: (stickerUrl: string, label: string) => void;
  onSendReaction: (emoji: string) => void;
  onOpenMoviePicker: () => void;
  onLockedMoviePicker?: () => void;
  onOpenRoomDrawer: () => void;
  onOpenAccountSwitch: () => void;
  onChatFocusChange?: (focused: boolean) => void;
}

export const RoomActionDock = memo(function RoomActionDock({
  roomCode,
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
  onSendPhoto,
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
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null);
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [saveToStickers, setSaveToStickers] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const sendingPhotoRef = useRef(false);
  const isMountedRef = useRef(true);

  const userIsSeated = Boolean(isSeated);
  const isVoiceConnecting =
    voiceStatus === "connecting" || voiceStatus === "reconnecting";
  const canSaveToStickers = Boolean(
    identity.isSignedIn &&
      identity.id.startsWith("acct_") &&
      identity.hasConfirmedName
  );
  const canSend = Boolean(draft.trim() || pendingPhoto);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pendingPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
        pendingPreviewUrlRef.current = null;
      }
    };
  }, []);

  const clearPendingPhoto = useCallback(() => {
    if (pendingPreviewUrlRef.current) {
      URL.revokeObjectURL(pendingPreviewUrlRef.current);
      pendingPreviewUrlRef.current = null;
    }
    setPendingPhoto(null);
    setSaveToStickers(false);
  }, []);

  const handleCloseTray = useCallback(() => {
    setTrayOpen(false);
  }, []);

  const handlePhotoSelect = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file || sendingPhotoRef.current) return;

      const isImageFile =
        file.type.startsWith("image/") ||
        (!file.type &&
          /\.(png|jpe?g|webp|gif|heic|heif|avif)$/i.test(file.name));

      if (!isImageFile) {
        showToast("Pick a photo or image from your gallery.", "warning");
        return;
      }

      if (pendingPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
        pendingPreviewUrlRef.current = null;
      }

      const previewUrl = URL.createObjectURL(file);
      pendingPreviewUrlRef.current = previewUrl;
      setPendingPhoto({
        file,
        previewUrl,
        name: file.name || "Photo",
      });
      setSaveToStickers(false);
      setTrayOpen(false);
    },
    []
  );

  const sendPendingPhoto = useCallback(async () => {
    if (!pendingPhoto || sendingPhotoRef.current) return;

    const activePhoto = pendingPhoto;
    const caption = draft.trim();
    const shouldSaveSticker = saveToStickers && canSaveToStickers;

    sendingPhotoRef.current = true;
    setSendingPhoto(true);

    try {
      const prepared = await prepareGalleryPhotoFile(activePhoto.file);
      if (
        Number.isFinite(MAX_CHAT_PHOTO_BYTES) &&
        MAX_CHAT_PHOTO_BYTES > 0 &&
        prepared.size > MAX_CHAT_PHOTO_BYTES
      ) {
        const maxMb = (MAX_CHAT_PHOTO_BYTES / (1024 * 1024))
          .toFixed(1)
          .replace(/\.0$/, "");
        showToast(`Photo must be under ${maxMb} MB.`, "warning");
        return;
      }

      const formData = new FormData();
      formData.append("file", prepared);
      formData.append("roomCode", roomCode);

      const res = await fetch("/api/chat/upload-image", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      const data = (await res.json().catch(() => ({}))) as {
        imageUrl?: string;
        pathname?: string;
        error?: string;
      };

      if (!res.ok || !data.imageUrl) {
        showToast(
          data.error || "Could not send photo. Please try again.",
          "warning"
        );
        return;
      }

      onSendPhoto(data.imageUrl, caption);

      if (shouldSaveSticker) {
        const stickerLabel =
          caption.slice(0, 32) ||
          activePhoto.name.replace(/\.[^/.]+$/, "").slice(0, 32) ||
          "Photo";
        void (async () => {
          try {
            const stickerFile = await prepareGalleryStickerFile(activePhoto.file);
            const stickerForm = new FormData();
            stickerForm.append("file", stickerFile);
            stickerForm.append("label", stickerLabel);
            const stickerRes = await fetch("/api/stickers/upload", {
              method: "POST",
              body: stickerForm,
              cache: "no-store",
            });
            if (stickerRes.ok) {
              showToast("Saved to your sticker vault", "success");
            }
          } catch {
            // Best-effort fire-and-forget sticker save should not affect chat delivery
          }
        })();
      }

      if (isMountedRef.current) {
        setDraft("");
        clearPendingPhoto();
        setTrayOpen(false);
      }
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : "Network error while sending photo.";
      showToast(errMsg, "warning");
    } finally {
      sendingPhotoRef.current = false;
      if (isMountedRef.current) {
        setSendingPhoto(false);
      }
    }
  }, [
    pendingPhoto,
    draft,
    saveToStickers,
    canSaveToStickers,
    roomCode,
    onSendPhoto,
    clearPendingPhoto,
  ]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingPhoto) {
      void sendPendingPhoto();
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft("");
    setTrayOpen(false);
  };

  return (
    <div className="relative z-30 shrink-0 border-t border-white/[0.08] liquid-glass-bar pb-safe px-safe">
      <div className="relative mx-auto max-w-[1440px] px-2 py-2 sm:px-4 md:px-5 lg:px-6 sm:py-2.5">
        {pendingPhoto && (
          <div
            role="region"
            aria-label="Selected photo preview"
            className="liquid-glass-elevated animate-popover-in absolute bottom-full left-2 right-2 z-40 mx-auto mb-2 max-w-xl rounded-2xl p-2.5"
          >
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingPhoto.previewUrl}
                alt={pendingPhoto.name || "Selected photo preview"}
                className="h-14 w-14 shrink-0 rounded-xl border border-white/15 object-cover"
              />

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white sm:text-[13px]">
                  Send Photo to Room
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#A1A1AA]">
                  Add a message below or tap Send
                </p>
              </div>

              <button
                type="button"
                onClick={clearPendingPhoto}
                disabled={sendingPhoto}
                aria-label="Cancel photo"
                title="Cancel photo"
                className="liquid-glass-pill liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2">
              {canSaveToStickers ? (
                <button
                  type="button"
                  aria-pressed={saveToStickers}
                  disabled={sendingPhoto}
                  onClick={() => setSaveToStickers((prev) => !prev)}
                  className={cn(
                    "liquid-press inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-60",
                    saveToStickers
                      ? "border border-sky-400/45 bg-sky-400/20 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.18)]"
                      : "liquid-glass-pill text-[#D4D4D8] hover:border-white/30 hover:text-white"
                  )}
                >
                  {saveToStickers ? (
                    <Check
                      className="h-3 w-3 shrink-0 text-sky-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <Sticker
                      className="h-3 w-3 shrink-0 text-[#A1A1AA]"
                      aria-hidden="true"
                    />
                  )}
                  <span>Save to Stickers</span>
                </button>
              ) : (
                <span className="min-w-0 flex-1 truncate text-[11px] text-[#A1A1AA]">
                  {pendingPhoto.name}
                </span>
              )}

              <button
                type="button"
                onClick={() => void sendPendingPhoto()}
                disabled={sendingPhoto}
                className="liquid-btn-primary liquid-press ml-auto inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold disabled:cursor-wait disabled:opacity-75"
              >
                {sendingPhoto ? (
                  <>
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3 w-3" aria-hidden="true" />
                    <span>Send now</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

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

        {/* Bottom Dock: Speaker, Mic, Message Pill + Photo/Stickers, Video Queue, Grid Menu */}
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
            className="liquid-glass-well flex w-0 min-w-0 flex-1 items-center overflow-hidden rounded-full pl-2.5 pr-1 xs:pl-3.5 xs:pr-1.5 transition-colors focus-within:border-white/30"
          >
            <label htmlFor="dock-chat-input" className="sr-only">
              Type a message
            </label>
            <input
              id="dock-chat-input"
              type="text"
              maxLength={240}
              value={draft}
              readOnly={sendingPhoto}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => onChatFocusChange?.(true)}
              onBlur={() => onChatFocusChange?.(false)}
              placeholder={
                pendingPhoto ? "Write a message with photo..." : "Message..."
              }
              className="min-h-[40px] xs:min-h-[44px] w-full min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-[#A1A1AA] focus:outline-none"
            />

            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              disabled={sendingPhoto}
              className="hidden"
            />

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={sendingPhoto}
                aria-label="Send photo from gallery"
                title="Send photo from gallery"
                className={cn(
                  "liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-wait disabled:opacity-60",
                  pendingPhoto
                    ? "bg-sky-400/20 text-sky-300 ring-1 ring-sky-400/45 hover:bg-sky-400/30"
                    : "text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white"
                )}
              >
                <ImagePlus className="h-4.5 w-4.5" aria-hidden="true" />
              </button>

              {canSend ? (
                <button
                  type="submit"
                  disabled={sendingPhoto}
                  aria-label={
                    sendingPhoto
                      ? "Sending photo"
                      : pendingPhoto
                        ? "Send photo"
                        : "Send message"
                  }
                  className="liquid-btn-primary liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:cursor-wait disabled:opacity-75"
                >
                  {sendingPhoto ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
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
            </div>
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
