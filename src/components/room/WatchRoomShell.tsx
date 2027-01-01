"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { Headphones, X } from "lucide-react";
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
import { buildCinemaEmbedUrl, detectCinemaProvider, supportsRemoteCinemaSync } from "@/lib/vidsrc";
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
import { MediaSourceModal } from "@/components/room/MediaSourceModal";
import { AccountLoginModal } from "@/components/auth/AccountLoginModal";
import { AppFullscreenPrompt } from "@/components/pwa/AppFullscreenPrompt";
import {
  MorePanel,
  ParticipantsPanel,
  SettingsPanel,
} from "@/components/room/RoomSecondaryViews";
import { toggleDocumentFullscreen, usePwaStatus } from "@/lib/pwa";
import { cn } from "@/lib/utils";

interface WatchRoomShellProps {
  roomId: string;
  initialName?: string;
  initialMovieId?: string;
  initialHost?: boolean;
}

type DrawerSection = "controls" | "participants" | "settings";

function canonicalId(id: string): string {
  return id.startsWith("acct_") ? id.split(":")[0] : id;
}

export function WatchRoomShell({
  roomId,
  initialName,
  initialMovieId,
  initialHost = true,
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

  const initialMovie = useMemo(
    () =>
      DEMO_MOVIES.find((m) => m.id === initialRoom.currentMovieId) ??
      DEMO_MOVIES[0],
    [initialRoom.currentMovieId]
  );

  const identity = useSyncExternalStore(
    subscribeTabIdentity,
    getTabIdentitySnapshot,
    getTabIdentityServerSnapshot
  );

  const [sessionChecked, setSessionChecked] = useState(false);
  const [dismissedAuthPrompt, setDismissedAuthPrompt] = useState(false);

  const [currentMovie, setCurrentMovie] = useState<DemoMovie>(initialMovie);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [duration, setDuration] = useState<number>(initialMovie.durationSeconds);
  const [seekCommand, setSeekCommand] = useState<SeekCommand | null>(null);
  const [volume] = useState<number>(85);
  const [isPlayerMuted, setIsPlayerMuted] = useState<boolean>(false);
  const [seatIndex, setSeatIndex] = useState<number | undefined>(undefined);
  const [listenerHint, setListenerHint] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<RoomReaction[]>([]);

  const [moviePickerOpen, setMoviePickerOpen] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerSection>("controls");
  const [leaveModalOpen, setLeaveModalOpen] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [accountModalMode, setAccountModalMode] = useState<"switch" | "edit">("switch");
  const [appPromptOpen, setAppPromptOpen] = useState<boolean>(false);
  const [quality, setQuality] = useState<string>("1080p");
  const [lowLatencyAudio, setLowLatencyAudio] = useState<boolean>(true);
  const [vidsrcReady, setVidsrcReady] = useState<boolean>(false);

  const pwa = usePwaStatus();

  const activeBlobUrlRef = useRef<string | null>(null);
  const playerControlRef = useRef<VideoPlayerHandle | null>(null);
  const playbackTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const isHostModeRef = useRef<boolean>(initialHost);
  const identityRef = useRef(identity);
  const durationRef = useRef<number>(initialMovie.durationSeconds);
  const currentMovieRef = useRef<DemoMovie>(initialMovie);
  const lastLocalControlAtRef = useRef<number>(0);
  const listenerHintTimerRef = useRef<number | null>(null);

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
    noiseSuppression: lowLatencyAudio,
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
    if (
      payload.movieId &&
      payload.movieId !== currentMovieRef.current.id
    ) {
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
      if (curMovie.sourceType === "vidsrc" && !supportsRemoteCinemaSync(curProvider)) {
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
    if (incoming.sourceType === "vidsrc" && !supportsRemoteCinemaSync(incomingProvider)) {
      return;
    }
    if (state.fromHydration || Math.abs(playbackTimeRef.current - syncedTime) > 4.0) {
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
      currentMovie.vidsrcMeta?.provider ?? detectCinemaProvider(currentMovie.streamUrl);
    const isSyncedVidSrc =
      currentMovie.sourceType === "vidsrc" && curProvider === "vidsrc";
    const isSyncedCinema =
      currentMovie.sourceType === "vidsrc" && supportsRemoteCinemaSync(curProvider);
    const canHeartbeatCinema =
      currentMovie.sourceType !== "vidsrc" || (isSyncedCinema && (!isSyncedVidSrc || vidsrcReady));
    if (!isController || !isHeartbeatLeader || !isPlaying || !canHeartbeatCinema) {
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
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoviePickerOpen(false);
        setDrawerOpen(false);
        setLeaveModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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
      const clamped = Math.max(0, Math.min(maxDuration || timeSeconds, timeSeconds));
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
      const now = new Date();
      const formattedTime = now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      const currentIdentity = identityRef.current;

      const newMessage: ChatMessage = {
        id: `msg-${currentIdentity.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: currentIdentity.id,
        senderName: currentIdentity.name,
        senderInitials: currentIdentity.initials,
        avatarColor: currentIdentity.avatarColor,
        text,
        timestamp: formattedTime,
        isHost: isHostModeRef.current,
      };
      setMessages((prev) => [...prev, newMessage]);
      broadcastChat(newMessage);
    },
    [broadcastChat]
  );

  const handleSendSticker = useCallback(
    (stickerUrl: string, label: string) => {
      const now = new Date();
      const formattedTime = now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      const currentIdentity = identityRef.current;

      const newMessage: ChatMessage = {
        id: `stkmsg-${currentIdentity.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: currentIdentity.id,
        senderName: currentIdentity.name,
        senderInitials: currentIdentity.initials,
        avatarColor: currentIdentity.avatarColor,
        text: (label || "Sticker").slice(0, 60),
        stickerUrl,
        timestamp: formattedTime,
        isHost: isHostModeRef.current,
      };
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
    setMessages([]);
    broadcastClearChat();
  }, [broadcastClearChat]);

  const clearListenerHint = useCallback(() => {
    if (listenerHintTimerRef.current !== null) {
      window.clearTimeout(listenerHintTimerRef.current);
      listenerHintTimerRef.current = null;
    }
    setListenerHint(null);
  }, []);

  const handleJoinSeat = useCallback(
    (targetSeatIndex: number) => {
      if (!voice.canPlaybackAudio) {
        void unlockAudio();
      }
      clearListenerHint();
      setSeatIndex(targetSeatIndex);
      void claimVoiceSeat(targetSeatIndex);
    },
    [voice.canPlaybackAudio, unlockAudio, clearListenerHint, claimVoiceSeat]
  );

  const handleStepDown = useCallback(() => {
    setSeatIndex(undefined);
    void stepDownToListener();
  }, [stepDownToListener]);

  const handleMicAction = useCallback(() => {
    if (typeof seatIndex === "number") {
      void toggleMute();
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

  const handleToggleHostMode = useCallback(() => {
    if (!isHostModeRef.current) {
      claimController();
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
    setLeaveModalOpen(true);
  }, []);

  const handleTogglePlayerMute = useCallback(() => {
    setIsPlayerMuted((prev) => !prev);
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
    setIsPlaying(false);
    playerControlRef.current?.stopAllMedia();
    void leaveVoice();
    router.push("/");
  };

  const handleEndRoom = async () => {
    setLeaveModalOpen(false);
    setIsPlaying(false);
    playerControlRef.current?.stopAllMedia();
    void leaveVoice();
    await endRoomOnServer(initialRoom.code);
    router.push("/");
  };

  const isSignedIn =
    identity.id !== "user-pending" &&
    identity.id.startsWith("acct_") &&
    identity.hasConfirmedName;

  const showRoomAuthGate =
    sessionChecked && !isSignedIn && !dismissedAuthPrompt;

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
        canDocFullscreen={pwa.platform !== "ios-safari" && pwa.platform !== "ios-other"}
        onToggleHostMode={handleToggleHostMode}
        onClearChat={handleClearChat}
        onOpenMenuDrawer={handleOpenMenuDrawer}
        onOpenAccountModal={handleOpenAccountModal}
        onRequestLeave={handleRequestLeave}
        onOpenAppMode={handleOpenAppMode}
        onToggleDocFullscreen={handleToggleDocFullscreen}
      />

      <div className="relative flex flex-1 min-h-0 flex-col px-safe">
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col px-2.5 pb-2 pt-1 sm:px-4 md:px-5 lg:px-6 sm:pb-3 sm:pt-2">
        <div className="flex flex-1 min-h-0 flex-col gap-2.5 lg:grid lg:grid-cols-12 lg:gap-4 xl:gap-6">
          {/* Pinned theater block: Video + Voice seats stay fixed in view and never get cut off when scrolling messages */}
          <div className="min-w-0 shrink-0 space-y-2.5 lg:col-span-8 lg:flex lg:min-h-0 lg:flex-col lg:justify-start lg:overflow-y-auto no-scrollbar">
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
              onOpenSourcePicker={handleOpenSourcePicker}
              onOpenAdminPanel={handleOpenAdminPanel}
            />

            <VoiceChat
              participants={mergedParticipants}
              voiceStatus={voice.status}
              voiceError={voice.errorMessage}
              canPlaybackAudio={voice.canPlaybackAudio}
              isSeated={typeof seatIndex === "number"}
              listenerHint={listenerHint}
              onJoinSeat={handleJoinSeat}
              onStepDown={handleStepDown}
              onReconnectVoice={() => {
                if (typeof seatIndex === "number") {
                  void claimVoiceSeat(seatIndex);
                } else {
                  void joinAsListener();
                }
              }}
              onUnlockAudio={handleUnlockAudio}
              onDismissError={clearError}
            />
          </div>

          {/* Independently scrollable chat column */}
          <div className="flex min-w-0 flex-1 min-h-0 flex-col lg:col-span-4 lg:h-full">
            <RoomChat
              messages={messages}
              reactions={reactions}
              roomName={initialRoom.name}
              className="flex-1 min-h-0"
            />
          </div>
        </div>
        </main>
      </div>

      {/* Bottom Action Dock (Speaker, Mic, Chat+Stickers, Video Queue, 4-square Menu) */}
      <RoomActionDock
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
        onSendReaction={handleSendReaction}
        onOpenMoviePicker={handleOpenSourcePicker}
        onLockedMoviePicker={handleOpenAdminPanel}
        onOpenRoomDrawer={handleOpenMenuDrawer}
        onOpenAccountSwitch={handleOpenAccountModal}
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

      {/* 4-Square Room Drawer (Host Controls, Participants, Name & Settings) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Room controls and settings"
          className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="liquid-glass-elevated animate-sheet-in w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-[28px] p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] sm:rounded-[28px] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Room Menu</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close room menu"
                className="liquid-glass-pill liquid-press flex h-9 w-9 items-center justify-center rounded-full text-[#A1A1AA] hover:text-white"
              >
                <X className="h-4 w-4" />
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
                    onTakeControl={claimController}
                    onHandOffControl={(p) => {
                      handOffController({
                        controllerId: p.id,
                        controllerName: p.name,
                      });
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
                      className="liquid-press flex w-full min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-950/60 text-sm font-semibold text-amber-100 hover:bg-amber-900/70"
                    >
                      <Headphones className="h-4 w-4" aria-hidden="true" />
                      Step Down to Listen Only
                    </button>
                  )}

                  <MorePanel
                    roomName={initialRoom.name}
                    roomCode={initialRoom.code}
                    currentMovieTitle={currentMovie.title}
                    isController={isController}
                    onOpenMoviePicker={() => {
                      setDrawerOpen(false);
                      setMoviePickerOpen(true);
                    }}
                    onClearChat={() => {
                      handleClearChat();
                      setDrawerOpen(false);
                    }}
                    onRequestLeave={() => {
                      setDrawerOpen(false);
                      setLeaveModalOpen(true);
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
                  quality={quality}
                  onChangeQuality={setQuality}
                  lowLatencyAudio={lowLatencyAudio}
                  onToggleLowLatencyAudio={() => setLowLatencyAudio((prev) => !prev)}
                  syncMode={syncMode}
                  voiceStatus={voice.status}
                  isStandalone={pwa.isStandalone}
                  onOpenAppMode={handleOpenAppMode}
                />
              )}
            </div>
          </div>
        </div>
      )}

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

      {/* Leave Room Confirmation Modal */}
      {leaveModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-room-title"
          className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLeaveModalOpen(false);
          }}
        >
          <div className="liquid-glass-elevated animate-sheet-in w-full max-w-sm rounded-t-[28px] p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] sm:rounded-[28px] sm:p-6">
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
                  onClick={() => setLeaveModalOpen(false)}
                  className="liquid-glass-pill liquid-press min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Stay in Room
                </button>
                <button
                  type="button"
                  onClick={handleConfirmLeave}
                  className="liquid-press min-h-[44px] flex-1 rounded-full border border-rose-400/40 bg-rose-600/90 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(225,29,72,0.35)] hover:bg-rose-500"
                >
                  Leave Room
                </button>
              </div>
              {isController && (
                <button
                  type="button"
                  onClick={() => void handleEndRoom()}
                  className="liquid-press min-h-[40px] w-full rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-zinc-300 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  End Room (Close Code for Everyone)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
