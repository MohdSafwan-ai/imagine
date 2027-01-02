"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Film,
  Heart,
  Loader2,
  PlaySquare,
  Sparkles,
  Tv,
  User,
  X,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Hero } from "@/components/landing/Hero";
import { Features } from "@/components/landing/Features";
import { DiscoverView } from "@/components/landing/DiscoverView";
import { RoomsView } from "@/components/landing/RoomsView";
import { SettingsView } from "@/components/landing/SettingsView";
import { BottomNav, type HomeTab } from "@/components/landing/BottomNav";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import { UserAvatar } from "@/components/layout/UserAvatar";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import { DEMO_MOVIES } from "@/lib/demo-data";
import {
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  subscribeTabIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";
import { createRoomOnServer, lookupActiveRoomOnServer } from "@/lib/rooms";
import { buildCinemaEmbedUrl, type VidSrcSearchItem } from "@/lib/vidsrc";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { showToast } from "@/lib/toast";
import { cn, isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";
import type { DemoMovie } from "@/types";

type ActiveModal = "create" | "join" | null;
type StartingVideoMode = "preset" | "youtube" | "trending" | "later";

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
    posterGradient: "from-[#0D1322] via-[#0B1120] to-[#07090F]",
    accentColor: "#38BDF8",
    synopsis: "Official YouTube IFrame Player playback.",
    sourceType: "youtube",
    streamUrl: `https://www.youtube.com/watch?v=${videoId}`,
    youtubeId: videoId,
  };
}

function buildTrendingInitialMovie(item: VidSrcSearchItem): DemoMovie {
  const built = buildCinemaEmbedUrl({
    provider: "cinesrc",
    mediaType: item.mediaType,
    id: item.id,
    tmdbId: item.tmdbId,
    imdbId: item.imdbId,
  });

  return {
    id: `vidsrc-${item.mediaType}-${item.id}`,
    title: item.title,
    subtitle: `${item.mediaType === "tv" ? "Series" : "Movie"}${item.year ? ` • ${item.year}` : ""}${item.quality ? ` • ${item.quality}` : ""}`,
    genre: item.mediaType === "tv" ? "Cinema Series" : "Cinema Movie",
    year: Number(item.year) || new Date().getFullYear(),
    durationSeconds: 0,
    posterGradient: "from-[#0D1322] via-[#0B1120] to-[#07090F]",
    accentColor: "#38BDF8",
    synopsis: item.cast ? `Starring ${item.cast}` : "Synced Cinema playback via Imaginé.",
    sourceType: "vidsrc",
    streamUrl: item.embedUrl || built.embedUrl,
    vidsrcMeta: {
      mediaType: item.mediaType,
      id: item.id,
      imdbId: item.imdbId,
      tmdbId: item.tmdbId,
      provider: "cinesrc",
    },
  };
}

export function HomeShell() {
  const router = useRouter();
  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  const isSignedIn =
    identity.isSignedIn &&
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const [activeTab, setActiveTab] = useState<HomeTab>("home");
  const [trending, setTrending] = useState<VidSrcSearchItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingNonce, setTrendingNonce] = useState(0);

  // Modals state
  const [modal, setModal] = useState<ActiveModal>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"switch" | "edit">("switch");
  const [storyOpen, setStoryOpen] = useState(false);

  const pendingActionRef = useRef<(() => void) | null>(null);
  const pendingModalReturnRef = useRef<ActiveModal>(null);

  // Create room form state
  const [roomName, setRoomName] = useState("");
  const [videoMode, setVideoMode] = useState<StartingVideoMode>("preset");
  const [selectedMovieId, setSelectedMovieId] = useState(DEMO_MOVIES[0].id);
  const [preloadedMovie, setPreloadedMovie] = useState<DemoMovie | null>(null);
  const [ytInput, setYtInput] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [createError, setCreateError] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Join room form state
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);

  const parsedYouTubeId = useMemo(
    () => extractYouTubeVideoId(ytInput),
    [ytInput]
  );

  // Sync auth session once on mount
  useEffect(() => {
    let cancelled = false;
    void syncAuthSession().then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch /api/vidsrc?mode=trending once on mount (or when manually refreshed)
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadTrending() {
      setTrendingLoading(true);
      try {
        const res = await fetch("/api/vidsrc?mode=trending", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: VidSrcSearchItem[] };
        if (!cancelled && Array.isArray(data.items)) {
          setTrending(data.items);
        }
      } catch {
        // Leave existing trending items intact on transient failure
      } finally {
        if (!cancelled) {
          setTrendingLoading(false);
        }
      }
    }

    void loadTrending();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [trendingNonce]);

  const reloadTrending = useCallback(() => {
    setTrendingNonce((prev) => prev + 1);
  }, []);

  const checkSignedInNow = useCallback(() => {
    const snap = getTabIdentitySnapshot();
    return (
      snap.isSignedIn &&
      snap.id !== "user-pending" &&
      snap.id.startsWith("acct_") &&
      snap.hasConfirmedName
    );
  }, []);

  const openCreateModalWithConfig = useCallback(
    (mode?: "preset" | "youtube", movie?: DemoMovie) => {
      setCreateError("");
      if (movie) {
        if (movie.sourceType === "vidsrc") {
          setPreloadedMovie(movie);
          setVideoMode("trending");
          if (!roomName.trim()) {
            setRoomName(movie.title.slice(0, 40));
          }
        } else {
          setPreloadedMovie(null);
          setSelectedMovieId(movie.id);
          setVideoMode("preset");
        }
      } else if (mode === "youtube") {
        setPreloadedMovie(null);
        setVideoMode("youtube");
      } else {
        setPreloadedMovie(null);
        setVideoMode("preset");
      }
      setModal("create");
    },
    [roomName]
  );

  const handleOpenCreateRoom = useCallback(
    (mode?: "preset" | "youtube", movie?: DemoMovie) => {
      if (!checkSignedInNow()) {
        pendingModalReturnRef.current = null;
        pendingActionRef.current = () => openCreateModalWithConfig(mode, movie);
        setAuthModalMode("switch");
        setAuthModalOpen(true);
        return;
      }
      openCreateModalWithConfig(mode, movie);
    },
    [checkSignedInNow, openCreateModalWithConfig]
  );

  const handleOpenJoinRoom = useCallback(() => {
    setJoinError("");
    if (!checkSignedInNow()) {
      pendingModalReturnRef.current = null;
      pendingActionRef.current = () => setModal("join");
      setAuthModalMode("switch");
      setAuthModalOpen(true);
      return;
    }
    setModal("join");
  }, [checkSignedInNow]);

  const handleWatchTrendingItem = useCallback(
    (item: VidSrcSearchItem) => {
      const movie = buildTrendingInitialMovie(item);
      if (!checkSignedInNow()) {
        pendingModalReturnRef.current = null;
        pendingActionRef.current = () => {
          setCreateError("");
          setPreloadedMovie(movie);
          setVideoMode("trending");
          setRoomName(item.title.slice(0, 40));
          setModal("create");
        };
        setAuthModalMode("switch");
        setAuthModalOpen(true);
        return;
      }
      setCreateError("");
      setPreloadedMovie(movie);
      setVideoMode("trending");
      setRoomName(item.title.slice(0, 40));
      setModal("create");
    },
    [checkSignedInNow]
  );

  const handleRequireAuth = useCallback((afterAuth?: () => void) => {
    pendingModalReturnRef.current = null;
    pendingActionRef.current = afterAuth ?? null;
    setAuthModalMode("switch");
    setAuthModalOpen(true);
  }, []);

  const handleOpenAuthModal = useCallback((mode: "switch" | "edit" = "switch") => {
    pendingModalReturnRef.current = null;
    pendingActionRef.current = null;
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const openAccountFromModal = (fromModal: Exclude<ActiveModal, null>) => {
    pendingModalReturnRef.current = fromModal;
    pendingActionRef.current = null;
    setModal(null);
    setAuthModalMode("switch");
    setAuthModalOpen(true);
  };

  // Support `/?action=create` deep links (e.g. from RoomNotFoundView)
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
      if (checkSignedInNow()) {
        setCreateError("");
        setModal("create");
      } else {
        pendingActionRef.current = () => {
          setCreateError("");
          setModal("create");
        };
        setAuthModalMode("switch");
        setAuthModalOpen(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [checkSignedInNow]);

  const handleCreateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingRoom) return;

    if (!isSignedIn) {
      pendingActionRef.current = () => setModal("create");
      setModal(null);
      setAuthModalMode("switch");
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
    } else if (videoMode === "trending") {
      if (!preloadedMovie) {
        setCreateError("Pick a trending Cinema title or switch to Presets.");
        return;
      }
      initialMovie = preloadedMovie;
      movieId = preloadedMovie.id;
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
          pendingActionRef.current = () => setModal("create");
          setModal(null);
          setAuthModalMode("switch");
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
      pendingActionRef.current = () => setModal("join");
      setModal(null);
      setAuthModalMode("switch");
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

  const handleSelectTab = useCallback((next: HomeTab) => {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#07090F] text-white">
      {/* Compositor-cheap ambient obsidian + icy-cyan radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(620px circle at 12% 8%, rgba(56, 189, 248, 0.11), transparent 68%)",
            "radial-gradient(680px circle at 88% 34%, rgba(148, 163, 184, 0.085), transparent 68%)",
            "radial-gradient(720px circle at 48% 92%, rgba(56, 189, 248, 0.04), transparent 70%)",
          ].join(", "),
        }}
      />

      <Header
        onNavigateHome={() => handleSelectTab("home")}
        onOpenSettings={() => handleSelectTab("settings")}
      />

      <main className="relative z-10 flex-1">
        {activeTab === "home" && (
          <>
            <Hero
              trending={trending}
              trendingLoading={trendingLoading}
              onOpenCreateRoom={handleOpenCreateRoom}
              onOpenJoinRoom={handleOpenJoinRoom}
              onNavigateTab={handleSelectTab}
              onWatchTrendingItem={handleWatchTrendingItem}
            />
            <Features />
          </>
        )}

        {activeTab === "discover" && (
          <DiscoverView
            trending={trending}
            trendingLoading={trendingLoading}
            onWatchItem={handleWatchTrendingItem}
            onRetryTrending={reloadTrending}
          />
        )}

        {activeTab === "rooms" && (
          <RoomsView
            onOpenCreateRoom={handleOpenCreateRoom}
            isSignedIn={isSignedIn}
            onRequireAuth={handleRequireAuth}
            onNavigateDiscover={() => handleSelectTab("discover")}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView onOpenAuthModal={handleOpenAuthModal} />
        )}
      </main>

      {/* Subtle restrained dedication footer above bottom navigation spacer */}
      <footer className="relative z-10 border-t border-white/[0.06] bg-[#07090F]/85 px-4 pb-24 pt-5 text-center sm:px-6">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-1 text-[11px] text-[#71717A]">
          <p className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
            <span>
              <span className="font-semibold text-[#94A3B8]">Imaginé</span> — Made with the love of{" "}
              <span className="text-[#A1A1AA]">Kalpana</span>
            </span>
            <span aria-hidden="true" className="text-white/20">
              •
            </span>
            <button
              type="button"
              onClick={() => setStoryOpen(true)}
              className="italic text-[#94A3B8] underline-offset-4 transition-colors hover:text-[#38BDF8] hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#38BDF8]/60 rounded"
            >
              Our Story
            </button>
          </p>
        </div>
      </footer>

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Whisper dedication sheet */}
      <GlassSheetModal
        isOpen={storyOpen}
        onClose={() => setStoryOpen(false)}
        labelledBy="our-story-title"
        maxWidthClassName="max-w-sm"
      >
        <div className="space-y-3 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#38BDF8]/25 bg-[#38BDF8]/10 text-[#38BDF8]">
            <Heart className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="our-story-title" className="text-base font-semibold text-white">
            Imaginé — Our Story
          </h2>
          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            Built with patience and warmth so distance never ruins movie night — made with the love of{" "}
            <span className="font-medium text-white">Kalpana</span>. Every synchronized frame, quiet whisper, and shared laugh lives right here.
          </p>
          <button
            type="button"
            onClick={() => setStoryOpen(false)}
            className="liquid-glass-pill liquid-press mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-full text-xs font-semibold text-white hover:border-[#38BDF8]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
          >
            Close
          </button>
        </div>
      </GlassSheetModal>

      {/* Account Login / Sign Up Modal */}
      <AccountLoginModal
        isOpen={authModalOpen}
        identity={identity}
        initialMode={authModalMode}
        onClose={() => {
          setAuthModalOpen(false);
          const returnModal = pendingModalReturnRef.current;
          pendingModalReturnRef.current = null;
          pendingActionRef.current = null;
          if (returnModal && checkSignedInNow()) {
            setJoinError("");
            setCreateError("");
            setModal(returnModal);
          }
        }}
        onAuthSuccess={() => {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          pendingModalReturnRef.current = null;
          if (action) {
            action();
          }
        }}
      />

      {/* Create Room Modal */}
      <GlassSheetModal
        isOpen={modal === "create"}
        onClose={() => setModal(null)}
        labelledBy="home-create-room-title"
        maxWidthClassName="max-w-md"
        dismissDisabled={creatingRoom}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="home-create-room-title"
              className="text-lg font-semibold text-white"
            >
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
                <p className="truncate text-xs font-semibold text-white">
                  {identity.name}
                </p>
                <p className="truncate text-[10px] text-[#A1A1AA]">
                  {identity.email}
                </p>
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
              htmlFor="shell-room-name-input"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Room Name
            </label>
            <input
              id="shell-room-name-input"
              type="text"
              maxLength={40}
              value={roomName}
              onChange={(e) => {
                setRoomName(e.target.value);
                if (createError) setCreateError("");
              }}
              placeholder="e.g. Late Night Cinema"
              className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/50 focus:outline-none focus:ring-1 focus:ring-[#38BDF8]/35"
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
                      "liquid-press inline-flex min-h-[40px] items-center rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50",
                      selected
                        ? "border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]"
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
              className="liquid-glass-well mt-1.5 grid grid-cols-2 gap-1 rounded-2xl p-1 xs:grid-cols-4"
            >
              {(
                [
                  { id: "preset", label: "Preset", icon: Film },
                  { id: "youtube", label: "YouTube", icon: PlaySquare },
                  { id: "trending", label: "Cinema", icon: Clapperboard },
                  { id: "later", label: "Later", icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = videoMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setVideoMode(tab.id);
                      if (createError) setCreateError("");
                    }}
                    className={cn(
                      "liquid-press flex min-h-[42px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50",
                      active
                        ? "liquid-btn-primary text-[#07090F]"
                        : "text-[#A1A1AA] hover:text-white"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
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
                      className={cn(
                        "liquid-press flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50",
                        active
                          ? "border-[#38BDF8]/45 bg-[#38BDF8]/10 text-white"
                          : "liquid-glass-well border-white/10 text-[#A1A1AA] hover:border-white/25 hover:text-white"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Film className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-white">
                            {movie.title}
                          </span>
                          <span className="block truncate text-xs text-[#A1A1AA]">
                            {movie.genre}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium text-[#38BDF8]">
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
                    htmlFor="shell-youtube-url"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    YouTube URL or Video ID
                  </label>
                  <input
                    id="shell-youtube-url"
                    type="text"
                    value={ytInput}
                    onChange={(e) => {
                      setYtInput(e.target.value);
                      if (createError) setCreateError("");
                    }}
                    placeholder="https://youtube.com/watch?v=... or 11-char ID"
                    className="liquid-glass mt-1 min-h-[46px] w-full rounded-xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="shell-youtube-title"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    Title (optional)
                  </label>
                  <input
                    id="shell-youtube-title"
                    type="text"
                    maxLength={80}
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    placeholder="e.g. Trailer Night"
                    className="liquid-glass mt-1 min-h-[46px] w-full rounded-xl px-3.5 text-base text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/50 focus:outline-none"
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

            {videoMode === "trending" && (
              <div className="mt-2.5 space-y-2">
                {preloadedMovie ? (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3.5 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="liquid-glass-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#38BDF8]">
                        {preloadedMovie.vidsrcMeta?.mediaType === "tv" ? (
                          <Tv className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Film className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {preloadedMovie.title}
                        </p>
                        <p className="truncate text-xs text-[#94A3B8]">
                          {preloadedMovie.subtitle}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreloadedMovie(null)}
                      className="liquid-press shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-[11px] font-medium text-[#A1A1AA] hover:text-white"
                    >
                      Change
                    </button>
                  </div>
                ) : trending.length > 0 ? (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                    {trending.slice(0, 8).map((item) => (
                      <button
                        key={`${item.mediaType}-${item.id}`}
                        type="button"
                        onClick={() => {
                          setPreloadedMovie(buildTrendingInitialMovie(item));
                          if (!roomName.trim()) {
                            setRoomName(item.title.slice(0, 40));
                          }
                          if (createError) setCreateError("");
                        }}
                        className="liquid-glass-well liquid-press flex min-h-[46px] w-full items-center justify-between gap-2 rounded-2xl border border-white/10 px-3.5 py-2 text-left hover:border-[#38BDF8]/40"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-white">
                            {item.title}
                          </span>
                          <span className="block text-[10px] text-[#94A3B8]">
                            {item.mediaType === "tv" ? "Series" : "Movie"}
                            {item.quality ? ` • ${item.quality}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] font-semibold text-[#38BDF8]">
                          Select
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="liquid-glass-well rounded-2xl p-3.5 text-xs text-[#A1A1AA]">
                    No trending Cinema titles loaded yet. Switch to{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setModal(null);
                        handleSelectTab("discover");
                      }}
                      className="font-semibold text-[#38BDF8] underline-offset-2 hover:underline"
                    >
                      Discover
                    </button>{" "}
                    to search any movie or series.
                  </div>
                )}
              </div>
            )}

            {videoMode === "later" && (
              <div className="liquid-glass-well mt-2.5 rounded-2xl p-3.5 text-xs leading-relaxed text-[#D4D4D8]">
                <p className="font-semibold text-white">Pick your film once inside</p>
                <p className="mt-1 text-[#A1A1AA]">
                  Your room opens immediately so you can choose from the library, Cinema, YouTube, direct URL, or upload your own video while friends join.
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

      {/* Join Room Modal */}
      <GlassSheetModal
        isOpen={modal === "join"}
        onClose={() => setModal(null)}
        labelledBy="home-join-room-title"
        maxWidthClassName="max-w-md"
        dismissDisabled={joiningRoom}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="home-join-room-title"
              className="text-lg font-semibold text-white"
            >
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
                <p className="truncate text-xs font-semibold text-white">
                  {identity.name}
                </p>
                <p className="truncate text-[10px] text-[#A1A1AA]">
                  {identity.email}
                </p>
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
              htmlFor="shell-room-code-input"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Room Code or Invite Link
            </label>
            <input
              id="shell-room-code-input"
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
              className="liquid-glass-well mt-1.5 min-h-[46px] w-full rounded-2xl px-3.5 font-mono text-base uppercase tracking-wider text-white placeholder:text-[#A1A1AA]/55 focus:border-[#38BDF8]/50 focus:outline-none focus:ring-1 focus:ring-[#38BDF8]/35"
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
    </div>
  );
}
