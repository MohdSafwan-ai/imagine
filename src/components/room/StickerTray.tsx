"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Loader2, Sparkles, Sticker, Trash2, UserCheck } from "lucide-react";
import type { UserSticker } from "@/types";
import type { LocalIdentity } from "@/lib/identity";
import { BUILT_IN_STICKERS, prepareGalleryStickerFile } from "@/lib/stickers";
import { cn } from "@/lib/utils";

interface StickerTrayProps {
  identity: LocalIdentity;
  onSendReaction: (emoji: string) => void;
  onSendSticker: (stickerUrl: string, label: string) => void;
  onOpenAccountSwitch: () => void;
  onClose: () => void;
}

const REACTION_EMOJIS = ["❤️", "🔥", "🍿", "😂", "👏", "✨"];

interface StickerState {
  ownerId: string;
  stickers: UserSticker[];
}

export function StickerTray({
  identity,
  onSendReaction,
  onSendSticker,
  onOpenAccountSwitch,
  onClose,
}: StickerTrayProps) {
  const [activeTab, setActiveTab] = useState<"mine" | "pack">("mine");
  const [stickerState, setStickerState] = useState<StickerState>({
    ownerId: "",
    stickers: [],
  });
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const loading = Boolean(
    isSignedIn && stickerState.ownerId !== identity.id
  );

  useEffect(() => {
    if (!isSignedIn || !identity.id.startsWith("acct_")) {
      return;
    }

    const targetOwnerId = identity.id;
    const controller = new AbortController();

    void fetch("/api/stickers", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { stickers: [] }))
      .then((data: { stickers?: UserSticker[] }) => {
        if (controller.signal.aborted) return;
        const owned = Array.isArray(data.stickers)
          ? data.stickers.filter(
              (s) => s.ownerId === targetOwnerId && targetOwnerId.startsWith("acct_")
            )
          : [];
        setStickerState({
          ownerId: targetOwnerId,
          stickers: owned,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setStickerState({
            ownerId: targetOwnerId,
            stickers: [],
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [isSignedIn, identity.id]);

  const handleGalleryUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = event.target.files?.[0];
    event.target.value = "";
    if (!rawFile || !isSignedIn || !identity.id.startsWith("acct_")) return;

    if (!rawFile.type.startsWith("image/")) {
      setError("Pick a PNG, WebP, JPG, or GIF image from your gallery.");
      return;
    }

    const targetOwnerId = identity.id;
    setError("");
    setUploading(true);

    try {
      const prepared = await prepareGalleryStickerFile(rawFile);
      const formData = new FormData();
      formData.append("file", prepared);
      formData.append(
        "label",
        rawFile.name.replace(/\.[^/.]+$/, "").slice(0, 32) || "Sticker"
      );

      const res = await fetch("/api/stickers/upload", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      const data = (await res.json()) as { sticker?: UserSticker; error?: string };
      const uploaded = data.sticker;
      if (!res.ok || !uploaded || uploaded.ownerId !== targetOwnerId) {
        setError(data.error || "Could not upload sticker.");
        return;
      }

      setStickerState((prev) => ({
        ownerId: targetOwnerId,
        stickers:
          prev.ownerId === targetOwnerId
            ? [uploaded, ...prev.stickers.filter((s) => s.ownerId === targetOwnerId)]
            : [uploaded],
      }));
      setActiveTab("mine");
    } catch {
      setError("Network error while uploading sticker.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteSticker = async (sticker: UserSticker) => {
    if (
      !isSignedIn ||
      !identity.id.startsWith("acct_") ||
      sticker.ownerId !== identity.id
    ) {
      return;
    }

    const targetOwnerId = identity.id;
    setDeletingId(sticker.id);
    setError("");
    try {
      const res = await fetch("/api/stickers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sticker.id }),
        cache: "no-store",
      });
      if (res.ok) {
        setStickerState((prev) => ({
          ownerId: prev.ownerId,
          stickers: prev.stickers.filter(
            (item) => !(item.id === sticker.id && item.ownerId === targetOwnerId)
          ),
        }));
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not remove sticker.");
      }
    } catch {
      setError("Network error while removing sticker.");
    } finally {
      setDeletingId(null);
    }
  };

  const visibleStickers =
    isSignedIn && stickerState.ownerId === identity.id
      ? stickerState.stickers.filter(
          (s) => s.ownerId === identity.id && identity.id.startsWith("acct_")
        )
      : [];

  return (
    <div className="liquid-glass-elevated animate-popover-in absolute bottom-full left-2 right-2 mb-2.5 origin-bottom rounded-[24px] p-3 sm:left-auto sm:right-6 sm:w-[360px]">
      {/* Quick floating reactions */}
      <div className="flex items-center justify-between gap-1 border-b border-white/[0.08] pb-2">
        <div className="flex items-center gap-1">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSendReaction(emoji);
                onClose();
              }}
              className="liquid-press flex h-8 w-8 items-center justify-center rounded-full text-lg hover:scale-115 hover:bg-white/[0.12]"
            >
              {emoji}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenAccountSwitch();
          }}
          title={`Signed in as ${identity.name} (${identity.id})`}
          className="liquid-glass-pill liquid-press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold text-[#E4E4E7] hover:text-white"
        >
          <UserCheck className="h-3 w-3 text-sky-400" aria-hidden="true" />
          <span className="max-w-[74px] truncate">{identity.name}</span>
        </button>
      </div>

      {/* Sticker source tabs */}
      <div className="liquid-glass-well mt-2 grid grid-cols-2 gap-1 rounded-2xl p-1">
        <button
          type="button"
          onClick={() => setActiveTab("mine")}
          className={cn(
            "liquid-press flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold",
            activeTab === "mine" ? "liquid-btn-primary" : "text-[#A1A1AA] hover:text-white"
          )}
        >
          <Sticker className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">My Stickers ({visibleStickers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("pack")}
          className={cn(
            "liquid-press flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold",
            activeTab === "pack" ? "liquid-btn-primary" : "text-[#A1A1AA] hover:text-white"
          )}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Imaginé Pack</span>
        </button>
      </div>

      {error && (
        <p className="mt-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-200">
          {error}
        </p>
      )}

      {activeTab === "mine" ? (
        <div className="mt-2.5 space-y-2">
          {!isSignedIn ? (
            <div className="liquid-glass-well flex h-32 flex-col items-center justify-center rounded-2xl px-4 text-center">
              <p className="text-xs font-medium text-white">
                Sign in with your account to use your private sticker vault.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAccountSwitch();
                }}
                className="liquid-btn-primary liquid-press mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                <span className="truncate">
                  Private Vault: <strong className="text-white">{identity.name}</strong>
                </span>
                <label
                  className={cn(
                    "liquid-glass-pill liquid-press inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white",
                    uploading ? "cursor-wait opacity-75" : "cursor-pointer hover:border-white/35"
                  )}
                >
                  {uploading ? (
                    <Loader2 className="h-3 w-3 animate-spin text-sky-400" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="h-3 w-3 text-sky-300" aria-hidden="true" />
                  )}
                  <span>{uploading ? "Uploading..." : "Add from Gallery"}</span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/gif,image/*"
                    disabled={uploading}
                    onChange={handleGalleryUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {loading ? (
                <div className="flex h-28 items-center justify-center text-xs text-[#A1A1AA]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                  Loading {identity.name}&apos;s stickers...
                </div>
              ) : visibleStickers.length === 0 ? (
                <div className="liquid-glass-well flex h-28 flex-col items-center justify-center rounded-2xl px-4 text-center">
                  <p className="text-xs font-medium text-white">
                    No personal stickers saved to {identity.name}&apos;s account yet.
                  </p>
                  <p className="mt-1 text-[11px] text-[#A1A1AA]">
                    Tap &ldquo;Add from Gallery&rdquo; above — only {identity.name} sees this library.
                  </p>
                </div>
              ) : (
                <div className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto pr-0.5">
                  {visibleStickers.map((stk) => (
                    <div
                      key={stk.id}
                      className="liquid-glass-well group relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl p-1"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSendSticker(stk.imageUrl, stk.label);
                          onClose();
                        }}
                        title={`Send "${stk.label}"`}
                        className="liquid-press flex h-full w-full items-center justify-center"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={stk.imageUrl}
                          alt={stk.label}
                          className="h-full w-full rounded-xl object-contain"
                        />
                      </button>

                      <button
                        type="button"
                        disabled={deletingId === stk.id}
                        onClick={() => void handleDeleteSticker(stk)}
                        aria-label={`Delete ${stk.label}`}
                        className="liquid-glass-pill absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full text-zinc-300 opacity-85 hover:text-rose-300 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        {deletingId === stk.id ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="mt-2.5 grid max-h-44 grid-cols-4 gap-2 overflow-y-auto pr-0.5">
          {BUILT_IN_STICKERS.map((stk) => (
            <button
              key={stk.id}
              type="button"
              onClick={() => {
                onSendSticker(stk.imageUrl, stk.label);
                onClose();
              }}
              title={stk.label}
              className="liquid-glass-well liquid-press flex aspect-square items-center justify-center rounded-2xl p-1 hover:border-white/30"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={stk.imageUrl}
                alt={stk.label}
                className="h-full w-full rounded-xl object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
