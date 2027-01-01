"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  LogIn,
  ArrowRight,
  X,
  Film,
  Heart,
  User,
  Radio,
  Loader2,
  Maximize2,
  PlaySquare,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { DEMO_MOVIES } from "@/lib/demo-data";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  subscribeTabIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";
import { createRoomOnServer, lookupActiveRoomOnServer } from "@/lib/rooms";
import { usePwaStatus } from "@/lib/pwa";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { showToast } from "@/lib/toast";
import { cn, isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import { AppFullscreenPrompt } from "@/components/pwa/AppFullscreenPrompt";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import type { DemoMovie } from "@/types";

type ActiveModal = "create" | "join" | null;
type StartingVideoMode = "preset" | "youtube" | "later";

const ROOM_NAME_SUGGESTIONS = [
  "Late Night Cinema",
  "Movie Night",
  "Cozy Premiere",
] as const;

function buildYouTubeInitialMovie(
  videoId: string,
  customTitle?: string
): DemoMovie {
  return {
    id: `yt-${videoId}`,
    title: customTitle?.trim() || `YouTube (${videoId})`,
    subtitle: "YouTube Synced Stream",
    genre: "YouTube",
    year: new Date().getFullYear(),
    durationSeconds: 0,
    posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
    accentColor: "#EF4444",
    synopsis: "Official YouTube IFrame Player playback.",
    sourceType: "youtube",
    streamUrl: `https://www.youtube.com/watch?v=${videoId}`,
    youtubeId: videoId,
  };
}

export function Hero() {
  const router = useRouter();
  const pwa = usePwaStatus();
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  const [modal, setModal] = useState<ActiveModal>(null);
  const pendingModalRef = useRef<ActiveModal>(null);
  const returnToModalOnDismissRef = useRef(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [fullscreenPromptOpen, setFullscreenPromptOpen] = useState(false);
  const [fullscreenBannerDismissed, setFullscreenBannerDismissed] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  const [roomName, setRoomName] = useState("");
  const [videoMode, setVideoMode] = useState<StartingVideoMode>("preset");
  const [selectedMovieId, setSelectedMovieId] = useState(DEMO_MOVIES[0].id);
  const [ytInput, setYtInput] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [createError, setCreateError] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);

  const isSignedIn =
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const parsedYouTubeId = useMemo(
    () => extractYouTubeVideoId(ytInput),
    [ytInput]
  );

  const openModal = (target: Exclude<ActiveModal, null>) => {
    setJoinError("");
    setCreateError("");
    if (!isSignedIn) {
      pendingModalRef.current = target;
      returnToModalOnDismissRef.current = false;
      setAuthModalOpen(true);
      return;
    }
    setModal(target);
  };

  const openAccountFromModal = (fromModal: Exclude<ActiveModal, null>) => {
    pendingModalRef.current = fromModal;
    returnToModalOnDismissRef.current = true;
    setModal(null);
    setAuthModalOpen(true);
  };

  // Support `/?action=create` deep links (e.g. from RoomNotFoundView "Create a Room")
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") !== "create") return;

    let cancelled = false;
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("action");
    window.history.replaceState(
      null,
      "",
      `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`
    );

    void syncAuthSession().then(() => {
      if (cancelled) return;
      const snap = getTabIdentitySnapshot();
      const signedIn =
        snap.isSignedIn &&
        snap.id !== "user-pending" &&
        snap.id.startsWith("acct_") &&
        snap.hasConfirmedName;
      setJoinError("");
      setCreateError("");
      if (signedIn) {
        setModal("create");
      } else {
        pendingModalRef.current = "create";
        returnToModalOnDismissRef.current = false;
        setAuthModalOpen(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingRoom) return;

    if (!isSignedIn) {
      pendingModalRef.current = "create";
      returnToModalOnDismissRef.current = false;
      setModal(null);
      setAuthModalOpen(true);
      return;
    }

    const trimmedRoomName = roomName.trim();
    if (trimmedRoomName.length < 2) {
      setCreateError("Enter a room name (at least 2 characters)");
      return;
    }

    let movieId = DEMO_MOVIES[0].id;
    let initialMovie: DemoMovie | undefined;

    if (videoMode === "youtube") {
      const videoId = extractYouTubeVideoId(ytInput);
      if (!videoId) {
        setCreateError("Paste a valid YouTube link or 11-character video ID.");
        return;
      }
      initialMovie = buildYouTubeInitialMovie(videoId, ytTitle);
      movieId = initialMovie.id;
    } else if (videoMode === "preset") {
      const preset =
        DEMO_MOVIES.find((m) => m.id === selectedMovieId) ?? DEMO_MOVIES[0];
      movieId = preset.id;
      initialMovie = preset;
    }

    void (async () => {
      setCreateError("");
      setCreatingRoom(true);
      const result = await createRoomOnServer({
        roomName: trimmedRoomName,
        movieId,
        initialMovie,
      });
      setCreatingRoom(false);

      if (result.error || !result.room) {
        if (result.status === 401) {
          pendingModalRef.current = "create";
          returnToModalOnDismissRef.current = false;
          setModal(null);
          setAuthModalOpen(true);
          return;
        }
        setCreateError(result.error || "Could not activate room.");
        return;
      }

      setModal(null);
      showToast(`Room ${result.room.roomCode} ready`, "success");
      router.push(
        videoMode === "later"
          ? `/room/${result.room.roomCode}?host=1&choose=1`
          : `/room/${result.room.roomCode}?host=1`
      );
    })();
  };

  const handleJoinSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (joiningRoom) return;

    if (!isSignedIn) {
      pendingModalRef.current = "join";
      returnToModalOnDismissRef.current = false;
      setModal(null);
      setAuthModalOpen(true);
      return;
    }

    void (async () => {
      const cleaned = normalizeRoomCodeInput(joinCode);
      if (!cleaned) {
        setJoinError("Enter the room ID generated by your host (e.g. WT-ABCD).");
        return;
      }
      if (!isValidRoomCode(cleaned)) {
        setJoinError("Enter a valid generated room ID (e.g. WT-ABCD).");
        return;
      }

      setJoinError("");
      setJoiningRoom(true);
      const check = await lookupActiveRoomOnServer(cleaned);
      setJoiningRoom(false);

      if (!check.exists || !check.room) {
        setJoinError(
          check.error ||
            `No active room found for "${cleaned}". Create a room first before joining.`
        );
        return;
      }

      setModal(null);
      router.push(`/room/${check.room.roomCode}?host=0`);
    })();
  };

  return (
    <section className="relative w-full max-w-full overflow-x-clip px-4 pb-10 pt-5 sm:px-5 lg:px-6 sm:pb-14 sm:pt-10">
      <div className="relative mx-auto w-full min-w-0 max-w-2xl md:max-w-3xl lg:max-w-4xl animate-fade-up">
        {/* Dedication badge */}
        <div className="liquid-glass-pill relative inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-100">
          <Heart className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
          <span className="truncate">Made with the love of Kalpana</span>
        </div>

        {/* Display headline */}
        <h1 className="mt-4 text-[1.95rem] font-bold leading-[1.08] tracking-tight text-white xs:text-[2.05rem] sm:text-5xl lg:text-[3.35rem]">
          Your friends. Your movie{" "}
          <span className="bg-gradient-to-r from-[#FFFFFF] via-slate-200 to-slate-400 bg-clip-text text-transparent">
            night.
          </span>
        </h1>

        {/* Centerpiece Live Watch Party Theater Visual Card */}
        <button
          type="button"
          onClick={() => openModal("create")}
          aria-label="Live Watch Party theater preview — tap to start a room"
          className="liquid-glass group relative mt-5 block aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-[26px] border border-white/[0.16] bg-[radial-gradient(circle_at_50%_18%,rgba(56,189,248,0.22),transparent_60%),linear-gradient(160deg,#111827_0%,#0B101D_55%,#07090F_100%)] text-left shadow-[0_24px_64px_rgba(0,0,0,0.68),0_0_48px_rgba(99,102,241,0.14)] transition-transform duration-300 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 sm:mt-6 sm:rounded-[30px]"
        >
          {!heroImageFailed ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="https://yzjmmnrtjzvrdrrmgbmf.supabase.co/storage/v1/object/public/room-videos/assets/hero-theater-v1.jpg"
              alt="Midnight theater watching an aurora mountain sky together"
              onError={() => setHeroImageFailed(true)}
              className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.2),transparent_55%),radial-gradient(circle_at_75%_75%,rgba(168,85,247,0.16),transparent_55%)]"
            >
              <span className="liquid-glass-slot flex h-14 w-14 items-center justify-center rounded-2xl text-sky-300">
                <Film className="h-7 w-7" />
              </span>
              <span className="text-xs font-medium text-zinc-300">
                Tap to open a private room
              </span>
            </span>
          )}

          {/* Subtle ambient vignette so overlaid glass badges read effortlessly */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07090F]/75 via-transparent to-[#07090F]/35"
          />

          {/* Top-left Live Watch Party pill */}
          <span className="liquid-glass-pill absolute left-3 top-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white sm:left-4 sm:top-4 sm:text-xs">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
            </span>
            <span>Live Watch Party</span>
          </span>

          {/* Floating reaction accents around the screen */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-[20%] top-[16%] flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0B0E17]/80 text-base shadow-lg sm:h-9 sm:w-9 sm:text-lg"
          >
            🍿
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-[10%] top-[10%] text-sm drop-shadow-[0_0_8px_rgba(244,63,94,0.6)] sm:text-base"
          >
            ❤️
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[12%] top-[53%] text-sm drop-shadow-[0_0_8px_rgba(244,63,94,0.6)] sm:text-base"
          >
            ❤️
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[22%] left-[58%] text-sm drop-shadow-[0_0_10px_rgba(250,204,21,0.75)] sm:text-base"
          >
            ⭐
          </span>

          {/* Floating left viewer pill (displays signed-in user or live host badge) */}
          <span className="pointer-events-none absolute left-[12%] top-[34%] flex items-center gap-1.5 rounded-full border border-white/20 bg-[#0B0E17]/85 py-1 pl-1 pr-2.5 shadow-lg sm:left-[16%]">
            {isSignedIn ? (
              <UserAvatar
                avatarUrl={identity.avatarUrl}
                initials={identity.initials}
                avatarColor={identity.avatarColor}
                alt={identity.name}
                className="h-5 w-5 text-[8px] ring-1 ring-white/30"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 text-[9px] font-bold text-white ring-1 ring-white/30">
                ★
              </span>
            )}
            <span className="max-w-[92px] truncate text-[10px] font-medium text-white sm:text-[11px]">
              {isSignedIn ? identity.name : "Host Sync"}
            </span>
          </span>

          {/* Floating right viewer pill */}
          <span className="pointer-events-none absolute bottom-[25%] right-[10%] flex items-center gap-1.5 rounded-full border border-white/20 bg-[#0B0E17]/85 py-1 pl-1 pr-2.5 shadow-lg sm:right-[13%]">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-rose-500 text-[9px] font-bold text-white ring-1 ring-white/30">
              <Radio className="h-2.5 w-2.5" aria-hidden="true" />
            </span>
            <span className="text-[10px] font-medium text-white sm:text-[11px]">
              Voice Room
            </span>
          </span>
        </button>

        {/* Create / Join Stacked Pill CTAs */}
        <div className="mt-5 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => openModal("create")}
            className="liquid-btn-primary liquid-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-base font-semibold sm:flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07090F]"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            Create Room
          </button>

          <button
            type="button"
            onClick={() => openModal("join")}
            className="liquid-glass-pill liquid-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-base font-semibold text-white hover:border-white/30 hover:bg-white/[0.12] sm:flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <LogIn className="h-5 w-5 text-zinc-200" aria-hidden="true" />
            Join Room
          </button>
        </div>

        {/* Slim Fullscreen App / Zero-Browser-Bars Banner Pill */}
        {!pwa.isStandalone && !fullscreenBannerDismissed && (
          <div className="liquid-glass-well mt-3 flex w-full min-w-0 items-center justify-between gap-2 rounded-2xl border border-white/[0.1] px-3 py-1 sm:rounded-full sm:px-4">
            <button
              type="button"
              onClick={() => setFullscreenPromptOpen(true)}
              className="liquid-press group flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 text-left text-xs leading-snug text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <Maximize2
                className="h-3.5 w-3.5 shrink-0 text-sky-300 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
              <span className="min-w-0">
                Want zero browser bars?{" "}
                <span className="font-semibold text-white group-hover:text-sky-200">
                  Use Imaginé as a Fullscreen App →
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFullscreenBannerDismissed(true)}
              aria-label="Dismiss fullscreen app tip"
              className="liquid-press -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Email + Password Auth Modal when user interacts while signed out */}
      <AccountLoginModal
        isOpen={authModalOpen}
        identity={identity}
        onClose={() => {
          setAuthModalOpen(false);
          const returnModal = pendingModalRef.current;
          const shouldReturnOnDismiss = returnToModalOnDismissRef.current;
          pendingModalRef.current = null;
          returnToModalOnDismissRef.current = false;

          if (shouldReturnOnDismiss && returnModal) {
            const snap = getTabIdentitySnapshot();
            const signedInNow =
              snap.isSignedIn &&
              snap.id !== "user-pending" &&
              snap.id.startsWith("acct_") &&
              snap.hasConfirmedName;
            if (signedInNow) {
              setJoinError("");
              setCreateError("");
              setModal(returnModal);
            }
          }
        }}
        onAuthSuccess={() => {
          const nextModal = pendingModalRef.current;
          pendingModalRef.current = null;
          returnToModalOnDismissRef.current = false;
          if (nextModal) {
            setJoinError("");
            setCreateError("");
            setModal(nextModal);
          }
        }}
      />

      <AppFullscreenPrompt
        isOpen={fullscreenPromptOpen}
        onClose={() => setFullscreenPromptOpen(false)}
      />

      {/* Create Room Liquid Glass Sheet / Modal */}
      <GlassSheetModal
        isOpen={modal === "create"}
        onClose={() => setModal(null)}
        labelledBy="create-room-title"
        maxWidthClassName="max-w-md"
        dismissDisabled={creatingRoom}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="create-room-title" className="text-lg font-semibold text-white">
              Create Private Room
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Generates and activates a unique room ID so friends can join.
            </p>
          </div>
          <button
            type="button"
            disabled={creatingRoom}
            onClick={() => setModal(null)}
            aria-label="Close modal"
            className="liquid-glass-pill liquid-press -mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
          <div className="liquid-glass-well flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                avatarUrl={identity.avatarUrl}
                initials={identity.initials}
                avatarColor={identity.avatarColor}
                alt={identity.name}
                className="h-8 w-8 text-[10px] ring-1 ring-white/25"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{identity.name}</p>
                <p className="truncate text-[10px] text-[#A1A1AA]">{identity.email}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={creatingRoom}
              onClick={() => openAccountFromModal("create")}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Account
            </button>
          </div>

          <div>
            <label
              htmlFor="room-name-input"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Room Name
            </label>
            <input
              id="room-name-input"
              type="text"
              maxLength={40}
              value={roomName}
              onChange={(e) => {
                setRoomName(e.target.value);
                if (createError) setCreateError("");
              }}
              placeholder="e.g. Late Night Cinema"
              className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ROOM_NAME_SUGGESTIONS.map((suggestion) => {
                const selected = roomName.trim() === suggestion;
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setRoomName(suggestion);
                      if (createError) setCreateError("");
                    }}
                    className={cn(
                      "liquid-press inline-flex min-h-[44px] items-center rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                      selected
                        ? "liquid-glass-pill border-sky-400/50 text-sky-200"
                        : "liquid-glass-well border-white/10 text-[#D4D4D8] hover:border-white/25 hover:text-white"
                    )}
                  >
                    {suggestion}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#A1A1AA]">
              Starting Video
            </span>

            <div
              role="tablist"
              aria-label="Starting video source"
              className="liquid-glass-well mt-1.5 flex flex-wrap gap-1 rounded-2xl p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "preset"}
                onClick={() => {
                  setVideoMode("preset");
                  if (createError) setCreateError("");
                }}
                className={cn(
                  "liquid-press flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  videoMode === "preset"
                    ? "liquid-btn-primary text-[#07090F]"
                    : "text-[#A1A1AA] hover:text-white"
                )}
              >
                <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Presets
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "youtube"}
                onClick={() => {
                  setVideoMode("youtube");
                  if (createError) setCreateError("");
                }}
                className={cn(
                  "liquid-press flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  videoMode === "youtube"
                    ? "liquid-btn-primary text-[#07090F]"
                    : "text-[#A1A1AA] hover:text-white"
                )}
              >
                <PlaySquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                YouTube Link
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={videoMode === "later"}
                onClick={() => {
                  setVideoMode("later");
                  if (createError) setCreateError("");
                }}
                className={cn(
                  "liquid-press flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  videoMode === "later"
                    ? "liquid-btn-primary text-[#07090F]"
                    : "text-[#A1A1AA] hover:text-white"
                )}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Choose inside room
              </button>
            </div>

            {videoMode === "preset" && (
              <div className="mt-2.5 space-y-2">
                {DEMO_MOVIES.map((movie) => {
                  const active = selectedMovieId === movie.id;
                  return (
                    <button
                      key={movie.id}
                      type="button"
                      onClick={() => setSelectedMovieId(movie.id)}
                      className={`liquid-press flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                        active
                          ? "liquid-glass-pill border-white/40 text-white"
                          : "liquid-glass-well text-[#A1A1AA] hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Film className="h-4 w-4 shrink-0 text-zinc-300" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-white">
                            {movie.title}
                          </span>
                          <span className="block truncate text-xs text-[#A1A1AA]">
                            {movie.genre}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium text-sky-400">
                        {active ? "Selected" : "Choose"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {videoMode === "youtube" && (
              <div className="liquid-glass-well mt-2.5 space-y-2.5 rounded-2xl p-3">
                <div>
                  <label
                    htmlFor="create-youtube-url-input"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    YouTube URL or Video ID
                  </label>
                  <input
                    id="create-youtube-url-input"
                    type="text"
                    value={ytInput}
                    onChange={(e) => {
                      setYtInput(e.target.value);
                      if (createError) setCreateError("");
                    }}
                    placeholder="https://youtube.com/watch?v=... or 11-char ID"
                    className="liquid-glass mt-1 min-h-[46px] w-full rounded-xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="create-youtube-title-input"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    Title (optional)
                  </label>
                  <input
                    id="create-youtube-title-input"
                    type="text"
                    maxLength={80}
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    placeholder="e.g. Trailer Night"
                    className="liquid-glass mt-1 min-h-[46px] w-full rounded-xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none"
                  />
                </div>

                {ytInput.trim() && (
                  <p
                    className={cn(
                      "flex items-center gap-1.5 text-xs",
                      parsedYouTubeId ? "text-emerald-300" : "text-amber-300"
                    )}
                  >
                    {parsedYouTubeId ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Synced YouTube ID ready: {parsedYouTubeId}</span>
                      </>
                    ) : (
                      <span>Enter a full YouTube link or 11-character video ID.</span>
                    )}
                  </p>
                )}
              </div>
            )}

            {videoMode === "later" && (
              <div className="liquid-glass-well mt-2.5 rounded-2xl p-3.5 text-xs leading-relaxed text-[#D4D4D8]">
                <p className="font-semibold text-white">Pick your film once inside</p>
                <p className="mt-1 text-[#A1A1AA]">
                  Your room opens immediately so you can choose from the library, Cinema,
                  YouTube, direct URL, or upload your own video while friends join.
                </p>
              </div>
            )}
          </div>

          {createError && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
            >
              {createError}
            </p>
          )}

          <button
            type="submit"
            disabled={creatingRoom}
            className="liquid-btn-primary liquid-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-base font-semibold disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            {creatingRoom ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Activating Room...
              </>
            ) : (
              <>
                Open Imaginé Room
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </GlassSheetModal>

      {/* Join Room Liquid Glass Sheet / Modal */}
      <GlassSheetModal
        isOpen={modal === "join"}
        onClose={() => setModal(null)}
        labelledBy="join-room-title"
        maxWidthClassName="max-w-md"
        dismissDisabled={joiningRoom}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="join-room-title" className="text-lg font-semibold text-white">
              Join a Room
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Only active room codes created by a host can be joined.
            </p>
          </div>
          <button
            type="button"
            disabled={joiningRoom}
            onClick={() => setModal(null)}
            aria-label="Close modal"
            className="liquid-glass-pill liquid-press -mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleJoinSubmit} className="mt-4 space-y-4">
          <div className="liquid-glass-well flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                avatarUrl={identity.avatarUrl}
                initials={identity.initials}
                avatarColor={identity.avatarColor}
                alt={identity.name}
                className="h-8 w-8 text-[10px] ring-1 ring-white/25"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{identity.name}</p>
                <p className="truncate text-[10px] text-[#A1A1AA]">{identity.email}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={joiningRoom}
              onClick={() => openAccountFromModal("join")}
              className="liquid-glass-pill liquid-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Account
            </button>
          </div>

          <div>
            <label
              htmlFor="room-code-input"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Room Code or Invite Link
            </label>
            <input
              id="room-code-input"
              type="text"
              maxLength={200}
              value={joinCode}
              onChange={(e) => {
                const raw = e.target.value;
                const pathMatch = raw.match(/\/room\/([a-zA-Z0-9-]+)/i);
                const extracted = pathMatch ? pathMatch[1] : raw;
                setJoinCode(extracted.toUpperCase());
                if (joinError) setJoinError("");
              }}
              placeholder="Enter generated code (e.g. WT-7K2M)"
              className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl px-3.5 font-mono text-base uppercase tracking-wider text-white placeholder:text-[#A1A1AA]/55 focus:border-white/35 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
            {joinError && (
              <p className="mt-1.5 text-xs text-rose-400" role="alert">
                {joinError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={joiningRoom}
            className="liquid-btn-primary liquid-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-base font-semibold disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            {joiningRoom ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Verifying Room...
              </>
            ) : (
              <>
                Join Imaginé Room
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </GlassSheetModal>
    </section>
  );
}
