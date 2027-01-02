"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Film,
  Flame,
  Loader2,
  LogIn,
  Play,
  PlaySquare,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { DEMO_MOVIES } from "@/lib/demo-data";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  subscribeTabIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";
import { createRoomOnServer, lookupActiveRoomOnServer } from "@/lib/rooms";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { showToast } from "@/lib/toast";
import { cn, isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";
import type { VidSrcSearchItem } from "@/lib/vidsrc";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import type { DemoMovie } from "@/types";

export interface HeroProps {
  trending?: VidSrcSearchItem[];
  trendingLoading?: boolean;
  onOpenCreateRoom?: (mode?: "preset" | "youtube", preloadedMovie?: DemoMovie) => void;
  onOpenJoinRoom?: () => void;
  onNavigateTab?: (tab: "home" | "discover" | "rooms" | "settings") => void;
  onWatchTrendingItem?: (item: VidSrcSearchItem) => void;
}

type ActiveModal = "create" | "join" | null;
type StartingVideoMode = "preset" | "youtube" | "later";

const ROOM_NAME_SUGGESTIONS = [
  "Late Night Cinema",
  "Movie Night",
  "Cozy Premiere",
] as const;

const SKELETON_SLOTS = [0, 1, 2, 3, 4] as const;

type BentoActionId = "movies" | "youtube" | "voice" | "chat";

const BENTO_ACTIONS: ReadonlyArray<{
  id: BentoActionId;
  image: string;
  imageAlt: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: "movies",
    image: "/art/art-clapper.jpg",
    imageAlt: "3D obsidian clapperboard with glowing icy-cyan play button",
    title: "Watch Movies Together",
    subtitle: "Your favourite movies, with your people.",
  },
  {
    id: "youtube",
    image: "/art/art-youtube.jpg",
    imageAlt: "3D glass YouTube play badge",
    title: "Watch YouTube Together",
    subtitle: "Any video, any vibe.",
  },
  {
    id: "voice",
    image: "/art/art-mic.jpg",
    imageAlt: "3D studio condenser microphone with cyan ring",
    title: "Talk with Friends",
    subtitle: "Voice chat while watching.",
  },
  {
    id: "chat",
    image: "/art/art-emoji.jpg",
    imageAlt: "3D translucent glass smiling reaction emoji",
    title: "Chat & React",
    subtitle: "Send messages, react with emojis.",
  },
];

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
    posterGradient: "from-[#1E293B] via-[#0F172A] to-[#07090F]",
    accentColor: "#38BDF8",
    synopsis: "Official YouTube IFrame Player playback.",
    sourceType: "youtube",
    streamUrl: `https://www.youtube.com/watch?v=${videoId}`,
    youtubeId: videoId,
  };
}

function getBadgeLabel(item: VidSrcSearchItem): string {
  const raw = item.quality?.trim().toUpperCase() || "";
  if (raw.includes("4K") || raw.includes("2160")) return "4K";
  if (raw.includes("HD") || raw.includes("1080") || raw.includes("720")) return "HD";
  if (item.mediaType === "tv") return "TV";
  return "HD";
}

export function Hero({
  trending = [],
  trendingLoading = false,
  onOpenCreateRoom,
  onOpenJoinRoom,
  onNavigateTab,
  onWatchTrendingItem,
}: HeroProps = {}) {
  const router = useRouter();
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  // Fallback local modal state when parent HomeShell callbacks are not supplied
  const [modal, setModal] = useState<ActiveModal>(null);
  const pendingModalRef = useRef<ActiveModal>(null);
  const returnToModalOnDismissRef = useRef(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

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

  const [failedPosters, setFailedPosters] = useState<Record<string, boolean>>({});

  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const parsedYouTubeId = useMemo(
    () => extractYouTubeVideoId(ytInput),
    [ytInput]
  );

  const openFallbackModal = (
    target: Exclude<ActiveModal, null>,
    presetMode?: "preset" | "youtube"
  ) => {
    setJoinError("");
    setCreateError("");
    if (presetMode) {
      setVideoMode(presetMode);
    }
    if (!isSignedIn) {
      pendingModalRef.current = target;
      returnToModalOnDismissRef.current = false;
      setAuthModalOpen(true);
      return;
    }
    setModal(target);
  };

  const handleCreateAction = (mode: "preset" | "youtube" = "preset") => {
    if (onOpenCreateRoom) {
      onOpenCreateRoom(mode);
      return;
    }
    openFallbackModal("create", mode);
  };

  const handleJoinAction = () => {
    if (onOpenJoinRoom) {
      onOpenJoinRoom();
      return;
    }
    openFallbackModal("join");
  };

  const openAccountFromModal = (fromModal: Exclude<ActiveModal, null>) => {
    pendingModalRef.current = fromModal;
    returnToModalOnDismissRef.current = true;
    setModal(null);
    setAuthModalOpen(true);
  };

  // Support `/?action=create` deep links when rendered standalone
  useEffect(() => {
    if (onOpenCreateRoom) return;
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
  }, [onOpenCreateRoom]);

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

  const handleBentoAction = (id: BentoActionId) => {
    if (id === "movies") {
      if (onNavigateTab) {
        onNavigateTab("discover");
      } else {
        handleCreateAction("preset");
      }
      return;
    }
    if (id === "youtube") {
      handleCreateAction("youtube");
      return;
    }
    if (id === "voice") {
      handleCreateAction("preset");
      return;
    }
    if (onNavigateTab) {
      onNavigateTab("rooms");
    } else {
      handleJoinAction();
    }
  };

  return (
    <section className="relative w-full max-w-full overflow-x-clip px-3.5 pb-8 pt-3 sm:px-5 sm:pb-12 sm:pt-5 lg:px-6">
      <div className="mx-auto w-full min-w-0 max-w-4xl space-y-4 sm:space-y-5 animate-fade-up">
        {/* Hero Visual Stage */}
        <div className="relative overflow-hidden rounded-[26px] border border-white/[0.1] bg-[#07090F] shadow-[0_24px_60px_rgba(0,0,0,0.62)] sm:rounded-[30px]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/art/hero-movie-night.jpg"
              alt=""
              className="h-full w-full object-cover object-[78%_48%] opacity-90 sm:object-[82%_45%]"
            />
            {/* Smooth obsidian left scrim keeping headline razor-sharp */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(90deg, #07090F 0%, rgba(7,9,15,0.94) 33%, rgba(7,9,15,0.5) 60%, rgba(7,9,15,0.12) 100%)",
              }}
            />
            {/* Smooth bottom & top obsidian blend into page background */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(7,9,15,0.4) 0%, rgba(7,9,15,0.06) 36%, rgba(7,9,15,0.58) 78%, #07090F 100%)",
              }}
            />
            {/* Subtle icy-cyan ambient rim highlight */}
            <div
              className="absolute -right-12 top-0 h-56 w-56 rounded-full"
              style={{
                background:
                  "radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(56,189,248,0) 70%)",
              }}
            />
          </div>

          <div className="relative z-10 flex min-h-[222px] flex-col justify-end px-4 pb-5 pt-16 xs:min-h-[242px] xs:px-5 sm:min-h-[300px] sm:justify-center sm:px-8 sm:py-10 lg:min-h-[330px] lg:px-10">
            <h1 className="max-w-[260px] text-[1.82rem] font-bold leading-[1.06] tracking-tight text-white xs:max-w-[300px] xs:text-[2.1rem] sm:max-w-lg sm:text-[2.85rem] lg:text-[3.35rem]">
              <span className="block">Your friends.</span>
              <span className="block">
                Your{" "}
                <span className="text-sky-300 drop-shadow-[0_0_24px_rgba(56,189,248,0.45)]">
                  movie night.
                </span>
              </span>
            </h1>

            <p className="mt-2.5 max-w-[240px] text-[13px] leading-relaxed text-[#A1A1AA] xs:max-w-[260px] sm:mt-3.5 sm:max-w-md sm:text-base">
              Watch together, talk, and make every moment special.
            </p>
          </div>
        </div>

        {/* Equal Side-by-Side Primary CTAs */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => handleCreateAction("preset")}
            className="liquid-press inline-flex min-h-[48px] w-full min-w-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-white to-slate-200 px-2.5 py-2.5 text-[12.5px] font-semibold text-[#07090F] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_10px_28px_rgba(255,255,255,0.14),0_4px_12px_rgba(0,0,0,0.45)] transition-colors hover:from-white hover:to-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 xs:gap-2 xs:px-4 xs:text-sm sm:min-h-[52px] sm:text-[15px]"
          >
            <Play className="h-3.5 w-3.5 shrink-0 fill-[#07090F] xs:h-4 xs:w-4" aria-hidden="true" />
            <span className="truncate whitespace-nowrap">Create a Room</span>
          </button>

          <button
            type="button"
            onClick={handleJoinAction}
            className="liquid-glass-pill liquid-press inline-flex min-h-[48px] w-full min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-2.5 text-[12.5px] font-semibold text-white hover:border-sky-400/40 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 xs:gap-2 xs:px-4 xs:text-sm sm:min-h-[52px] sm:text-[15px]"
          >
            <LogIn className="h-3.5 w-3.5 shrink-0 text-sky-300 xs:h-4 xs:w-4" aria-hidden="true" />
            <span className="truncate whitespace-nowrap">Join a Room</span>
          </button>
        </div>

        {/* 2x2 Bento Action Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
          {BENTO_ACTIONS.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => handleBentoAction(action.id)}
              className="liquid-glass liquid-press group relative flex min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-[20px] border border-white/[0.12] bg-[#0D1322]/75 p-3 text-left transition-colors hover:border-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 xs:p-3.5 sm:flex-row sm:items-center sm:gap-3.5 sm:rounded-[22px] sm:p-4"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                style={{
                  background:
                    "radial-gradient(circle at 90% 10%, rgba(56,189,248,0.12) 0%, rgba(56,189,248,0) 65%)",
                }}
              />

              <div className="relative z-10 flex w-full items-start justify-between gap-2 sm:w-auto sm:items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={action.image}
                  alt={action.imageAlt}
                  className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/15 shadow-[0_6px_16px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-105 sm:h-12 sm:w-12"
                />

                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[#94A3B8] transition-colors group-hover:border-sky-400/35 group-hover:text-sky-300 sm:hidden"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="relative z-10 min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-tight text-white xs:text-[13.5px] sm:text-sm">
                  {action.title}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#A1A1AA] sm:line-clamp-1 sm:text-xs">
                  {action.subtitle}
                </p>
              </div>

              <span
                aria-hidden="true"
                className="relative z-10 hidden h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[#94A3B8] transition-all group-hover:translate-x-0.5 group-hover:border-sky-400/35 group-hover:text-sky-300 sm:flex"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          ))}
        </div>

        {/* Trending Together Strip */}
        <div className="pt-1">
          <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold tracking-tight text-white sm:text-lg">
              <Flame className="h-4 w-4 shrink-0 text-sky-400 sm:h-5 sm:w-5" aria-hidden="true" />
              <span>Trending Together</span>
            </h2>

            <button
              type="button"
              onClick={() => {
                if (onNavigateTab) {
                  onNavigateTab("discover");
                } else {
                  handleCreateAction("preset");
                }
              }}
              className="liquid-press inline-flex min-h-[34px] items-center gap-0.5 rounded-full px-2.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 sm:text-[13px]"
            >
              <span>See all</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {trendingLoading && trending.length === 0 ? (
            <div
              aria-label="Loading trending movies"
              className="no-scrollbar -mx-3.5 flex gap-3 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0"
            >
              {SKELETON_SLOTS.map((slot) => (
                <div
                  key={slot}
                  className="aspect-[2/3] w-[112px] shrink-0 animate-pulse rounded-2xl border border-white/[0.08] bg-[#0D1322] p-2.5 flex flex-col justify-end xs:w-[122px] sm:w-[144px]"
                >
                  <div className="h-2.5 w-4/5 rounded-full bg-white/10" />
                  <div className="mt-1.5 h-2 w-1/3 rounded-full bg-white/[0.07]" />
                </div>
              ))}
            </div>
          ) : trending.length > 0 ? (
            <div className="no-scrollbar -mx-3.5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0">
              {trending.map((item) => {
                const key = `${item.mediaType}-${item.id}`;
                const showPoster = Boolean(item.poster) && !failedPosters[key];
                const badgeLabel = getBadgeLabel(item);

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (onWatchTrendingItem) {
                        onWatchTrendingItem(item);
                      } else if (onNavigateTab) {
                        onNavigateTab("discover");
                      } else {
                        handleCreateAction("preset");
                      }
                    }}
                    className="liquid-press group relative aspect-[2/3] w-[112px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/[0.14] bg-[#0D1322] text-left shadow-[0_12px_28px_rgba(0,0,0,0.48)] transition-colors hover:border-sky-400/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 xs:w-[122px] sm:w-[144px]"
                  >
                    {showPoster ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.poster}
                        alt={item.title}
                        loading="lazy"
                        onError={() =>
                          setFailedPosters((prev) => ({ ...prev, [key]: true }))
                        }
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#0D1322] text-[#94A3B8]">
                        <Film className="h-6 w-6 text-sky-400/70" aria-hidden="true" />
                      </span>
                    )}

                    {/* Top-right HD / 4K / TV pill */}
                    <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-[#07090F]/75 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-sky-300 backdrop-blur-md">
                      {badgeLabel}
                    </span>

                    {/* Obsidian bottom scrim for legible title + year */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#07090F] via-[#07090F]/70 to-transparent"
                    />

                    <span className="absolute inset-x-0 bottom-0 p-2.5">
                      <span className="line-clamp-2 block text-[11.5px] font-semibold leading-tight text-white sm:text-xs">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-[10px] font-medium text-[#A1A1AA]">
                        {item.year || (item.mediaType === "tv" ? "Series" : "Movie")}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (onNavigateTab) {
                  onNavigateTab("discover");
                } else {
                  handleCreateAction("preset");
                }
              }}
              className="liquid-glass liquid-press flex w-full items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0D1322]/75 px-4 py-3.5 text-left hover:border-sky-400/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10 text-sky-300">
                  <Film className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">
                    Explore movies &amp; shows to watch together
                  </span>
                  <span className="block truncate text-xs text-[#A1A1AA]">
                    Browse Discover and launch a synced watch room in one tap.
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Bottom Promo Glass Banner */}
        <button
          type="button"
          onClick={() => handleCreateAction("preset")}
          className="liquid-glass liquid-press group relative flex w-full items-center gap-3.5 overflow-hidden rounded-[22px] border border-sky-400/20 bg-[#0D1322]/85 p-4 text-left transition-colors hover:border-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 sm:gap-4 sm:p-5"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 86% 96%, rgba(56,189,248,0.18) 0%, rgba(56,189,248,0) 62%)",
            }}
          />

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/art/art-clapper.jpg"
            alt=""
            aria-hidden="true"
            className="relative z-10 h-14 w-14 shrink-0 -rotate-6 rounded-2xl object-cover ring-1 ring-white/15 shadow-[0_10px_24px_rgba(0,0,0,0.55)] transition-transform duration-300 group-hover:rotate-0 group-hover:scale-105 sm:h-16 sm:w-16"
          />

          <div className="relative z-10 min-w-0 flex-1">
            <p className="text-sm font-bold leading-snug text-white sm:text-base">
              Good movies. Great company. Unforgettable nights.
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA] sm:text-[13px]">
              Create your room and invite your friends.
            </p>
          </div>

          <span
            aria-hidden="true"
            className="relative z-10 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-400/25 bg-sky-400/10 text-sky-300 transition-transform group-hover:translate-x-0.5 xs:flex"
          >
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      </div>

      {/* Standalone fallback auth + room modals when parent callbacks are omitted */}
      {(!onOpenCreateRoom || !onOpenJoinRoom) && (
        <>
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
                              ? "liquid-glass-pill border-sky-400/45 text-white"
                              : "liquid-glass-well text-[#A1A1AA] hover:border-white/25 hover:text-white"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Film className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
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
        </>
      )}
    </section>
  );
}
