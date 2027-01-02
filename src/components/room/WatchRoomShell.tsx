"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AlertTriangle, Headphones, Tv, X } from "lucide-react";
import { PHOTO_MESSAGE_FALLBACK_TEXT } from "@/lib/chat-media";
import { createDemoRoom, DEMO_MOVIES } from "@/lib/demo-data";
import {
  computeInitials,
  getTabIdentityServerSnapshot,
  getTabIdentitySnapshot,
  getTabRuntimeId,
  signInWithProfile,
  signOutIdentity,
  subscribeTabIdentity,
  updateTabIdentityName,
  type LocalIdentity,
} from "@/lib/identity";
import { syncAuthSession } from "@/lib/profiles";
import { endRoomOnServer } from "@/lib/rooms";
import {
  useRoomSync,
  type MovieSyncPayload,
  type PlaybackSyncPayload,
  type RoomStateSyncPayload,
} from "@/lib/realtime/useRoomSync";
import { useLiveKitVoice } from "@/lib/voice/useLiveKitVoice";
import type {
  ChatMessage,
  CinemaProvider,
  DemoMovie,
  Participant,
  RoomReaction,
} from "@/types";
import {
  buildCinemaEmbedUrl,
  detectCinemaProvider,
  supportsRemoteCinemaSync,
} from "@/lib/vidsrc";
import { syncAndroidVoiceKeepalive } from "@/lib/android-native";
import { toggleDocumentFullscreen, usePwaStatus } from "@/lib/pwa";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { GlassSheetModal } from "@/components/ui/GlassSheetModal";
import { RoomHeader } from "@/components/room/RoomHeader";
import {
  VideoPlayer,
  type SeekCommand,
  type VideoPlayerHandle,
} from "@/components/room/VideoPlayer";
import { VoiceChat } from "@/components/room/VoiceChat";
import { HostControls } from "@/components/room/HostControls";
import { RoomChat } from "@/components/room/RoomChat";
import { RoomActionDock } from "@/components/room/RoomActionDock";
import {
  MorePanel,
  ParticipantsPanel,
  SettingsPanel,
} from "@/components/room/RoomSecondaryViews";

const MediaSourceModal = dynamic(
  () =>
    import("@/components/room/MediaSourceModal").then(
      (mod) => mod.MediaSourceModal
    ),
  { ssr: false }
);

const AccountLoginModal = dynamic(
  () =>
    import("@/components/auth/AccountLoginModal").then(
      (mod) => mod.AccountLoginModal
    ),
  { ssr: false }
);

const AppFullscreenPrompt = dynamic(
  () =>
    import("@/components/pwa/AppFullscreenPrompt").then(
      (mod) => mod.AppFullscreenPrompt
    ),
  { ssr: false }
);

export interface WatchRoomShellProps {
  roomId: string;
  initialName?: string;
  initialMovieId?: string;
  initialHost?: boolean;
  initialMovie?: DemoMovie;
  initialIsPlaying?: boolean;
  initialPlaybackTime?: number;
  initialStateUpdatedAtMs?: number;
}

type DrawerSection = "controls" | "participants" | "settings";

interface SeatSelection {
  identityId: string;
  index: number;
}

function canonicalId(id: string): string {
  return id.startsWith("acct_") ? id.split(":")[0] : id;
}

/** Build a local outbound ChatMessage stamped with the active tab identity. */
function createLocalChatMessage(
  idPrefix: string,
  sender: Pick<LocalIdentity, "id" | "name" | "initials" | "avatarColor">,
  isHost: boolean,
  content: Pick<ChatMessage, "text" | "stickerUrl" | "imageUrl">
): ChatMessage {
  const formattedTime = new Date().toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return {
    id: `${idPrefix}-${sender.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    senderId: sender.id,
    senderName: sender.name,
    senderInitials: sender.initials,
    avatarColor: sender.avatarColor,
    timestamp: formattedTime,
    isHost,
    ...content,
  };
}

export function WatchRoomShell({
  roomId,
  initialName,
  initialMovieId,
  initialHost = true,
  initialMovie,
  initialIsPlaying = false,
  initialPlaybackTime = 0,
  initialStateUpdatedAtMs,
}: WatchRoomShellProps) {
  const router = useRouter();
  const initialRoom = useMemo(
    () =>
      createDemoRoom(roomId, {
        customName: initialName,
        movieId: initialMovieId,
      }),
    [roomId, initialName, initialMovieId]
  );

  const resolvedInitialMovie = useMemo(() => {
    if (initialMovie?.id && initialMovie.sourceType !== "local") {
      return initialMovie;
    }
    return (
      DEMO_MOVIES.find((m) => m.id === initialRoom.currentMovieId) ??
      DEMO_MOVIES[0]
    );
  }, [initialMovie, initialRoom.currentMovieId]);

  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  const [sessionChecked, setSessionChecked] = useState(false);
  const [dismissedAuthPrompt, setDismissedAuthPrompt] = useState(false);

  const [currentMovie, setCurrentMovie] = useState<DemoMovie>(resolvedInitialMovie);
  const [isPlaying, setIsPlaying] = useState<boolean>(Boolean(initialIsPlaying));
  const [duration, setDuration] = useState<number>(
    resolvedInitialMovie.durationSeconds
  );
  const [seekCommand, setSeekCommand] = useState<SeekCommand | null>(() => {
    const baseTime =
      typeof initialPlaybackTime === "number" &&
      Number.isFinite(initialPlaybackTime)
        ? Math.max(0, initialPlaybackTime)
        : 0;
    const elapsed =
      initialIsPlaying && typeof initialStateUpdatedAtMs === "number"
        ? Math.max(0, (Date.now() - initialStateUpdatedAtMs) / 1000)
        : 0;
    const target = baseTime + elapsed;
    return target > 0 ? { time: target, seq: 1 } : null;
  });

  const [volume, setVolume] = useState<number>(85);
  const [isPlayerMuted, setIsPlayerMuted] = useState<boolean>(false);
  const [seatSelection, setSeatSelection] = useState<SeatSelection | null>(null);
  const [listenerHint, setListenerHint] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<RoomReaction[]>([]);

  const [moviePickerOpen, setMoviePickerOpen] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerSection>("controls");
  const [leaveModalOpen, setLeaveModalOpen] = useState<boolean>(false);
  const [confirmEndRoom, setConfirmEndRoom] = useState<boolean>(false);
  const [roomEndedModalOpen, setRoomEndedModalOpen] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [accountModalMode, setAccountModalMode] = useState<"switch" | "edit">(
    "switch"
  );
  const [appPromptOpen, setAppPromptOpen] = useState<boolean>(false);
  const [noiseSuppression, setNoiseSuppression] = useState<boolean>(true);
  const [vidsrcReady, setVidsrcReady] = useState<boolean>(false);

  const [isChatFocused, setIsChatFocused] = useState<boolean>(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState<boolean>(false);

  const pwa = usePwaStatus();

  const seatIndex =
    seatSelection && seatSelection.identityId === identity.id
      ? seatSelection.index
      : undefined;

  const activeBlobUrlRef = useRef<string | null>(null);
  const playerControlRef = useRef<VideoPlayerHandle | null>(null);
  const playbackTimeRef = useRef<number>(seekCommand?.time ?? 0);
  const isPlayingRef = useRef<boolean>(Boolean(initialIsPlaying));
  const isHostModeRef = useRef<boolean>(initialHost);
  const identityRef = useRef(identity);
  const durationRef = useRef<number>(resolvedInitialMovie.durationSeconds);
  const currentMovieRef = useRef<DemoMovie>(resolvedInitialMovie);
  const lastLocalControlAtRef = useRef<number>(0);
  const listenerHintTimerRef = useRef<number | null>(null);
  const baselineViewportRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const handlePlayerTimeUpdate = useCallback((timeSeconds: number) => {
    playbackTimeRef.current = timeSeconds;
  }, []);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    currentMovieRef.current = currentMovie;
  }, [currentMovie]);

  // Track <768px mobile viewport + visualViewport keyboard presence for adaptive Voice Lounge
  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia("(max-width: 767px)");
    const updateMedia = () => {
      setIsMobileViewport(mq.matches);
    };
    updateMedia();
    mq.addEventListener("change", updateMedia);

    const vv = window.visualViewport;
    if (vv) {
      baselineViewportRef.current = { width: vv.width, height: vv.height };
    }

    const handleViewportResize = () => {
      if (!vv) return;
      const base = baselineViewportRef.current;
      // Reset height baseline when device rotates or width changes
      if (Math.abs(vv.width - base.width) > 40 || vv.height > base.height) {
        baselineViewportRef.current = { width: vv.width, height: vv.height };
        setIsKeyboardOpen(false);
        return;
      }
      const shrunkBy = base.height - vv.height;
      setIsKeyboardOpen(shrunkBy > 140);
    };

    vv?.addEventListener("resize", handleViewportResize);
    return () => {
      mq.removeEventListener("change", updateMedia);
      vv?.removeEventListener("resize", handleViewportResize);
    };
  }, []);

  // Hydrate authenticated email account session & latest DP from server cookie
  useEffect(() => {
    let cancelled = false;
    void syncAuthSession().then((session) => {
      if (cancelled) return;
      if (session.status === "authenticated" && session.profile) {
        signInWithProfile(session.profile);
      } else if (
        session.status === "unauthenticated" &&
        getTabIdentitySnapshot().id !== "user-pending"
      ) {
        signOutIdentity();
      }
      setSessionChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const liveKitParticipantId =
    identity.id !== "user-pending"
      ? identity.id
      : `guest-${getTabRuntimeId()}`;

  const voice = useLiveKitVoice({
    roomCode: initialRoom.code,
    participantId: liveKitParticipantId,
    participantName: identity.name,
    noiseSuppression,
  });

  const {
    joinAsListener,
    claimVoiceSeat,
    stepDownToListener,
    toggleMute,
    unlockAudio,
    leaveVoice,
    clearError,
  } = voice;

  // Auto-join room audio in strict listen-only mode once auth session check completes
  useEffect(() => {
    if (!sessionChecked) return;
    void joinAsListener();
  }, [sessionChecked, initialRoom.code, liveKitParticipantId, joinAsListener]);

  // Unlock browser audio playback on first user gesture if autoplay was blocked
  useEffect(() => {
    if (voice.status !== "connected" || voice.canPlaybackAudio) {
      return;
    }
    const handleFirstGesture = () => {
      void unlockAudio();
    };
    window.addEventListener("pointerdown", handleFirstGesture, {
      once: true,
      passive: true,
    });
    window.addEventListener("keydown", handleFirstGesture, {
      once: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
    };
  }, [voice.status, voice.canPlaybackAudio, unlockAudio]);

  const handleRemotePlayback = useCallback((payload: PlaybackSyncPayload) => {
    if (payload.movieId && payload.movieId !== currentMovieRef.current.id) {
      const catalogMatch = DEMO_MOVIES.find((m) => m.id === payload.movieId);
      if (catalogMatch) {
        currentMovieRef.current = catalogMatch;
        setCurrentMovie(catalogMatch);
        setDuration(catalogMatch.durationSeconds);
      }
    }

    const elapsedSeconds = payload.isPlaying
      ? Math.max(0, (Date.now() - payload.sentAt) / 1000)
      : 0;
    const targetTime = Math.max(0, payload.currentTime + elapsedSeconds);

    if (payload.action === "heartbeat") {
      // Ignore heartbeat right after a local play/seek so an in-flight tick never snaps back
      if (Date.now() - lastLocalControlAtRef.current < 3500) {
        return;
      }
      const curMovie = currentMovieRef.current;
      const curProvider =
        curMovie.vidsrcMeta?.provider ?? detectCinemaProvider(curMovie.streamUrl);
      if (
        curMovie.sourceType === "vidsrc" &&
        !supportsRemoteCinemaSync(curProvider)
      ) {
        return;
      }
      setIsPlaying(payload.isPlaying);
      const driftTolerance = curMovie.sourceType === "vidsrc" ? 4.5 : 2.0;
      if (Math.abs(playbackTimeRef.current - targetTime) > driftTolerance) {
        playbackTimeRef.current = targetTime;
        setSeekCommand((prev) => ({
          time: targetTime,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
      return;
    }

    setIsPlaying(payload.isPlaying);
    playbackTimeRef.current = targetTime;
    setSeekCommand((prev) => ({
      time: targetTime,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleRemoteMovie = useCallback((payload: MovieSyncPayload) => {
    if (payload.movie.sourceType === "local") {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-local-${Date.now()}`,
          senderId: "system",
          senderName: "system",
          senderInitials: "SY",
          avatarColor: "from-[#1E293B] to-[#334155]",
          text: `Host loaded local file "${payload.movie.title}". Pick the same file on your device to sync.`,
          timestamp: "Now",
          isSystem: true,
        },
      ]);
      return;
    }

    currentMovieRef.current = payload.movie;
    playbackTimeRef.current = 0;
    setVidsrcReady(false);
    setCurrentMovie(payload.movie);
    setDuration(payload.movie.durationSeconds);
    setSeekCommand({ time: 0, seq: Date.now() });
    setIsPlaying(false);
  }, []);

  const handleRemoteRoomState = useCallback((state: RoomStateSyncPayload) => {
    const incoming = state.movie;
    if (!incoming?.id || incoming.sourceType === "local") {
      return;
    }

    const movieChanged =
      currentMovieRef.current.id !== incoming.id ||
      currentMovieRef.current.streamUrl !== incoming.streamUrl;
    if (movieChanged) {
      currentMovieRef.current = incoming;
      setVidsrcReady(false);
      setCurrentMovie(incoming);
    }

    const elapsedSeconds = state.isPlaying
      ? Math.max(0, (Date.now() - state.updatedAtMs) / 1000)
      : 0;
    const syncedTime = Math.max(0, state.currentTime + elapsedSeconds);

    setDuration((prev) => {
      if (incoming.durationSeconds > 0) return incoming.durationSeconds;
      if (currentMovieRef.current.id === incoming.id && prev > 0) return prev;
      return 0;
    });
    const incomingProvider =
      incoming.vidsrcMeta?.provider ?? detectCinemaProvider(incoming.streamUrl);
    setIsPlaying(state.isPlaying);
    if (
      incoming.sourceType === "vidsrc" &&
      !supportsRemoteCinemaSync(incomingProvider)
    ) {
      return;
    }
    if (
      state.fromHydration ||
      Math.abs(playbackTimeRef.current - syncedTime) > 4.0
    ) {
      playbackTimeRef.current = syncedTime;
      setSeekCommand((prev) => ({
        time: syncedTime,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  }, []);

  const handleRemoteChat = useCallback((message: ChatMessage) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev, message];
    });
  }, []);

  const handleRemoteMessagesHydrated = useCallback((history: ChatMessage[]) => {
    setMessages((prev) => {
      if (history.length === 0 && prev.length === 0) return prev;
      const merged = [...history];
      prev.forEach((existing) => {
        if (!merged.some((m) => m.id === existing.id)) {
          merged.push(existing);
        }
      });
      return merged;
    });
  }, []);

  const pushFloatingReaction = useCallback((reaction: RoomReaction) => {
    setReactions((prev) => [...prev.slice(-6), reaction]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== reaction.id));
    }, 2600);
  }, []);

  const handleRemoteClearChat = useCallback(() => {
    setMessages([]);
  }, []);

  const handleRemoteRoomEnded = useCallback(() => {
    setIsPlaying(false);
    playerControlRef.current?.stopAllMedia();
    void leaveVoice();
    setDrawerOpen(false);
    setMoviePickerOpen(false);
    setLeaveModalOpen(false);
    setConfirmEndRoom(false);
    setRoomEndedModalOpen(true);
  }, [leaveVoice]);

  const isSeated = typeof seatIndex === "number" || voice.isSeated;

  const {
    syncMode,
    isHeartbeatLeader,
    isController,
    controllerInfo,
    liveParticipants,
    claimController,
    handOffController,
    broadcastPlayback,
    broadcastMovie,
    broadcastChat,
    broadcastReaction,
    broadcastClearChat,
    broadcastRoomEnded,
  } = useRoomSync({
    roomCode: initialRoom.code,
    identity,
    isHost: initialHost,
    isInVoice: typeof seatIndex === "number",
    isMuted: voice.isMuted,
    seatIndex,
    speakingIds: voice.speakingIds,
    currentMovie,
    onRemotePlayback: handleRemotePlayback,
    onRemoteMovie: handleRemoteMovie,
    onRemoteRoomState: handleRemoteRoomState,
    onRemoteChat: handleRemoteChat,
    onRemoteMessagesHydrated: handleRemoteMessagesHydrated,
    onRemoteReaction: pushFloatingReaction,
    onRemoteClearChat: handleRemoteClearChat,
    onRemoteRoomEnded: handleRemoteRoomEnded,
  });

  useEffect(() => {
    isHostModeRef.current = isController;
  }, [isController]);

  // Merge LiveKit voice participants with room sync presence
  const mergedParticipants: Participant[] = useMemo(() => {
    const byId = new Map<string, Participant>();
    const byCanonicalId = new Map<string, string>();
    let selfKey: string | undefined;

    liveParticipants.forEach((p) => {
      byId.set(p.id, p);
      byCanonicalId.set(canonicalId(p.id), p.id);
      if (p.isSelf) {
        selfKey = p.id;
      }
    });

    voice.participants.forEach((vp) => {
      const isSpeaker = vp.role === "speaker" || vp.canPublish;
      const targetKey = vp.isLocal
        ? selfKey
        : byId.has(vp.id)
          ? vp.id
          : byCanonicalId.get(canonicalId(vp.id));
      const existing = targetKey ? byId.get(targetKey) : undefined;

      if (existing && targetKey) {
        const nextIsInVoice = existing.isInVoice || isSpeaker;
        byId.set(targetKey, {
          ...existing,
          isInVoice: nextIsInVoice,
          isMuted: vp.isMuted,
          isSpeaking: nextIsInVoice && vp.isSpeaking && !vp.isMuted,
          seatIndex: existing.seatIndex ?? vp.seatIndex,
        });
      } else if (!vp.isLocal && isSpeaker) {
        const fallbackId = canonicalId(vp.id);
        if (!byId.has(fallbackId)) {
          byId.set(fallbackId, {
            id: fallbackId,
            name: vp.name,
            initials: computeInitials(vp.name),
            avatarColor: "from-[#0F172A] to-[#1E3A5F]",
            isHost: false,
            isInVoice: true,
            isMuted: vp.isMuted,
            isSpeaking: vp.isSpeaking && !vp.isMuted,
            seatIndex: vp.seatIndex,
            isSelf: false,
          });
          byCanonicalId.set(fallbackId, fallbackId);
        }
      }
    });

    return Array.from(byId.values());
  }, [liveParticipants, voice.participants]);

  // Single authoritative host heartbeat keeps remote participants locked in sync while playing
  useEffect(() => {
    const curProvider =
      currentMovie.vidsrcMeta?.provider ??
      detectCinemaProvider(currentMovie.streamUrl);
    const isSyncedVidSrc =
      currentMovie.sourceType === "vidsrc" && curProvider === "vidsrc";
    const isSyncedCinema =
      currentMovie.sourceType === "vidsrc" &&
      supportsRemoteCinemaSync(curProvider);
    const canHeartbeatCinema =
      currentMovie.sourceType !== "vidsrc" ||
      (isSyncedCinema && (!isSyncedVidSrc || vidsrcReady));
    if (
      !isController ||
      !isHeartbeatLeader ||
      !isPlaying ||
      !canHeartbeatCinema
    ) {
      return;
    }
    const interval = window.setInterval(() => {
      broadcastPlayback({
        action: "heartbeat",
        currentTime: playbackTimeRef.current,
        isPlaying: true,
        movieId: currentMovieRef.current.id,
      });
    }, 4000);
    return () => window.clearInterval(interval);
  }, [
    isController,
    isHeartbeatLeader,
    isPlaying,
    vidsrcReady,
    currentMovie.sourceType,
    currentMovie.streamUrl,
    currentMovie.vidsrcMeta?.provider,
    broadcastPlayback,
  ]);

  useEffect(() => {
    const keepVoiceAlive =
      typeof seatIndex === "number" &&
      (voice.status === "connected" || voice.status === "reconnecting");
    void syncAndroidVoiceKeepalive({
      active: keepVoiceAlive,
      roomName: initialRoom.name,
    });
    return () => {
      void syncAndroidVoiceKeepalive({
        active: false,
        roomName: initialRoom.name,
      });
    };
  }, [seatIndex, voice.status, initialRoom.name]);

  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
      }
      if (listenerHintTimerRef.current !== null) {
        window.clearTimeout(listenerHintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!moviePickerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoviePickerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [moviePickerOpen]);

  const handlePlaybackChange = useCallback(
    (nextPlaying: boolean) => {
      if (!isHostModeRef.current) return;
      lastLocalControlAtRef.current = Date.now();
      setIsPlaying(nextPlaying);
      broadcastPlayback({
        action: nextPlaying ? "play" : "pause",
        currentTime: playbackTimeRef.current,
        isPlaying: nextPlaying,
        movieId: currentMovieRef.current.id,
      });
    },
    [broadcastPlayback]
  );

  const handleSeek = useCallback(
    (timeSeconds: number) => {
      if (!isHostModeRef.current) return;
      lastLocalControlAtRef.current = Date.now();
      const maxDuration =
        durationRef.current > 0
          ? durationRef.current
          : currentMovieRef.current.durationSeconds;
      const clamped = Math.max(
        0,
        Math.min(maxDuration || timeSeconds, timeSeconds)
      );
      playbackTimeRef.current = clamped;
      setSeekCommand((prev) => ({ time: clamped, seq: (prev?.seq ?? 0) + 1 }));
      broadcastPlayback({
        action: "seek",
        currentTime: clamped,
        isPlaying: isPlayingRef.current,
        movieId: currentMovieRef.current.id,
      });
    },
    [broadcastPlayback]
  );

  // Sync a seek initiated inside the embedded iframe without bouncing a seek command back to it
  const handleExternalSeek = useCallback(
    (timeSeconds: number) => {
      if (!isHostModeRef.current) return;
      lastLocalControlAtRef.current = Date.now();
      const safeTime = Math.max(0, timeSeconds);
      playbackTimeRef.current = safeTime;
      broadcastPlayback({
        action: "seek",
        currentTime: safeTime,
        isPlaying: isPlayingRef.current,
        movieId: currentMovieRef.current.id,
      });
    },
    [broadcastPlayback]
  );

  const handleSelectMovie = useCallback(
    (nextMovie: DemoMovie) => {
      if (!isHostModeRef.current) return;
      lastLocalControlAtRef.current = Date.now();
      if (
        activeBlobUrlRef.current &&
        activeBlobUrlRef.current !== nextMovie.streamUrl
      ) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
      if (nextMovie.sourceType === "local") {
        activeBlobUrlRef.current = nextMovie.streamUrl;
      }

      currentMovieRef.current = nextMovie;
      playbackTimeRef.current = 0;
      setVidsrcReady(false);
      setCurrentMovie(nextMovie);
      setDuration(nextMovie.durationSeconds);
      setSeekCommand(null);
      setIsPlaying(false);
      setMoviePickerOpen(false);
      broadcastMovie(nextMovie);
      showToast(`Loaded "${nextMovie.title}"`, "success");
    },
    [broadcastMovie]
  );

  const handleSwitchCinemaProvider = useCallback(
    (provider: CinemaProvider) => {
      const cur = currentMovieRef.current;
      if (cur.sourceType !== "vidsrc") return;
      const meta = cur.vidsrcMeta;
      const mediaType = meta?.mediaType ?? "movie";
      const rawId = meta?.id ?? cur.id.replace(/^(vidsrc|cinema)-[^-]+-/, "");
      const built = buildCinemaEmbedUrl({
        provider,
        mediaType,
        id: rawId,
        tmdbId: meta?.tmdbId,
        imdbId: meta?.imdbId,
        season: meta?.season,
        episode: meta?.episode,
      });
      const providerLabel =
        built.provider === "cinesrc"
          ? "CineSrc"
          : built.provider === "embedwave"
            ? "EmbedWave"
            : "VidSrc";

      handleSelectMovie({
        ...cur,
        subtitle: `${providerLabel}${
          meta?.mediaType === "tv" && meta?.season && meta?.episode
            ? ` • S${meta.season} E${meta.episode}`
            : " • Ad-Blocked"
        }`,
        streamUrl: built.embedUrl,
        vidsrcMeta: {
          mediaType,
          id: built.tmdbId || meta?.imdbId || rawId,
          tmdbId: built.tmdbId ?? meta?.tmdbId,
          imdbId: meta?.imdbId,
          provider: built.provider,
          season: meta?.season,
          episode: meta?.episode,
        },
      });
    },
    [handleSelectMovie]
  );

  const handleSendMessage = useCallback(
    (text: string) => {
      const newMessage = createLocalChatMessage(
        "msg",
        identityRef.current,
        isHostModeRef.current,
        { text }
      );
      setMessages((prev) => [...prev, newMessage]);
      broadcastChat(newMessage);
    },
    [broadcastChat]
  );

  const handleSendSticker = useCallback(
    (stickerUrl: string, label: string) => {
      const newMessage = createLocalChatMessage(
        "stkmsg",
        identityRef.current,
        isHostModeRef.current,
        {
          text: (label || "Sticker").slice(0, 60),
          stickerUrl,
        }
      );
      setMessages((prev) => [...prev, newMessage]);
      broadcastChat(newMessage);
    },
    [broadcastChat]
  );

  const handleSendPhoto = useCallback(
    (imageUrl: string, caption: string) => {
      const newMessage = createLocalChatMessage(
        "imgmsg",
        identityRef.current,
        isHostModeRef.current,
        {
          text: caption.trim().slice(0, 240) || PHOTO_MESSAGE_FALLBACK_TEXT,
          imageUrl,
        }
      );
      setMessages((prev) => [...prev, newMessage]);
      broadcastChat(newMessage);
    },
    [broadcastChat]
  );

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const currentIdentity = identityRef.current;
      const reaction: RoomReaction = {
        id: `react-${currentIdentity.id}-${Date.now()}`,
        emoji,
        senderName: currentIdentity.name,
      };
      pushFloatingReaction(reaction);
      broadcastReaction(reaction);
    },
    [pushFloatingReaction, broadcastReaction]
  );

  const handleClearChat = useCallback(() => {
    if (!isHostModeRef.current) return;
    setMessages([]);
    broadcastClearChat();
    showToast("Room chat cleared", "info");
  }, [broadcastClearChat]);

  const clearListenerHint = useCallback(() => {
    if (listenerHintTimerRef.current !== null) {
      window.clearTimeout(listenerHintTimerRef.current);
      listenerHintTimerRef.current = null;
    }
    setListenerHint(null);
  }, []);

  const handleJoinSeat = useCallback(
    async (targetSeatIndex: number) => {
      const activeId = identityRef.current.id;
      if (!voice.canPlaybackAudio) {
        void unlockAudio();
      }
      clearListenerHint();
      setSeatSelection({ identityId: activeId, index: targetSeatIndex });
      const ok = await claimVoiceSeat(targetSeatIndex);
      if (!ok) {
        setSeatSelection((prev) =>
          prev?.identityId === activeId && prev.index === targetSeatIndex
            ? null
            : prev
        );
        showToast(
          "Could not join voice seat — check connection or microphone permissions.",
          "warning"
        );
      }
    },
    [voice.canPlaybackAudio, unlockAudio, clearListenerHint, claimVoiceSeat]
  );

  const handleStepDown = useCallback(() => {
    setSeatSelection(null);
    void stepDownToListener();
    showToast("Moved to listen-only mode", "info");
  }, [stepDownToListener]);

  const handleMicAction = useCallback(async () => {
    if (typeof seatIndex === "number") {
      const ok = await toggleMute();
      if (!ok) {
        showToast(
          "Allow microphone access in your browser settings to speak.",
          "warning"
        );
      }
      return;
    }
    if (listenerHintTimerRef.current !== null) {
      window.clearTimeout(listenerHintTimerRef.current);
    }
    setListenerHint("Listen-only mode — tap any empty + seat to sit & talk.");
    listenerHintTimerRef.current = window.setTimeout(() => {
      listenerHintTimerRef.current = null;
      setListenerHint(null);
    }, 3200);
  }, [seatIndex, toggleMute]);

  const handleReconnectVoice = useCallback(() => {
    if (typeof seatIndex === "number") {
      void claimVoiceSeat(seatIndex);
    } else {
      void joinAsListener();
    }
  }, [seatIndex, claimVoiceSeat, joinAsListener]);

  const handleToggleHostMode = useCallback(() => {
    if (!isHostModeRef.current) {
      claimController();
      showToast("You now control video playback", "success");
    }
  }, [claimController]);

  const handleOpenAdminPanel = useCallback(() => {
    setDrawerTab("controls");
    setDrawerOpen(true);
  }, []);

  const handleOpenMenuDrawer = useCallback(() => {
    setDrawerOpen(true);
  }, []);

  const handleOpenAccountModal = useCallback(() => {
    setAccountModalMode("switch");
    setAccountModalOpen(true);
  }, []);

  const handleRequestLeave = useCallback(() => {
    setConfirmEndRoom(false);
    setLeaveModalOpen(true);
  }, []);

  const handleTogglePlayerMute = useCallback(() => {
    setIsPlayerMuted((prev) => !prev);
  }, []);

  const handleVolumeChange = useCallback((nextVolume: number) => {
    setVolume(Math.max(0, Math.min(100, nextVolume)));
  }, []);

  const handleRetryMedia = useCallback(() => {
    const resumeAt = playbackTimeRef.current;
    if (resumeAt > 0) {
      setSeekCommand((prev) => ({
        time: resumeAt,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
    showToast("Reloading video stream...", "info", 2000);
  }, []);

  const handleOpenSourcePicker = useCallback(() => {
    if (!isHostModeRef.current) {
      setDrawerTab("controls");
      setDrawerOpen(true);
      return;
    }
    setMoviePickerOpen(true);
  }, []);

  const handleUnlockAudio = useCallback(() => {
    void unlockAudio();
  }, [unlockAudio]);

  const handleOpenAppMode = useCallback(() => {
    setDrawerOpen(false);
    setAppPromptOpen(true);
  }, []);

  const handleToggleDocFullscreen = useCallback(() => {
    void toggleDocumentFullscreen();
  }, []);

  const handleChangeDisplayName = (newName: string) => {
    updateTabIdentityName(newName);
  };

  const handleConfirmLeave = () => {
    setLeaveModalOpen(false);
    setConfirmEndRoom(false);
    setIsPlaying(false);
    playerControlRef.current?.stopAllMedia();
    void leaveVoice();
    router.push("/");
  };

  const handleEndRoom = async () => {
    if (!confirmEndRoom) {
      setConfirmEndRoom(true);
      return;
    }
    setLeaveModalOpen(false);
    setConfirmEndRoom(false);
    setIsPlaying(false);
    playerControlRef.current?.stopAllMedia();
    void leaveVoice();
    broadcastRoomEnded();
    await endRoomOnServer(initialRoom.code);
    showToast("Room closed for everyone", "info");
    router.push("/");
  };

  const isSignedIn =
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const showRoomAuthGate =
    sessionChecked && !isSignedIn && !dismissedAuthPrompt;

  const compactVoiceForTyping =
    (isMobileViewport && isChatFocused) || isKeyboardOpen;

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-[#07090F] text-white">
      {/* Static compositor-cheap radial-gradient backdrop behind obsidian liquid glass surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: [
            "radial-gradient(560px circle at 10% 6%, rgba(56, 189, 248, 0.1), transparent 68%)",
            "radial-gradient(600px circle at 90% 72%, rgba(148, 163, 184, 0.085), transparent 68%)",
          ].join(", "),
        }}
      />

      <RoomHeader
        roomName={initialRoom.name}
        roomCode={initialRoom.code}
        identity={identity}
        participants={mergedParticipants}
        isHostMode={isController}
        syncMode={syncMode}
        isStandalone={pwa.isStandalone}
        isDocFullscreen={pwa.isDocFullscreen}
        canDocFullscreen={
          pwa.platform !== "ios-safari" && pwa.platform !== "ios-other"
        }
        onToggleHostMode={handleToggleHostMode}
        onClearChat={handleClearChat}
        onOpenMenuDrawer={handleOpenMenuDrawer}
        onOpenAccountModal={handleOpenAccountModal}
        onRequestLeave={handleRequestLeave}
        onOpenAppMode={handleOpenAppMode}
        onToggleDocFullscreen={handleToggleDocFullscreen}
      />

      {/* Single Semantic <main>: full-width vertical theater stack (Video -> Seats -> Chat) */}
      <main className="min-h-0 flex-1 overflow-hidden px-safe">
        <div className="mx-auto flex h-full w-full max-w-[1280px] min-h-0 flex-col gap-2 px-2 pb-1.5 pt-1 sm:gap-2.5 sm:px-4 sm:pb-2 sm:pt-2 md:gap-3 md:px-5 lg:px-6">
          {/* Top Stage: Full-width Video Player */}
          <div className="shrink-0 w-full">
            <VideoPlayer
              movie={currentMovie}
              isPlaying={isPlaying}
              duration={duration}
              seekCommand={seekCommand}
              volume={volume}
              isMuted={isPlayerMuted}
              syncMode={syncMode}
              isController={isController}
              controllerName={controllerInfo?.name}
              playerControlRef={playerControlRef}
              onPlaybackChange={handlePlaybackChange}
              onTimeChange={handlePlayerTimeUpdate}
              onDurationChange={setDuration}
              onSeek={handleSeek}
              onExternalSeek={handleExternalSeek}
              onVidSrcReadyChange={setVidsrcReady}
              onSwitchCinemaProvider={handleSwitchCinemaProvider}
              onToggleMute={handleTogglePlayerMute}
              onVolumeChange={handleVolumeChange}
              onRetryMedia={handleRetryMedia}
              onOpenSourcePicker={handleOpenSourcePicker}
              onOpenAdminPanel={handleOpenAdminPanel}
            />
          </div>

          {/* Sitting Seats (Voice Lounge) right below the video */}
          <div className="shrink-0 w-full">
            <VoiceChat
              participants={mergedParticipants}
              voiceStatus={voice.status}
              voiceError={voice.errorMessage}
              canPlaybackAudio={voice.canPlaybackAudio}
              isSeated={typeof seatIndex === "number"}
              isMuted={voice.isMuted}
              listenerHint={listenerHint}
              compactWhenTyping={compactVoiceForTyping}
              onJoinSeat={handleJoinSeat}
              onStepDown={handleStepDown}
              onToggleMute={handleMicAction}
              onReconnectVoice={handleReconnectVoice}
              onUnlockAudio={handleUnlockAudio}
              onDismissError={clearError}
            />
          </div>

          {/* Message Box right below sitting seats with independent scrolling */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[20px] border border-white/[0.1] bg-[rgba(12,16,28,0.48)] px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] sm:px-4 sm:py-2.5">
            <RoomChat
              messages={messages}
              reactions={reactions}
              roomName={initialRoom.name}
              className="min-h-0 flex-1"
            />
          </div>
        </div>
      </main>

      {/* Bottom Action Dock (Speaker, Mic, Chat+Stickers, Video Queue, 4-square Menu) */}
      <RoomActionDock
        roomCode={initialRoom.code}
        identity={identity}
        isVideoMuted={isPlayerMuted}
        voiceStatus={voice.status}
        isSeated={typeof seatIndex === "number"}
        isMicMuted={voice.isMuted}
        isController={isController}
        controllerName={controllerInfo?.name}
        onToggleVideoMute={handleTogglePlayerMute}
        onMicAction={handleMicAction}
        onSendMessage={handleSendMessage}
        onSendSticker={handleSendSticker}
        onSendPhoto={handleSendPhoto}
        onSendReaction={handleSendReaction}
        onOpenMoviePicker={handleOpenSourcePicker}
        onLockedMoviePicker={handleOpenAdminPanel}
        onOpenRoomDrawer={handleOpenMenuDrawer}
        onOpenAccountSwitch={handleOpenAccountModal}
        onChatFocusChange={setIsChatFocused}
      />

      <AccountLoginModal
        isOpen={accountModalOpen || showRoomAuthGate}
        identity={identity}
        initialMode={accountModalMode}
        onClose={() => {
          setAccountModalOpen(false);
          if (showRoomAuthGate) {
            setDismissedAuthPrompt(true);
          }
        }}
        onAuthSuccess={() => setDismissedAuthPrompt(true)}
      />

      {/* 4-Square Room Menu Drawer inside GlassSheetModal */}
      <GlassSheetModal
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        labelledBy="room-menu-title"
        maxWidthClassName="max-w-lg"
        showDragHandle
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="room-menu-title" className="text-base font-semibold text-white">
            Room Menu
          </h2>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close room menu"
            className="liquid-glass-pill liquid-press flex h-10 w-10 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="liquid-glass-well mt-3 grid grid-cols-3 gap-1.5 rounded-2xl p-1">
          {[
            { id: "controls" as const, label: "Controls" },
            {
              id: "participants" as const,
              label: `People (${mergedParticipants.length})`,
            },
            { id: "settings" as const, label: "Settings" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDrawerTab(item.id)}
              className={cn(
                "liquid-press min-h-[38px] rounded-xl px-2 text-xs font-semibold",
                drawerTab === item.id
                  ? "liquid-btn-primary text-[#07090F]"
                  : "text-[#A1A1AA] hover:text-white"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-4">
          {drawerTab === "controls" && (
            <>
              <HostControls
                isPlaying={isPlaying}
                isController={isController}
                controllerName={controllerInfo?.name}
                currentMovieTitle={currentMovie.title}
                participants={mergedParticipants}
                onTogglePlay={() => handlePlaybackChange(!isPlaying)}
                onSeekBackward={() => handleSeek(playbackTimeRef.current - 10)}
                onSeekForward={() => handleSeek(playbackTimeRef.current + 10)}
                onOpenMoviePicker={() => {
                  setDrawerOpen(false);
                  setMoviePickerOpen(true);
                }}
                onTakeControl={handleToggleHostMode}
                onHandOffControl={(p) => {
                  handOffController({
                    controllerId: p.id,
                    controllerName: p.name,
                  });
                  showToast(`Passed video control to ${p.name}`, "success");
                }}
              />

              {isSeated && (
                <button
                  type="button"
                  title="Step down from your voice seat and stay in listen-only mode"
                  onClick={() => {
                    handleStepDown();
                    setDrawerOpen(false);
                  }}
                  className="liquid-press flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-950/60 text-sm font-semibold text-amber-100 hover:bg-amber-900/70"
                >
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                  <span>Step Down to Listen Only</span>
                </button>
              )}

              <MorePanel
                roomName={initialRoom.name}
                roomCode={initialRoom.code}
                currentMovieTitle={currentMovie.title}
                isController={isController}
                onClearChat={() => {
                  handleClearChat();
                  setDrawerOpen(false);
                }}
              />
            </>
          )}

          {drawerTab === "participants" && (
            <ParticipantsPanel
              participants={mergedParticipants}
              roomCode={initialRoom.code}
            />
          )}

          {drawerTab === "settings" && (
            <SettingsPanel
              identityId={identity.id}
              displayName={identity.name}
              avatarUrl={identity.avatarUrl}
              initials={identity.initials}
              avatarColor={identity.avatarColor}
              bio={identity.bio}
              favoritePlace={identity.favoritePlace}
              onChangeDisplayName={handleChangeDisplayName}
              onOpenAccountModal={(mode) => {
                setDrawerOpen(false);
                setAccountModalMode(mode);
                setAccountModalOpen(true);
              }}
              isHostMode={isController}
              onToggleHostMode={handleToggleHostMode}
              lowLatencyAudio={noiseSuppression}
              onToggleLowLatencyAudio={() => {
                setNoiseSuppression((prev) => {
                  const next = !prev;
                  showToast(
                    next
                      ? "Voice noise suppression enabled"
                      : "Voice noise suppression off",
                    "info"
                  );
                  return next;
                });
              }}
              syncMode={syncMode}
              voiceStatus={voice.status}
              isStandalone={pwa.isStandalone}
              onOpenAppMode={handleOpenAppMode}
            />
          )}
        </div>
      </GlassSheetModal>

      <MediaSourceModal
        isOpen={moviePickerOpen}
        roomCode={initialRoom.code}
        currentMovie={currentMovie}
        onClose={() => setMoviePickerOpen(false)}
        onSelectMovie={handleSelectMovie}
      />

      <AppFullscreenPrompt
        isOpen={appPromptOpen}
        onClose={() => setAppPromptOpen(false)}
      />

      {/* Leave Room Confirmation GlassSheetModal (calm Leave Room + red 2-step End Room for Host) */}
      <GlassSheetModal
        isOpen={leaveModalOpen}
        onClose={() => {
          setLeaveModalOpen(false);
          setConfirmEndRoom(false);
        }}
        labelledBy="leave-room-title"
        maxWidthClassName="max-w-sm"
        showDragHandle
      >
        <h2 id="leave-room-title" className="text-lg font-semibold text-white">
          Leave Watch Room?
        </h2>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          You will exit <span className="text-white">{initialRoom.name}</span> (
          <span className="font-mono">{initialRoom.code}</span>) and return to the
          Imaginé home screen.
        </p>
        <div className="mt-5 flex flex-col gap-2.5">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                setLeaveModalOpen(false);
                setConfirmEndRoom(false);
              }}
              className="liquid-btn-primary liquid-press min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-semibold"
            >
              Stay in Room
            </button>
            <button
              type="button"
              onClick={handleConfirmLeave}
              className="liquid-glass-pill liquid-press min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-semibold text-white hover:border-white/30"
            >
              Leave Room
            </button>
          </div>
          {isController && (
            <button
              type="button"
              onClick={() => void handleEndRoom()}
              className={cn(
                "liquid-press inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold text-white",
                confirmEndRoom
                  ? "border-rose-300/60 bg-rose-600 shadow-[0_8px_24px_rgba(225,29,72,0.5)] hover:bg-rose-500"
                  : "border-rose-400/40 bg-rose-600/80 shadow-[0_6px_18px_rgba(225,29,72,0.3)] hover:bg-rose-600"
              )}
            >
              {confirmEndRoom && (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {confirmEndRoom
                  ? "Tap again to end for everyone"
                  : "End Room (Close Code for Everyone)"}
              </span>
            </button>
          )}
        </div>
      </GlassSheetModal>

      {/* Host Closed Room Notice GlassSheetModal for remote participants */}
      <GlassSheetModal
        isOpen={roomEndedModalOpen}
        onClose={() => router.push("/")}
        labelledBy="room-ended-title"
        maxWidthClassName="max-w-sm"
        dismissDisabled
        showDragHandle={false}
      >
        <div className="text-center">
          <div className="liquid-glass-slot mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-rose-300">
            <Tv className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="room-ended-title" className="mt-3 text-lg font-semibold text-white">
            Room Ended by Host
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#A1A1AA]">
            <span className="text-white">{initialRoom.name}</span> (
            <span className="font-mono">{initialRoom.code}</span>) has been closed
            by the host. Thanks for watching together!
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="liquid-btn-primary liquid-press mt-5 inline-flex min-h-[46px] w-full items-center justify-center rounded-full px-5 text-sm font-semibold"
          >
            Back to Home
          </button>
        </div>
      </GlassSheetModal>
    </div>
  );
}
