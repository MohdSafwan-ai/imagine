"use client";

import { memo, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronUp,
  Crown,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CinemaProvider, DemoMovie } from "@/types";
import type { SyncTransportMode } from "@/lib/realtime/useRoomSync";
import { showToast } from "@/lib/toast";
import {
  detectCinemaProvider,
  extractNumericTmdbId,
  supportsRemoteCinemaSync,
} from "@/lib/vidsrc";
import { cn, formatDuration } from "@/lib/utils";

export interface SeekCommand {
  time: number;
  seq: number;
}

export interface VideoPlayerHandle {
  stopAllMedia: () => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (vol: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      videoId: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface VideoPlayerProps {
  movie: DemoMovie;
  isPlaying: boolean;
  duration: number;
  seekCommand: SeekCommand | null;
  volume: number;
  isMuted: boolean;
  syncMode: SyncTransportMode;
  isController: boolean;
  controllerName?: string;
  playerControlRef?: React.RefObject<VideoPlayerHandle | null>;
  onPlaybackChange: (playing: boolean) => void;
  onTimeChange: (timeSeconds: number) => void;
  onDurationChange: (durationSeconds: number) => void;
  onSeek: (timeSeconds: number) => void;
  onExternalSeek?: (timeSeconds: number) => void;
  onVidSrcReadyChange?: (ready: boolean) => void;
  onSwitchCinemaProvider?: (provider: CinemaProvider) => void;
  onToggleMute: () => void;
  onVolumeChange?: (volume: number) => void;
  onRetryMedia?: () => void;
  onOpenSourcePicker: () => void;
  onOpenAdminPanel?: () => void;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitVideoElement extends HTMLVideoElement {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
}

function getActiveFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function detectPipSupport(video: HTMLVideoElement | null): boolean {
  if (typeof document === "undefined" || !video) return false;
  if (video.disablePictureInPicture) return false;
  const webkitVideo = video as WebkitVideoElement;
  if (
    typeof webkitVideo.webkitSupportsPresentationMode === "function" &&
    webkitVideo.webkitSupportsPresentationMode("picture-in-picture") &&
    typeof webkitVideo.webkitSetPresentationMode === "function"
  ) {
    return true;
  }
  return Boolean(
    document.pictureInPictureEnabled &&
      typeof video.requestPictureInPicture === "function"
  );
}

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("SSR"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) resolve(window.YT);
    };
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

function buildInitialCinemaUrl(
  streamUrl: string,
  provider: CinemaProvider,
  currentTime: number,
  autoplay: boolean
): string {
  try {
    const parsed = new URL(streamUrl);
    const safeSec =
      Number.isFinite(currentTime) && currentTime >= 3
        ? Math.floor(currentTime)
        : 0;

    if (provider === "cinesrc") {
      parsed.searchParams.set("autoplay", autoplay ? "true" : "false");
      parsed.searchParams.set("continueprompt", "false");
      if (safeSec > 0) {
        parsed.searchParams.set("t", String(safeSec));
      } else {
        parsed.searchParams.delete("t");
      }
      return parsed.toString();
    }

    if (provider === "vidsrc") {
      if (safeSec > 0 && !parsed.searchParams.has("startAt")) {
        parsed.searchParams.set("startAt", String(safeSec));
      }
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return streamUrl;
  }
}

function CinemaEmbedFrame({
  frameRef,
  title,
  streamUrl,
  provider,
  syncTime,
  autoPlay,
  isReady,
}: {
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  title: string;
  streamUrl: string;
  provider: CinemaProvider;
  syncTime: number;
  autoPlay: boolean;
  isReady: boolean;
}) {
  const [iframeSrc, setIframeSrc] = useState(() =>
    buildInitialCinemaUrl(streamUrl, provider, syncTime, autoPlay)
  );

  // If a remote seek arrives BEFORE the embed iframe reports ready, reload at the target timestamp
  useEffect(() => {
    if (isReady || !supportsRemoteCinemaSync(provider) || syncTime < 3) {
      return;
    }
    const timer = window.setTimeout(() => {
      setIframeSrc(buildInitialCinemaUrl(streamUrl, provider, syncTime, autoPlay));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isReady, provider, streamUrl, syncTime, autoPlay]);

  return (
    <iframe
      ref={frameRef}
      title={title}
      src={iframeSrc}
      sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      referrerPolicy="origin"
      allowFullScreen
      className="h-full w-full border-0 bg-black"
    />
  );
}

interface PlaybackScrubberHandle {
  updateTime: (timeSeconds: number) => void;
  isScrubbing: () => boolean;
}

const PlaybackScrubber = memo(function PlaybackScrubber({
  safeDuration,
  disabled = false,
  onSeek,
  scrubberRef,
}: {
  safeDuration: number;
  disabled?: boolean;
  onSeek: (timeSeconds: number) => void;
  scrubberRef: React.RefObject<PlaybackScrubberHandle | null>;
}) {
  const timeTextRef = useRef<HTMLSpanElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const isScrubbingRef = useRef(false);
  const latestTimeRef = useRef(0);
  const safeDurationRef = useRef(safeDuration);

  const paintScrubber = useCallback((timeSeconds: number, dur: number) => {
    const safeTime = Math.max(0, Number.isFinite(timeSeconds) ? timeSeconds : 0);
    if (timeTextRef.current) {
      timeTextRef.current.textContent = formatDuration(safeTime);
    }
    const maxVal = Math.max(1, dur);
    const clamped = Math.min(safeTime, maxVal);
    const pct = dur > 0 ? Math.min(100, Math.max(0, (safeTime / dur) * 100)) : 0;
    if (rangeRef.current) {
      rangeRef.current.value = String(clamped);
      rangeRef.current.style.background = `linear-gradient(to right, #FFFFFF 0%, #FFFFFF ${pct}%, rgba(255,255,255,0.22) ${pct}%, rgba(255,255,255,0.22) 100%)`;
    }
  }, []);

  useEffect(() => {
    safeDurationRef.current = safeDuration;
    paintScrubber(latestTimeRef.current, safeDuration);
  }, [safeDuration, paintScrubber]);

  useImperativeHandle(
    scrubberRef,
    () => ({
      updateTime(timeSeconds: number) {
        latestTimeRef.current = timeSeconds;
        if (!isScrubbingRef.current) {
          paintScrubber(timeSeconds, safeDurationRef.current);
        }
      },
      isScrubbing() {
        return isScrubbingRef.current;
      },
    }),
    [paintScrubber]
  );

  return (
    <div className="flex items-center gap-2.5">
      <span
        ref={timeTextRef}
        className="w-10 shrink-0 font-mono text-[11px] text-[#E4E4E7]"
      >
        0:00
      </span>
      <input
        ref={rangeRef}
        type="range"
        aria-label={disabled ? "Timeline locked to host" : "Seek timeline"}
        disabled={disabled}
        min={0}
        max={Math.max(1, safeDuration)}
        defaultValue={0}
        onMouseDown={() => {
          if (disabled) return;
          isScrubbingRef.current = true;
        }}
        onTouchStart={() => {
          if (disabled) return;
          isScrubbingRef.current = true;
        }}
        onChange={(e) => {
          if (disabled) return;
          const val = Number(e.target.value);
          paintScrubber(val, safeDurationRef.current);
          if (!isScrubbingRef.current) {
            latestTimeRef.current = val;
            onSeek(val);
          }
        }}
        onMouseUp={(e) => {
          if (disabled) return;
          isScrubbingRef.current = false;
          const val = Number(e.currentTarget.value);
          latestTimeRef.current = val;
          paintScrubber(val, safeDurationRef.current);
          onSeek(val);
        }}
        onTouchEnd={(e) => {
          if (disabled) return;
          isScrubbingRef.current = false;
          const val = Number(e.currentTarget.value);
          latestTimeRef.current = val;
          paintScrubber(val, safeDurationRef.current);
          onSeek(val);
        }}
        onTouchCancel={() => {
          isScrubbingRef.current = false;
          paintScrubber(latestTimeRef.current, safeDurationRef.current);
        }}
        className={cn(
          "wt-range w-full",
          disabled && "cursor-not-allowed opacity-55"
        )}
        style={{
          background: "rgba(255,255,255,0.22)",
          borderRadius: "9999px",
          height: "4px",
        }}
      />
      <span className="w-10 shrink-0 text-right font-mono text-[11px] text-[#A1A1AA]">
        {formatDuration(safeDuration)}
      </span>
    </div>
  );
});

export const VideoPlayer = memo(function VideoPlayer({
  movie,
  isPlaying,
  duration,
  seekCommand,
  volume,
  isMuted,
  syncMode,
  isController,
  controllerName,
  playerControlRef,
  onPlaybackChange,
  onTimeChange,
  onDurationChange,
  onSeek,
  onExternalSeek,
  onVidSrcReadyChange,
  onSwitchCinemaProvider,
  onToggleMute,
  onVolumeChange,
  onRetryMedia,
  onOpenSourcePicker,
  onOpenAdminPanel,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const pendingSeekRef = useRef<number | null>(null);
  const vidsrcFrameRef = useRef<HTMLIFrameElement>(null);
  const scrubberRef = useRef<PlaybackScrubberHandle | null>(null);
  const volumeControlRef = useRef<HTMLDivElement>(null);
  const latestTimeRef = useRef<number>(0);
  const cinemaReadyMovieIdRef = useRef<string | null>(null);
  const cinemaProgressRef = useRef<number>(0);
  const pendingCinemaSeekRef = useRef<number | null>(null);
  const pendingCinemaPlayingRef = useRef<boolean | null>(null);
  const lastRemoteCinemaSeekAtRef = useRef<number>(0);
  const lastCinemaEchoStatusRef = useRef<{ status: string; at: number }>({
    status: "",
    at: 0,
  });

  const [localVolume, setLocalVolume] = useState<number>(() =>
    Math.max(0, Math.min(100, Number.isFinite(volume) ? volume : 85))
  );
  const [prevVolumeProp, setPrevVolumeProp] = useState<number>(volume);
  if (prevVolumeProp !== volume) {
    setPrevVolumeProp(volume);
    setLocalVolume(Math.max(0, Math.min(100, Number.isFinite(volume) ? volume : 85)));
  }

  const isPlayingRef = useRef<boolean>(isPlaying);
  const isControllerRef = useRef<boolean>(isController);
  const isMutedRef = useRef<boolean>(isMuted);
  const volumeRef = useRef<number>(localVolume);
  const onPlaybackChangeRef = useRef(onPlaybackChange);
  const onTimeChangeRef = useRef(onTimeChange);
  const onDurationChangeRef = useRef(onDurationChange);
  const onSeekRef = useRef(onSeek);
  const onExternalSeekRef = useRef(onExternalSeek);
  const onVidSrcReadyChangeRef = useRef(onVidSrcReadyChange);
  const ytElementId = useId().replace(/:/g, "");

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsDragY, setFsDragY] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hudVisible, setHudVisible] = useState(false);
  const [prevIsPlaying, setPrevIsPlaying] = useState(isPlaying);
  const [cinemaStartedMovieId, setCinemaStartedMovieId] = useState<string | null>(
    null
  );
  const [mediaErrorState, setMediaErrorState] = useState<{
    movieId: string;
    message: string;
  } | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [supportsPip, setSupportsPip] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [seekRipple, setSeekRipple] = useState<{
    side: "left" | "right";
    key: number;
  } | null>(null);

  const hudTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const seekRippleTimerRef = useRef<number | null>(null);
  const seekRippleKeyRef = useRef<number>(0);
  const lastStageTapRef = useRef<{
    at: number;
    side: "left" | "right";
  } | null>(null);
  const fsSwipeRef = useRef<{
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const suppressNextClickUntilRef = useRef<number>(0);
  const lastPointerTypeRef = useRef<string>("mouse");

  if (prevIsPlaying !== isPlaying) {
    setPrevIsPlaying(isPlaying);
    if (!isPlaying) {
      setHudVisible(false);
    }
  }

  const clearHudTimer = useCallback(() => {
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
  }, []);

  const clearTapTimers = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    if (seekRippleTimerRef.current !== null) {
      window.clearTimeout(seekRippleTimerRef.current);
      seekRippleTimerRef.current = null;
    }
  }, []);

  const hideHud = useCallback(() => {
    clearHudTimer();
    setHudVisible(false);
  }, [clearHudTimer]);

  const flashHud = useCallback(
    (durationMs = 1800) => {
      clearHudTimer();
      setHudVisible(true);
      hudTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
        hudTimerRef.current = null;
      }, durationMs);
    },
    [clearHudTimer]
  );

  useEffect(() => {
    if (!isPlaying) {
      clearHudTimer();
    }
  }, [isPlaying, clearHudTimer]);

  useEffect(() => {
    return () => {
      clearHudTimer();
      clearTapTimers();
    };
  }, [clearHudTimer, clearTapTimers]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    isControllerRef.current = isController;
    isMutedRef.current = isMuted;
    volumeRef.current = localVolume;
    onPlaybackChangeRef.current = onPlaybackChange;
    onTimeChangeRef.current = onTimeChange;
    onDurationChangeRef.current = onDurationChange;
    onSeekRef.current = onSeek;
    onExternalSeekRef.current = onExternalSeek;
    onVidSrcReadyChangeRef.current = onVidSrcReadyChange;
  }, [
    isPlaying,
    isController,
    isMuted,
    localVolume,
    onPlaybackChange,
    onTimeChange,
    onDurationChange,
    onSeek,
    onExternalSeek,
    onVidSrcReadyChange,
  ]);

  const stopAllMedia = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {
        // Ignore teardown issues
      }
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
        ytPlayerRef.current.destroy();
      } catch {
        // Ignore YouTube teardown issues
      }
      ytPlayerRef.current = null;
    }
    const iframe = vidsrcFrameRef.current;
    if (iframe) {
      try {
        iframe.src = "about:blank";
      } catch {
        // Ignore iframe reset errors
      }
    }
  }, []);

  useImperativeHandle(
    playerControlRef,
    () => ({
      stopAllMedia,
    }),
    [stopAllMedia]
  );

  // Always stop video/iframe decoders cleanly on unmount or page leave so nothing keeps playing in the background
  useEffect(() => {
    const handlePageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        stopAllMedia();
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const reportTime = useCallback((timeSeconds: number) => {
    latestTimeRef.current = timeSeconds;
    onTimeChangeRef.current(timeSeconds);
    scrubberRef.current?.updateTime(timeSeconds);
  }, []);

  const mediaError =
    mediaErrorState?.movieId === movie.id ? mediaErrorState.message : null;
  const isYouTube = movie.sourceType === "youtube" && Boolean(movie.youtubeId);
  const isCinemaEmbed = movie.sourceType === "vidsrc" && Boolean(movie.streamUrl);
  const cinemaProvider: CinemaProvider =
    movie.vidsrcMeta?.provider ?? detectCinemaProvider(movie.streamUrl);
  const isVidSrc = isCinemaEmbed && cinemaProvider === "vidsrc";
  const isCineSrc = isCinemaEmbed && cinemaProvider === "cinesrc";
  const isEmbedWave = isCinemaEmbed && cinemaProvider === "embedwave";
  const isSyncedCinema = isVidSrc || isCineSrc;
  const hasTmdbForCinema = Boolean(
    extractNumericTmdbId(movie.vidsrcMeta?.tmdbId, movie.vidsrcMeta?.id)
  );
  const cinemaActive = isSyncedCinema && cinemaStartedMovieId === movie.id;

  const postCinemaCommand = useCallback(
    (
      action:
        | { type: "play" | "pause" | "mute" | "unmute" }
        | { type: "seek"; seconds: number }
    ) => {
      const win = vidsrcFrameRef.current?.contentWindow;
      if (!win) return;

      if (cinemaProvider === "cinesrc") {
        if (action.type === "play" || action.type === "pause") {
          win.postMessage({ type: "cinesrc:command", command: action.type, args: [] }, "*");
        } else if (action.type === "seek") {
          win.postMessage(
            { type: "cinesrc:command", command: "seek", args: [Math.max(0, action.seconds)] },
            "*"
          );
        } else {
          win.postMessage(
            {
              type: "cinesrc:command",
              command: "setMuted",
              args: [action.type === "mute"],
            },
            "*"
          );
        }
        return;
      }

      if (cinemaProvider === "vidsrc") {
        const mapped =
          action.type === "seek" ? `seek${Math.floor(Math.max(0, action.seconds))}` : action.type;
        win.postMessage({ player: true, action: mapped }, "*");
      }
    },
    [cinemaProvider]
  );

  // Listen to CineSrc (`cinesrc:*`) and VidSrc (`PLAYER_EVENT`) postMessage events
  useEffect(() => {
    if (!isSyncedCinema) {
      cinemaReadyMovieIdRef.current = null;
      pendingCinemaSeekRef.current = null;
      pendingCinemaPlayingRef.current = null;
      onVidSrcReadyChangeRef.current?.(false);
      return;
    }

    onVidSrcReadyChangeRef.current?.(false);

    const flushPendingOnReady = () => {
      const queuedSeek = pendingCinemaSeekRef.current;
      const queuedPlay = pendingCinemaPlayingRef.current;
      pendingCinemaSeekRef.current = null;
      pendingCinemaPlayingRef.current = null;

      if (typeof queuedSeek === "number" && Number.isFinite(queuedSeek)) {
        lastRemoteCinemaSeekAtRef.current = Date.now();
        cinemaProgressRef.current = queuedSeek;
        postCinemaCommand({ type: "seek", seconds: queuedSeek });
      }
      if (typeof queuedPlay === "boolean") {
        lastCinemaEchoStatusRef.current = {
          status: queuedPlay ? "play" : "pause",
          at: Date.now(),
        };
        postCinemaCommand({ type: queuedPlay ? "play" : "pause" });
      }
      postCinemaCommand({ type: isMutedRef.current ? "mute" : "unmute" });
    };

    const markReadyOnce = () => {
      const wasReady = cinemaReadyMovieIdRef.current === movie.id;
      cinemaReadyMovieIdRef.current = movie.id;
      setCinemaStartedMovieId(movie.id);
      if (!wasReady) {
        onVidSrcReadyChangeRef.current?.(true);
        flushPendingOnReady();
      }
    };

    const applyRemotePlaybackReport = (nextPlaying: boolean) => {
      // Never let Chrome minimizing/backgrounding an embed iframe pause playback for the whole room
      if (
        !nextPlaying &&
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }

      if (!isControllerRef.current) {
        // Non-controller iframes must stay locked to Admin play/pause instead of broadcasting overrides
        if (nextPlaying !== isPlayingRef.current) {
          lastCinemaEchoStatusRef.current = {
            status: isPlayingRef.current ? "play" : "pause",
            at: Date.now(),
          };
          postCinemaCommand({ type: isPlayingRef.current ? "play" : "pause" });
        }
        return;
      }

      if (nextPlaying !== isPlayingRef.current) {
        lastCinemaEchoStatusRef.current = {
          status: nextPlaying ? "play" : "pause",
          at: Date.now(),
        };
        onPlaybackChangeRef.current(nextPlaying);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const raw = event.data;
      if (!raw || typeof raw !== "object") return;

      // 1. CineSrc (`cinesrc:*`) events
      if (isCineSrc && typeof raw.type === "string" && raw.type.startsWith("cinesrc:")) {
        if (raw.type === "cinesrc:ready") {
          markReadyOnce();
          return;
        }
        markReadyOnce();

        if (typeof raw.duration === "number" && Number.isFinite(raw.duration) && raw.duration > 0) {
          onDurationChangeRef.current(Math.floor(raw.duration));
        }

        if (typeof raw.currentTime === "number" && Number.isFinite(raw.currentTime)) {
          const prevKnown = cinemaProgressRef.current;
          cinemaProgressRef.current = raw.currentTime;
          if (!scrubberRef.current?.isScrubbing()) {
            reportTime(raw.currentTime);
          }
          const recentlyAppliedRemoteSeek =
            Date.now() - lastRemoteCinemaSeekAtRef.current < 2500;
          if (
            raw.type === "cinesrc:seeked" &&
            isControllerRef.current &&
            !recentlyAppliedRemoteSeek &&
            Math.abs(raw.currentTime - prevKnown) > 1.8
          ) {
            (onExternalSeekRef.current ?? onSeekRef.current)(raw.currentTime);
          }
        }

        if (raw.type === "cinesrc:play") {
          applyRemotePlaybackReport(true);
        } else if (raw.type === "cinesrc:pause" || raw.type === "cinesrc:ended") {
          applyRemotePlaybackReport(false);
        }
        return;
      }

      // 2. VidSrc (`PLAYER_EVENT`) events
      if (isVidSrc && raw.type === "PLAYER_EVENT" && raw.data) {
        const data = raw.data as {
          player_status?: string;
          player_progress?: number;
          player_duration?: number;
        };

        markReadyOnce();

        if (
          typeof data.player_duration === "number" &&
          Number.isFinite(data.player_duration) &&
          data.player_duration > 0
        ) {
          onDurationChangeRef.current(Math.floor(data.player_duration));
        }

        if (typeof data.player_progress === "number" && Number.isFinite(data.player_progress)) {
          const prevKnown = cinemaProgressRef.current;
          cinemaProgressRef.current = data.player_progress;
          if (!scrubberRef.current?.isScrubbing()) {
            reportTime(data.player_progress);
          }
          const recentlyAppliedRemoteSeek =
            Date.now() - lastRemoteCinemaSeekAtRef.current < 2500;
          if (
            data.player_status === "seeked" &&
            isControllerRef.current &&
            !recentlyAppliedRemoteSeek &&
            Math.abs(data.player_progress - prevKnown) > 2.2
          ) {
            (onExternalSeekRef.current ?? onSeekRef.current)(data.player_progress);
          }
        }

        if (data.player_status === "playing") {
          applyRemotePlaybackReport(true);
        } else if (
          data.player_status === "paused" ||
          data.player_status === "completed"
        ) {
          applyRemotePlaybackReport(false);
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [isSyncedCinema, isCineSrc, isVidSrc, movie.id, reportTime, postCinemaCommand]);

  // Smooth 1-second local clock tick between iframe progress updates
  useEffect(() => {
    if (!isSyncedCinema || !cinemaActive || !isPlaying) return;
    const timer = window.setInterval(() => {
      if (scrubberRef.current?.isScrubbing()) return;
      const nextTime = cinemaProgressRef.current + 1;
      const cap = duration > 0 ? duration : nextTime;
      const clamped = Math.min(cap, nextTime);
      cinemaProgressRef.current = clamped;
      reportTime(clamped);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSyncedCinema, cinemaActive, isPlaying, duration, reportTime]);

  // Initialize YouTube IFrame Player when sourceType === "youtube"
  useEffect(() => {
    if (!isYouTube || !movie.youtubeId) {
      ytReadyRef.current = false;
      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    ytReadyRef.current = false;

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !ytHostRef.current || !movie.youtubeId) return;
      setIsBuffering(true);
      setMediaErrorState(null);
      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }

      ytPlayerRef.current = new YT.Player(ytHostRef.current, {
        videoId: movie.youtubeId,
        playerVars: {
          playsinline: 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            ytReadyRef.current = true;
            setIsBuffering(false);
            const dur = event.target.getDuration();
            if (Number.isFinite(dur) && dur > 0) {
              onDurationChangeRef.current(Math.floor(dur));
            }
            const targetTime =
              pendingSeekRef.current ??
              (latestTimeRef.current > 0.5 ? latestTimeRef.current : null);
            pendingSeekRef.current = null;
            if (
              targetTime !== null &&
              Number.isFinite(targetTime) &&
              targetTime > 0
            ) {
              event.target.seekTo(targetTime, true);
              reportTime(targetTime);
            }
            const effectiveVolume = Math.max(0, Math.min(100, volumeRef.current));
            event.target.setVolume(effectiveVolume);
            if (isMutedRef.current || effectiveVolume === 0) {
              event.target.mute();
            } else {
              event.target.unMute();
            }
            if (isPlayingRef.current) {
              event.target.playVideo();
            } else {
              event.target.pauseVideo();
            }
          },
          onStateChange: (event) => {
            if (cancelled) return;
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;
            if (event.data === YTState.BUFFERING) {
              setIsBuffering(true);
            } else {
              setIsBuffering(false);
            }
            if (event.data === YTState.ENDED) {
              onPlaybackChangeRef.current(false);
            }
          },
          onError: () => {
            if (cancelled) return;
            ytReadyRef.current = false;
            setIsBuffering(false);
            setMediaErrorState({
              movieId: movie.id,
              message:
                "This YouTube video cannot be embedded or was unavailable.",
            });
          },
        },
      });
    });

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
    };
  }, [isYouTube, movie.youtubeId, movie.id, retryKey, reportTime]);

  // Poll YouTube time while playing
  useEffect(() => {
    if (!isYouTube || !isPlaying) return;
    const timer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current || scrubberRef.current?.isScrubbing()) return;
      try {
        const t = player.getCurrentTime();
        if (Number.isFinite(t)) reportTime(t);
        const dur = player.getDuration();
        if (Number.isFinite(dur) && dur > 0) onDurationChangeRef.current(Math.floor(dur));
      } catch {
        // Ignore transient YouTube API timing
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isYouTube, isPlaying, reportTime]);

  // Sync play / pause state with HTML5 <video>, YouTube, CineSrc, or VidSrc player
  useEffect(() => {
    if (isSyncedCinema) {
      if (cinemaReadyMovieIdRef.current === movie.id) {
        const nextCmd = isPlaying ? "play" : "pause";
        const echo = lastCinemaEchoStatusRef.current;
        if (!(echo.status === nextCmd && Date.now() - echo.at < 800)) {
          postCinemaCommand({ type: nextCmd });
        }
      } else {
        pendingCinemaPlayingRef.current = isPlaying;
      }
      return;
    }

    if (isYouTube) {
      const yt = ytPlayerRef.current;
      if (!yt || !ytReadyRef.current) return;
      try {
        if (isPlaying) yt.playVideo();
        else yt.pauseVideo();
      } catch {
        // Ignore before player ready
      }
      return;
    }

    const video = videoRef.current;
    if (!video || !movie.streamUrl) return;

    if (isPlaying) {
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setAutoplayBlocked(false);
          })
          .catch(() => {
            // Do not broadcast pause when iOS Safari requires a direct tap gesture
            setAutoplayBlocked(true);
          });
      }
    } else {
      video.pause();
    }
  }, [isPlaying, isSyncedCinema, isYouTube, movie.id, movie.streamUrl, retryKey, postCinemaCommand]);

  // Reset local playback position when movie changes (before any seekCommand applies)
  useEffect(() => {
    latestTimeRef.current = 0;
    cinemaProgressRef.current = 0;
    pendingCinemaSeekRef.current = null;
    pendingCinemaPlayingRef.current = null;
    pendingSeekRef.current = null;
    scrubberRef.current?.updateTime(0);
  }, [movie.id, movie.streamUrl]);

  // Apply explicit seek commands
  useEffect(() => {
    if (!seekCommand || !Number.isFinite(seekCommand.time)) return;
    const target = Math.max(0, seekCommand.time);
    latestTimeRef.current = target;
    scrubberRef.current?.updateTime(target);

    if (isSyncedCinema) {
      if (cinemaReadyMovieIdRef.current === movie.id) {
        if (Math.abs(target - cinemaProgressRef.current) > 1.8) {
          lastRemoteCinemaSeekAtRef.current = Date.now();
          cinemaProgressRef.current = target;
          postCinemaCommand({ type: "seek", seconds: target });
        }
      } else {
        cinemaProgressRef.current = target;
        pendingCinemaSeekRef.current = target;
      }
      return;
    }

    if (isYouTube) {
      const yt = ytPlayerRef.current;
      if (yt && ytReadyRef.current) {
        try {
          yt.seekTo(target, true);
        } catch {
          pendingSeekRef.current = target;
        }
      } else {
        pendingSeekRef.current = target;
      }
      return;
    }

    const video = videoRef.current;
    if (video) {
      video.currentTime = target;
    }
  }, [seekCommand, isSyncedCinema, isYouTube, movie.id, postCinemaCommand]);

  // Sync volume & mute state
  useEffect(() => {
    const effectiveMuted = isMuted || localVolume === 0;
    if (isSyncedCinema) {
      if (cinemaReadyMovieIdRef.current === movie.id) {
        postCinemaCommand({ type: effectiveMuted ? "mute" : "unmute" });
      }
      return;
    }

    if (isYouTube) {
      const yt = ytPlayerRef.current;
      if (!yt || !ytReadyRef.current) return;
      try {
        yt.setVolume(Math.max(0, Math.min(100, localVolume)));
        if (effectiveMuted) yt.mute();
        else yt.unMute();
      } catch {
        // Ignore
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, localVolume / 100));
    video.muted = effectiveMuted;
  }, [localVolume, isMuted, isSyncedCinema, isYouTube, movie.id, retryKey, postCinemaCommand]);

  // Sync Lock-Screen Media Metadata for non-Cinema playback
  useEffect(() => {
    if (isCinemaEmbed) return;
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      typeof MediaMetadata === "undefined"
    ) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: movie.title,
        artist: "Imaginé",
        album: movie.subtitle || "WatchTogether",
      });
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore browsers with restricted MediaSession API
    }
  }, [isCinemaEmbed, movie.id, movie.title, movie.subtitle, isPlaying]);

  // Detect PiP support & track Picture-in-Picture events on HTML5 <video>
  useEffect(() => {
    if (isCinemaEmbed || isYouTube) {
      const resetTimer = window.setTimeout(() => {
        setSupportsPip(false);
        setIsPipActive(false);
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }

    const video = videoRef.current;
    if (!video) return;

    const checkTimer = window.setTimeout(() => {
      setSupportsPip(detectPipSupport(video));
    }, 0);

    const handleEnterPip = () => setIsPipActive(true);
    const handleLeavePip = () => setIsPipActive(false);
    const handleWebkitPresentation = () => {
      const mode = (video as WebkitVideoElement).webkitPresentationMode;
      setIsPipActive(mode === "picture-in-picture");
    };

    video.addEventListener("enterpictureinpicture", handleEnterPip);
    video.addEventListener("leavepictureinpicture", handleLeavePip);
    video.addEventListener("webkitpresentationmodechanged", handleWebkitPresentation);

    return () => {
      window.clearTimeout(checkTimer);
      video.removeEventListener("enterpictureinpicture", handleEnterPip);
      video.removeEventListener("leavepictureinpicture", handleLeavePip);
      video.removeEventListener("webkitpresentationmodechanged", handleWebkitPresentation);
    };
  }, [isCinemaEmbed, isYouTube, movie.streamUrl, retryKey]);

  // Close volume popover on outside pointerdown or Escape
  useEffect(() => {
    if (!volumeOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        volumeControlRef.current &&
        !volumeControlRef.current.contains(event.target as Node)
      ) {
        setVolumeOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setVolumeOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [volumeOpen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = Boolean(getActiveFullscreenElement());
      setIsFullscreen(active);
      if (!active) {
        setFsDragY(0);
      }
    };
    const handleVisibilityResume = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      if (!isPlayingRef.current) return;
      if (!isSyncedCinema && !isYouTube && videoRef.current?.paused) {
        void videoRef.current.play().catch(() => {});
      } else if (isSyncedCinema && cinemaReadyMovieIdRef.current === movie.id) {
        postCinemaCommand({ type: "play" });
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibilityResume);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityResume);
    };
  }, [isSyncedCinema, isYouTube, movie.id, postCinemaCommand]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !getActiveFullscreenElement()) {
        setIsFullscreen(false);
        setFsDragY(0);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen]);

  const exitFullscreenMode = useCallback(async () => {
    const doc =
      typeof document !== "undefined" ? (document as WebkitDocument) : null;
    const activeEl = getActiveFullscreenElement();
    if (activeEl && doc) {
      try {
        if (typeof doc.exitFullscreen === "function") {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === "function") {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore browser exit errors and still collapse theater fullscreen
      }
    }
    setIsFullscreen(false);
    setFsDragY(0);
  }, []);

  const handleTapToWatch = () => {
    const video = videoRef.current;
    if (!video) return;
    const resumeAt = latestTimeRef.current;
    if (Number.isFinite(resumeAt) && resumeAt > 0) {
      video.currentTime = resumeAt;
    }
    video.volume = Math.max(0, Math.min(1, localVolume / 100));
    video.muted = isMuted || localVolume === 0;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setAutoplayBlocked(false);
        })
        .catch(() => {
          // If iOS still blocks unmuted autoplay, start muted and allow user to unmute
          video.muted = true;
          void video.play().then(() => setAutoplayBlocked(false));
        });
    } else {
      setAutoplayBlocked(false);
    }
  };

  const handleToggleFullscreen = async () => {
    if (isFullscreen) {
      await exitFullscreenMode();
      return;
    }
    const target = containerRef.current as WebkitElement | null;
    if (!target) {
      setIsFullscreen(true);
      return;
    }
    try {
      if (typeof target.requestFullscreen === "function") {
        await target.requestFullscreen();
        setIsFullscreen(true);
        return;
      }
      if (typeof target.webkitRequestFullscreen === "function") {
        await target.webkitRequestFullscreen();
        setIsFullscreen(true);
        return;
      }
    } catch {
      // iPhone Safari & webviews fall back cleanly to CSS theater fullscreen
    }
    setIsFullscreen(true);
  };

  const handleTogglePip = async () => {
    const video = videoRef.current;
    if (!video || typeof document === "undefined") return;
    const webkitVideo = video as WebkitVideoElement;
    try {
      if (
        typeof webkitVideo.webkitSupportsPresentationMode === "function" &&
        webkitVideo.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof webkitVideo.webkitSetPresentationMode === "function"
      ) {
        const nextMode =
          webkitVideo.webkitPresentationMode === "picture-in-picture"
            ? "inline"
            : "picture-in-picture";
        webkitVideo.webkitSetPresentationMode(nextMode);
        return;
      }
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
        return;
      }
      if (
        document.pictureInPictureEnabled &&
        typeof video.requestPictureInPicture === "function"
      ) {
        await video.requestPictureInPicture();
      }
    } catch {
      showToast("Picture-in-Picture is available once the video starts loading.", "info");
    }
  };

  const handleMuteClick = () => {
    if (isMuted && localVolume === 0) {
      setLocalVolume(65);
      onVolumeChange?.(65);
    }
    onToggleMute();
  };

  const handleLocalVolumeChange = (nextRaw: number) => {
    const next = Math.max(0, Math.min(100, Math.round(nextRaw)));
    setLocalVolume(next);
    onVolumeChange?.(next);
    if (next > 0 && isMuted) {
      onToggleMute();
    } else if (next === 0 && !isMuted) {
      onToggleMute();
    }
  };

  const handleRetryMedia = () => {
    setMediaErrorState(null);
    setAutoplayBlocked(false);
    setIsBuffering(true);
    setRetryKey((prev) => prev + 1);
    if (!isYouTube && !isCinemaEmbed && videoRef.current) {
      try {
        videoRef.current.load();
      } catch {
        // Keyed remount handles stream reload cleanly
      }
    }
    onRetryMedia?.();
  };

  const safeDuration = duration > 0 ? duration : movie.durationSeconds;

  const triggerDoubleTapSeek = (side: "left" | "right") => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    lastStageTapRef.current = null;

    const currentTime = latestTimeRef.current;
    const target =
      side === "left"
        ? Math.max(0, currentTime - 10)
        : safeDuration > 0
          ? Math.min(safeDuration, currentTime + 10)
          : currentTime + 10;

    latestTimeRef.current = target;
    onSeekRef.current(target);
    hideHud();

    const nextKey = seekRippleKeyRef.current + 1;
    seekRippleKeyRef.current = nextKey;
    setSeekRipple({ side, key: nextKey });
    if (seekRippleTimerRef.current !== null) {
      window.clearTimeout(seekRippleTimerRef.current);
    }
    seekRippleTimerRef.current = window.setTimeout(() => {
      setSeekRipple(null);
      seekRippleTimerRef.current = null;
    }, 680);
  };

  const handleContainerTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (!isFullscreen || e.touches.length !== 1) return;
    if ((e.target as HTMLElement | null)?.closest('input[type="range"], button, a')) {
      return;
    }
    const touch = e.touches[0];
    const rect = containerRef.current?.getBoundingClientRect();
    const relY = rect ? touch.clientY - rect.top : touch.clientY;
    const maxStartY = rect ? Math.max(200, rect.height * 0.6) : 420;
    if (relY > maxStartY) return;
    fsSwipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      active: false,
    };
  };

  const handleContainerTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (!isFullscreen || !fsSwipeRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dy = touch.clientY - fsSwipeRef.current.startY;
    const dx = Math.abs(touch.clientX - fsSwipeRef.current.startX);

    if (!fsSwipeRef.current.active) {
      if (dx > 18 && dx > Math.abs(dy)) {
        fsSwipeRef.current = null;
        setFsDragY(0);
        return;
      }
      if (dy > 14 && dy > dx * 1.25) {
        fsSwipeRef.current.active = true;
      }
    }

    if (fsSwipeRef.current.active && dy > 0) {
      setFsDragY(Math.min(130, dy * 0.6));
    }
  };

  const handleContainerTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const swipe = fsSwipeRef.current;
    if (!swipe) return;
    fsSwipeRef.current = null;
    setFsDragY(0);
    const endY = e.changedTouches[0]?.clientY ?? swipe.startY;
    const dy = endY - swipe.startY;
    if (swipe.active && dy >= 72) {
      suppressNextClickUntilRef.current = Date.now() + 360;
      void exitFullscreenMode();
    }
  };

  const handleContainerTouchCancel = () => {
    fsSwipeRef.current = null;
    setFsDragY(0);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isCinemaEmbed) return;
    lastPointerTypeRef.current = e.pointerType || "mouse";
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      isCinemaEmbed ||
      !isPlaying ||
      mediaError ||
      isBuffering ||
      (autoplayBlocked && isPlaying)
    ) {
      return;
    }
    if (e.pointerType === "touch") return;
    flashHud(1800);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isCinemaEmbed || mediaError || (autoplayBlocked && isPlaying)) {
      return;
    }
    if (Date.now() < suppressNextClickUntilRef.current) {
      return;
    }
    if ((e.target as HTMLElement | null)?.closest("button, input")) {
      return;
    }

    const pointerType = e.detail === 0 ? "keyboard" : lastPointerTypeRef.current;

    if (!isController) {
      if (isPlaying) {
        flashHud(1800);
      }
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const side: "left" | "center" | "right" =
      pointerType === "keyboard"
        ? "center"
        : ratio <= 0.38
          ? "left"
          : ratio >= 0.62
            ? "right"
            : "center";

    const runSingleTapAction = () => {
      if (!isPlayingRef.current) {
        if (!isBuffering) {
          onPlaybackChangeRef.current(true);
          hideHud();
        }
        return;
      }

      if (pointerType !== "touch") {
        onPlaybackChangeRef.current(false);
        flashHud(1800);
        return;
      }

      if (!hudVisible) {
        flashHud(1800);
      } else {
        hideHud();
        onPlaybackChangeRef.current(false);
      }
    };

    if (side === "center" || pointerType === "keyboard") {
      lastStageTapRef.current = null;
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      runSingleTapAction();
      return;
    }

    const now = Date.now();
    const prevTap = lastStageTapRef.current;
    if (prevTap && prevTap.side === side && now - prevTap.at <= 300) {
      triggerDoubleTapSeek(side);
      return;
    }

    lastStageTapRef.current = { at: now, side };
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }

    if (pointerType === "touch" && isPlayingRef.current && !hudVisible) {
      // Immediately flash HUD on first touch without pausing so a second tap can still trigger ±10s
      flashHud(1800);
      return;
    }

    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      lastStageTapRef.current = null;
      runSingleTapAction();
    }, 240);
  };

  return (
    <section
      aria-label="Movie player"
      ref={containerRef}
      onTouchStart={handleContainerTouchStart}
      onTouchMove={handleContainerTouchMove}
      onTouchEnd={handleContainerTouchEnd}
      onTouchCancel={handleContainerTouchCancel}
      style={
        isFullscreen && fsDragY > 0
          ? {
              transform: `translate3d(0, ${fsDragY}px, 0)`,
              transition: "none",
            }
          : undefined
      }
      className={cn(
        "overflow-hidden",
        isFullscreen
          ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col justify-between rounded-none border-0 bg-black pt-safe pb-safe px-safe"
          : "liquid-glass relative w-full rounded-[22px] transition-colors duration-300"
      )}
    >
      {/* Top specular highlight across video glass frame */}
      {!isFullscreen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 z-30 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
        />
      )}

      {/* Video Stage */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onClick={handleStageClick}
        className={cn(
          "relative w-full overflow-hidden bg-black",
          !isCinemaEmbed &&
            (isController
              ? "cursor-pointer touch-manipulation"
              : "cursor-default touch-manipulation"),
          isFullscreen
            ? "flex-1 min-h-0 flex items-center justify-center bg-black"
            : "aspect-video max-h-[26dvh] xs:max-h-[29dvh] sm:max-h-[36dvh] md:max-h-[min(48dvh,calc(100dvh-465px))] lg:max-h-[min(52dvh,calc(100dvh-465px))]"
        )}
      >
        {isCinemaEmbed ? (
          <CinemaEmbedFrame
            key={`${movie.id}-${movie.streamUrl}`}
            frameRef={vidsrcFrameRef}
            title={movie.title}
            streamUrl={movie.streamUrl}
            provider={cinemaProvider}
            syncTime={seekCommand?.time ?? 0}
            autoPlay={isPlaying}
            isReady={cinemaActive}
          />
        ) : isYouTube ? (
          <div className="h-full w-full pointer-events-none">
            <div
              id={`yt-${ytElementId}`}
              ref={ytHostRef}
              className="h-full w-full pointer-events-none"
            />
          </div>
        ) : (
          <video
            ref={videoRef}
            key={`${movie.streamUrl}-${retryKey}`}
            src={movie.streamUrl}
            playsInline
            preload="metadata"
            onLoadStart={() => {
              setMediaErrorState(null);
              setIsBuffering(false);
            }}
            onLoadedMetadata={(e) => {
              const target = e.currentTarget;
              if (Number.isFinite(target.duration) && target.duration > 0) {
                onDurationChange(Math.floor(target.duration));
              }
              target.volume = Math.max(0, Math.min(1, localVolume / 100));
              target.muted = isMuted || localVolume === 0;
              if (
                latestTimeRef.current > 0.5 &&
                Math.abs(target.currentTime - latestTimeRef.current) > 1.5
              ) {
                target.currentTime = latestTimeRef.current;
              }
              setSupportsPip(detectPipSupport(target));
              setMediaErrorState(null);
              setIsBuffering(false);
              if (isPlayingRef.current && target.paused) {
                const p = target.play();
                if (p !== undefined) {
                  p.then(() => setAutoplayBlocked(false)).catch(() =>
                    setAutoplayBlocked(true)
                  );
                }
              }
            }}
            onTimeUpdate={(e) => {
              if (!scrubberRef.current?.isScrubbing()) {
                reportTime(e.currentTarget.currentTime);
              }
            }}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => {
              setIsBuffering(false);
              setAutoplayBlocked(false);
              setMediaErrorState(null);
            }}
            onCanPlay={(e) => {
              setIsBuffering(false);
              setSupportsPip(detectPipSupport(e.currentTarget));
            }}
            onEnded={() => {
              hideHud();
              if (isController) onPlaybackChange(false);
            }}
            onError={() => {
              hideHud();
              setIsBuffering(false);
              if (isController) onPlaybackChange(false);
              setMediaErrorState({
                movieId: movie.id,
                message:
                  movie.sourceType === "url"
                    ? "Could not load this URL. Make sure it is a direct MP4/WebM link."
                    : movie.sourceType === "upload"
                      ? "This uploaded video expired (auto-deletes after 7 days) or cannot play in this browser."
                      : "Unable to play this video source in the current browser.",
              });
            }}
            className="h-full w-full bg-black object-contain"
          />
        )}

        {/* Frosted double-tap ±10s seek ripple */}
        {!isCinemaEmbed && !mediaError && seekRipple && (
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 z-30 flex w-[38%] items-center justify-center",
              seekRipple.side === "left" ? "left-0" : "right-0"
            )}
          >
            <div
              key={seekRipple.key}
              className="animate-seek-ripple liquid-glass-slot flex h-16 w-16 flex-col items-center justify-center rounded-full text-white shadow-2xl sm:h-20 sm:w-20"
            >
              {seekRipple.side === "left" ? (
                <RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              ) : (
                <RotateCw className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              )}
              <span className="mt-0.5 text-[11px] font-semibold tracking-tight sm:text-xs">
                {seekRipple.side === "left" ? "-10s" : "+10s"}
              </span>
            </div>
          </div>
        )}

        {/* Center state overlays & auto-hiding HUD (never block Cinema iframe so user can interact directly) */}
        {isCinemaEmbed ? null : mediaError ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-backdrop-in absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#07090F]/92 px-4 text-center"
          >
            <AlertCircle className="h-7 w-7 text-rose-400" aria-hidden="true" />
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-white sm:text-sm">
              {mediaError}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRetryMedia}
                className={cn(
                  "liquid-press inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold",
                  isController
                    ? "liquid-glass-pill text-white hover:border-white/35"
                    : "liquid-btn-primary"
                )}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Stream</span>
              </button>
              {isController && (
                <button
                  type="button"
                  onClick={onOpenSourcePicker}
                  className="liquid-btn-primary liquid-press inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold"
                >
                  Change Video Source
                </button>
              )}
            </div>
          </div>
        ) : autoplayBlocked && isPlaying ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/55 px-4">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleTapToWatch();
              }}
              className="liquid-btn-primary liquid-press pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold hover:scale-[1.03] sm:text-sm"
            >
              <Play className="h-4 w-4 fill-[#07090F]" aria-hidden="true" />
              <span>Tap to Watch &amp; Sync Audio</span>
            </button>
          </div>
        ) : isBuffering ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/25">
            <div className="liquid-glass-slot flex h-12 w-12 items-center justify-center rounded-full">
              <Loader2 className="h-5 w-5 animate-spin text-white/90" aria-hidden="true" />
            </div>
          </div>
        ) : !isPlaying ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/20">
            {isController ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlaybackChange(true);
                  hideHud();
                }}
                aria-label="Play video"
                className="liquid-glass-slot liquid-press pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-white hover:scale-105 hover:border-white/35"
              >
                <Play className="h-5 w-5 fill-white translate-x-[1px]" aria-hidden="true" />
              </button>
            ) : (
              <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#D4D4D8]">
                <Lock className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                Waiting for {controllerName || "Host"} to play
              </span>
            )}
          </div>
        ) : (
          <div
            aria-hidden={!hudVisible}
            className={cn(
              "pointer-events-none absolute inset-0 z-20 transition-opacity duration-300",
              hudVisible ? "opacity-100" : "opacity-0"
            )}
          >
            {isController ? (
              <>
                <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5 sm:right-3 sm:top-3">
                  <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wide text-white/90">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        syncMode === "supabase" ? "bg-emerald-400" : "bg-sky-400"
                      )}
                    />
                    {syncMode === "supabase" ? "SYNCED" : "TAB SYNC"}
                  </span>
                  <button
                    type="button"
                    tabIndex={hudVisible ? 0 : -1}
                    disabled={!hudVisible}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleFullscreen();
                      flashHud(1800);
                    }}
                    aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    className={cn(
                      "liquid-glass-pill liquid-press flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:border-white/35 hover:text-white",
                      hudVisible ? "pointer-events-auto" : "pointer-events-none"
                    )}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="flex h-full w-full items-center justify-center bg-black/20">
                  <button
                    type="button"
                    tabIndex={hudVisible ? 0 : -1}
                    disabled={!hudVisible}
                    onClick={(e) => {
                      e.stopPropagation();
                      hideHud();
                      onPlaybackChange(false);
                    }}
                    aria-label="Pause video"
                    className={cn(
                      "liquid-glass-slot liquid-press flex h-14 w-14 items-center justify-center rounded-full text-white hover:scale-105 hover:border-white/35",
                      hudVisible ? "pointer-events-auto" : "pointer-events-none"
                    )}
                  >
                    <Pause className="h-5 w-5 fill-white" aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex h-full w-full items-end justify-center pb-3 sm:pb-4">
                {onOpenAdminPanel ? (
                  <button
                    type="button"
                    tabIndex={hudVisible ? 0 : -1}
                    disabled={!hudVisible}
                    onClick={(e) => {
                      e.stopPropagation();
                      flashHud(1800);
                      onOpenAdminPanel();
                    }}
                    className={cn(
                      "liquid-glass-pill liquid-press inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-zinc-100 hover:border-white/30",
                      hudVisible ? "pointer-events-auto" : "pointer-events-none"
                    )}
                  >
                    <Lock className="h-3 w-3 text-zinc-300" aria-hidden="true" />
                    <span>Synced • {controllerName || "Host"}</span>
                  </button>
                ) : (
                  <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-zinc-100">
                    <Lock className="h-3 w-3 text-zinc-300" aria-hidden="true" />
                    <span>Synced • {controllerName || "Host"}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sleek obsidian bottom control bar */}
      <div className="@container/player relative border-t border-white/[0.08] bg-[rgba(10,14,24,0.88)] px-2 py-1.5 @[520px]/player:px-4 @[520px]/player:py-2">
        {isCinemaEmbed && isController && onSwitchCinemaProvider && (
          <div className="mb-1 flex flex-nowrap items-center justify-between gap-2 border-b border-white/[0.06] pb-1">
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-[10px] font-medium text-white/70">
              <Radio
                className={cn(
                  "h-2.5 w-2.5 shrink-0",
                  syncMode === "supabase" ? "text-emerald-400" : "text-sky-400"
                )}
                aria-hidden="true"
              />
              <span className="truncate">
                {isEmbedWave
                  ? "Wave (manual)"
                  : isVidSrc && !cinemaActive
                    ? "Tap ▶ to sync"
                    : syncMode === "supabase"
                      ? "Synced"
                      : "Tab Sync"}
              </span>
            </span>
            <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.04] p-0.5">
              {(
                [
                  { id: "cinesrc" as const, label: "CineSrc", needsTmdb: true },
                  { id: "embedwave" as const, label: "Wave", needsTmdb: true },
                  { id: "vidsrc" as const, label: "VidSrc", needsTmdb: false },
                ] as const
              ).map((srv) => {
                const disabled = srv.needsTmdb && !hasTmdbForCinema;
                const active = cinemaProvider === srv.id;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSwitchCinemaProvider(srv.id)}
                    title={
                      disabled
                        ? "TMDB ID unavailable for this title"
                        : srv.id === "embedwave"
                          ? "Wave mirror (manual controls inside player)"
                          : `Switch server to ${srv.label} (synced)`
                    }
                    className={cn(
                      "liquid-press rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors @[520px]/player:px-2",
                      active
                        ? "bg-white text-[#07090F]"
                        : disabled
                          ? "cursor-not-allowed text-white/30"
                          : "text-white/80 hover:text-white"
                    )}
                  >
                    {srv.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {isEmbedWave ? (
          <div className="flex flex-nowrap items-center justify-between gap-1.5 py-0.5 @[520px]/player:gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] text-[#D4D4D8] @[520px]/player:text-xs">
                <span className="hidden text-[#A1A1AA] @[520px]/player:inline">Playing: </span>
                <span className="font-medium text-white">{movie.title}</span>
              </p>
              <p className="truncate text-[10px] text-amber-300/90">
                Wave mirror cannot sync seeks across devices — use CineSrc for synced playback
              </p>
            </div>
            <div className="flex shrink-0 flex-nowrap items-center gap-1">
              {isController && onSwitchCinemaProvider && hasTmdbForCinema && (
                <button
                  type="button"
                  onClick={() => onSwitchCinemaProvider("cinesrc")}
                  className="liquid-btn-primary liquid-press inline-flex min-h-[34px] items-center rounded-full px-2.5 text-[11px] font-semibold"
                >
                  Use CineSrc
                </button>
              )}
              {isController ? (
                <button
                  type="button"
                  onClick={onOpenSourcePicker}
                  className="liquid-glass-pill liquid-press inline-flex min-h-[34px] items-center rounded-full px-2.5 text-[11px] font-semibold text-white/90 hover:text-white @[520px]/player:px-3"
                >
                  Sources
                </button>
              ) : (
                onOpenAdminPanel && (
                  <button
                    type="button"
                    onClick={onOpenAdminPanel}
                    className="liquid-glass-pill liquid-press inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[#D4D4D8] hover:text-white @[520px]/player:px-3"
                  >
                    <Crown className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    <span>Admin</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                className="liquid-press flex h-9 w-9 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white @[520px]/player:h-10 @[520px]/player:w-10"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        ) : (
          <>
            <PlaybackScrubber
              key={movie.id}
              safeDuration={safeDuration}
              disabled={!isController}
              onSeek={onSeek}
              scrubberRef={scrubberRef}
            />

            <div className="mt-0.5 flex flex-nowrap items-center justify-between gap-1 @[520px]/player:mt-1 @[520px]/player:gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-0.5 @[520px]/player:gap-1">
                <button
                  type="button"
                  disabled={!isController}
                  onClick={() => {
                    if (isPlaying) {
                      hideHud();
                    }
                    onPlaybackChange(!isPlaying);
                  }}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  title={
                    isController
                      ? isPlaying
                        ? "Pause for everyone"
                        : "Play for everyone"
                      : `Locked — ${controllerName || "Host"} controls playback`
                  }
                  className={cn(
                    "liquid-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white @[520px]/player:h-10 @[520px]/player:w-10",
                    isController
                      ? "hover:bg-white/15"
                      : "cursor-not-allowed opacity-45"
                  )}
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-white" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-white translate-x-[0.5px]" aria-hidden="true" />
                  )}
                </button>

                {isController && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSeek(Math.max(0, latestTimeRef.current - 10))}
                      aria-label="Seek backward 10 seconds"
                      title="-10s"
                      className="liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white @[360px]/player:h-9 @[360px]/player:w-9 @[520px]/player:h-10 @[520px]/player:w-10"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSeek(
                          safeDuration > 0
                            ? Math.min(safeDuration, latestTimeRef.current + 10)
                            : latestTimeRef.current + 10
                        )
                      }
                      aria-label="Seek forward 10 seconds"
                      title="+10s"
                      className="liquid-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white @[360px]/player:h-9 @[360px]/player:w-9 @[520px]/player:h-10 @[520px]/player:w-10"
                    >
                      <RotateCw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                {!(isCinemaEmbed && isController && onSwitchCinemaProvider) && (
                  <span
                    aria-hidden="true"
                    title={
                      isVidSrc && !cinemaActive
                        ? "Tap play inside player once to sync"
                        : syncMode === "supabase"
                          ? "Room sync active"
                          : "Same-browser tab sync"
                    }
                    className={cn(
                      "ml-0.5 h-1.5 w-1.5 shrink-0 rounded-full @[520px]/player:hidden",
                      syncMode === "supabase" ? "bg-emerald-400" : "bg-sky-400"
                    )}
                  />
                )}

                <p className="min-w-0 flex-1 truncate pl-0.5 text-[11px] text-[#D4D4D8] @[520px]/player:text-xs">
                  <span className="hidden text-[#A1A1AA] @[520px]/player:inline">Playing: </span>
                  <span className="font-medium text-white">{movie.title}</span>
                </p>
              </div>

              <div className="flex shrink-0 flex-nowrap items-center gap-0.5 @[520px]/player:gap-1">
                {!(isCinemaEmbed && isController && onSwitchCinemaProvider) && (
                  <span
                    title={
                      isVidSrc && !cinemaActive
                        ? "Tap play inside player once to sync"
                        : syncMode === "supabase"
                          ? "Room sync active"
                          : "Same-browser tab sync"
                    }
                    className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-300 @[520px]/player:inline-flex"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        syncMode === "supabase" ? "bg-emerald-400" : "bg-sky-400"
                      )}
                    />
                    <span>
                      {isVidSrc && !cinemaActive
                        ? "TAP ▶"
                        : syncMode === "supabase"
                          ? "SYNCED"
                          : "TAB SYNC"}
                    </span>
                  </span>
                )}
                {isController ? (
                  <button
                    type="button"
                    onClick={onOpenSourcePicker}
                    className="liquid-glass-pill liquid-press inline-flex min-h-[34px] items-center rounded-full px-2.5 text-[11px] font-semibold text-white/90 hover:text-white @[520px]/player:px-3"
                  >
                    Sources
                  </button>
                ) : (
                  onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={onOpenAdminPanel}
                      className="liquid-glass-pill liquid-press inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[#D4D4D8] hover:text-white @[520px]/player:px-3"
                    >
                      <Crown className="h-3 w-3 text-amber-300" aria-hidden="true" />
                      <span>Admin</span>
                    </button>
                  )
                )}

                <div ref={volumeControlRef} className="relative flex shrink-0 items-center">
                  {volumeOpen && !isCinemaEmbed && (
                    <div
                      role="group"
                      aria-label="Local volume slider"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="liquid-glass-elevated animate-popover-in absolute bottom-full right-0 z-40 mb-2 flex w-44 items-center gap-2.5 rounded-2xl px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={handleMuteClick}
                        aria-label={isMuted || localVolume === 0 ? "Unmute" : "Mute"}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/85 hover:bg-white/10"
                      >
                        {isMuted || localVolume === 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        aria-label="Player volume"
                        value={isMuted ? 0 : localVolume}
                        onChange={(e) => handleLocalVolumeChange(Number(e.target.value))}
                        className="wt-range w-full"
                        style={{
                          background: `linear-gradient(to right, #38BDF8 0%, #38BDF8 ${isMuted ? 0 : localVolume}%, rgba(255,255,255,0.22) ${isMuted ? 0 : localVolume}%, rgba(255,255,255,0.22) 100%)`,
                          borderRadius: "9999px",
                          height: "4px",
                        }}
                      />
                      <span className="w-7 shrink-0 text-right font-mono text-[10px] text-[#D4D4D8]">
                        {isMuted ? 0 : localVolume}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleMuteClick}
                    aria-label={
                      isMuted || localVolume === 0
                        ? "Unmute video audio"
                        : "Mute video audio"
                    }
                    className="liquid-press flex h-8 w-8 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white @[360px]/player:h-9 @[360px]/player:w-9 @[520px]/player:h-10 @[520px]/player:w-10"
                  >
                    {isMuted || localVolume === 0 ? (
                      <VolumeX className="h-4 w-4 text-rose-300" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  {!isCinemaEmbed && (
                    <button
                      type="button"
                      onClick={() => setVolumeOpen((prev) => !prev)}
                      aria-label="Adjust local volume"
                      aria-expanded={volumeOpen}
                      className={cn(
                        "liquid-press hidden h-9 w-5 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/15 hover:text-white @[360px]/player:flex @[520px]/player:h-10 @[520px]/player:w-5",
                        volumeOpen && "bg-white/12 text-white"
                      )}
                    >
                      <ChevronUp
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-200",
                          volumeOpen && "rotate-180"
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>

                {!isCinemaEmbed && !isYouTube && supportsPip && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePip()}
                    aria-label={
                      isPipActive
                        ? "Exit Picture-in-Picture"
                        : "Enter Picture-in-Picture"
                    }
                    aria-pressed={isPipActive}
                    title="Picture-in-Picture"
                    className={cn(
                      "liquid-press hidden h-9 w-9 items-center justify-center rounded-full hover:bg-white/15 @[380px]/player:flex @[520px]/player:h-10 @[520px]/player:w-10",
                      isPipActive
                        ? "bg-white/12 text-sky-300"
                        : "text-[#D4D4D8] hover:text-white"
                    )}
                  >
                    <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  className="liquid-press flex h-8 w-8 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white @[360px]/player:h-9 @[360px]/player:w-9 @[520px]/player:h-10 @[520px]/player:w-10"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
});
