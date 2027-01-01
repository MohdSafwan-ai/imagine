"use client";

import { memo, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import {
  AlertCircle,
  Crown,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CinemaProvider, DemoMovie } from "@/types";
import type { SyncTransportMode } from "@/lib/realtime/useRoomSync";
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

interface VideoPlayerProps {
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
  onOpenSourcePicker: () => void;
  onOpenAdminPanel?: () => void;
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
  onOpenSourcePicker,
  onOpenAdminPanel,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const vidsrcFrameRef = useRef<HTMLIFrameElement>(null);
  const scrubberRef = useRef<PlaybackScrubberHandle | null>(null);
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
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isControllerRef = useRef<boolean>(isController);
  const isMutedRef = useRef<boolean>(isMuted);
  const volumeRef = useRef<number>(volume);
  const onPlaybackChangeRef = useRef(onPlaybackChange);
  const onTimeChangeRef = useRef(onTimeChange);
  const onDurationChangeRef = useRef(onDurationChange);
  const onSeekRef = useRef(onSeek);
  const onExternalSeekRef = useRef(onExternalSeek);
  const onVidSrcReadyChangeRef = useRef(onVidSrcReadyChange);
  const ytElementId = useId().replace(/:/g, "");

  const [isFullscreen, setIsFullscreen] = useState(false);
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

  const hudTimerRef = useRef<number | null>(null);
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
    };
  }, [clearHudTimer]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    isControllerRef.current = isController;
    isMutedRef.current = isMuted;
    volumeRef.current = volume;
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
    volume,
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
      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;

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
            setIsBuffering(false);
            const dur = event.target.getDuration();
            if (Number.isFinite(dur) && dur > 0) {
              onDurationChange(Math.floor(dur));
            }
            event.target.setVolume(volume);
            if (isMuted) event.target.mute();
            else event.target.unMute();
            if (isPlaying) event.target.playVideo();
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
              onPlaybackChange(false);
            }
          },
          onError: () => {
            if (cancelled) return;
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
      if (ytPlayerRef.current) {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYouTube, movie.youtubeId]);

  // Poll YouTube time while playing
  useEffect(() => {
    if (!isYouTube || !isPlaying) return;
    const timer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || scrubberRef.current?.isScrubbing()) return;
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
      if (!yt) return;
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
  }, [isPlaying, isSyncedCinema, isYouTube, movie.id, movie.streamUrl, postCinemaCommand]);

  // Reset local playback position when movie changes (before any seekCommand applies)
  useEffect(() => {
    latestTimeRef.current = 0;
    cinemaProgressRef.current = 0;
    pendingCinemaSeekRef.current = null;
    pendingCinemaPlayingRef.current = null;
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
      try {
        ytPlayerRef.current?.seekTo(target, true);
      } catch {
        // Ignore before player ready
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
    if (isSyncedCinema) {
      if (cinemaReadyMovieIdRef.current === movie.id) {
        postCinemaCommand({ type: isMuted ? "mute" : "unmute" });
      }
      return;
    }

    if (isYouTube) {
      const yt = ytPlayerRef.current;
      if (!yt) return;
      try {
        yt.setVolume(volume);
        if (isMuted) yt.mute();
        else yt.unMute();
      } catch {
        // Ignore
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, volume / 100));
    video.muted = isMuted;
  }, [volume, isMuted, isSyncedCinema, isYouTube, movie.id, postCinemaCommand]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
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
    document.addEventListener("visibilitychange", handleVisibilityResume);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityResume);
    };
  }, [isSyncedCinema, isYouTube, movie.id, postCinemaCommand]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        typeof document !== "undefined" &&
        !document.fullscreenElement
      ) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen]);

  const handleTapToWatch = () => {
    const video = videoRef.current;
    if (!video) return;
    const resumeAt = latestTimeRef.current;
    if (Number.isFinite(resumeAt) && resumeAt > 0) {
      video.currentTime = resumeAt;
    }
    video.muted = isMuted;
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
    if (
      isFullscreen &&
      typeof document !== "undefined" &&
      !document.fullscreenElement
    ) {
      setIsFullscreen(false);
      return;
    }
    const target = containerRef.current;
    if (!target) return;
    if (typeof target.requestFullscreen !== "function") {
      setIsFullscreen((prev) => !prev);
      return;
    }
    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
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
    flashHud(isController ? 1800 : 1600);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isCinemaEmbed || mediaError || (autoplayBlocked && isPlaying)) {
      return;
    }

    const pointerType = e.detail === 0 ? "mouse" : lastPointerTypeRef.current;

    if (!isPlaying) {
      if (isController && !isBuffering) {
        onPlaybackChange(true);
        hideHud();
      }
      return;
    }

    if (!isController) {
      flashHud(1600);
      return;
    }

    if (pointerType !== "touch") {
      onPlaybackChange(!isPlaying);
      flashHud(1200);
      return;
    }

    if (!hudVisible) {
      flashHud(1800);
    } else {
      hideHud();
      onPlaybackChange(false);
    }
  };

  const safeDuration = duration > 0 ? duration : movie.durationSeconds;

  return (
    <section
      aria-label="Movie player"
      ref={containerRef}
      className={cn(
        "overflow-hidden",
        isFullscreen
          ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col justify-between rounded-none border-0 bg-black pt-safe pb-safe px-safe"
          : "liquid-glass relative rounded-[22px] transition-colors duration-300"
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
          !isCinemaEmbed && (isController ? "cursor-pointer" : "cursor-default"),
          isFullscreen
            ? "flex-1 min-h-0 flex items-center justify-center bg-black"
            : "aspect-video max-h-[26dvh] xs:max-h-[28dvh] sm:max-h-[36dvh] md:max-h-[44dvh] lg:max-h-[60dvh]"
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
            key={movie.streamUrl}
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
              target.volume = Math.max(0, Math.min(1, volume / 100));
              target.muted = isMuted;
              if (
                latestTimeRef.current > 0.5 &&
                Math.abs(target.currentTime - latestTimeRef.current) > 1.5
              ) {
                target.currentTime = latestTimeRef.current;
              }
              setMediaErrorState(null);
              setIsBuffering(false);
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
            onCanPlay={() => setIsBuffering(false)}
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
            <button
              type="button"
              onClick={onOpenSourcePicker}
              className="liquid-btn-primary liquid-press mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              Change Video Source
            </button>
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
                      "liquid-glass-pill liquid-press flex h-7 w-7 items-center justify-center rounded-full text-white/90 hover:border-white/35 hover:text-white",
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
                      flashHud(1600);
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
      <div className="border-t border-white/[0.08] bg-[rgba(10,14,24,0.88)] px-2 py-1 sm:px-4 sm:py-2">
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
                      "liquid-press rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors sm:px-2",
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
          <div className="flex flex-nowrap items-center justify-between gap-1.5 py-0.5 sm:gap-2">
            <div className="min-w-0">
              <p className="truncate text-[11px] text-[#D4D4D8] sm:text-xs">
                <span className="hidden text-[#A1A1AA] sm:inline">Playing: </span>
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
                  className="liquid-btn-primary liquid-press rounded-full px-2 py-0.5 text-[10px] font-semibold"
                >
                  Use CineSrc
                </button>
              )}
              {isController ? (
                <button
                  type="button"
                  onClick={onOpenSourcePicker}
                  className="liquid-glass-pill liquid-press inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white/90 hover:text-white sm:px-2"
                >
                  Sources
                </button>
              ) : (
                onOpenAdminPanel && (
                  <button
                    type="button"
                    onClick={onOpenAdminPanel}
                    className="liquid-glass-pill liquid-press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium text-[#D4D4D8] hover:text-white sm:px-2"
                  >
                    <Crown className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                    <span>Admin</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                className="liquid-press flex h-7 w-7 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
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

            <div className="mt-0.5 flex flex-nowrap items-center justify-between gap-1 sm:mt-1 sm:gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:gap-1.5">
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
                  title={isController ? (isPlaying ? "Pause for everyone" : "Play for everyone") : `Locked — ${controllerName || "Host"} controls playback`}
                  className={cn(
                    "liquid-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white sm:h-8 sm:w-8",
                    isController
                      ? "hover:bg-white/15"
                      : "cursor-not-allowed opacity-45"
                  )}
                >
                  {isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-white sm:h-4 sm:w-4" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-white translate-x-[0.5px] sm:h-4 sm:w-4" aria-hidden="true" />
                  )}
                </button>

                {isController && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSeek(Math.max(0, latestTimeRef.current - 10))}
                      aria-label="Seek backward 10 seconds"
                      title="-10s"
                      className="liquid-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSeek(latestTimeRef.current + 10)}
                      aria-label="Seek forward 10 seconds"
                      title="+10s"
                      className="liquid-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}

                <p className="truncate pl-0.5 text-[11px] text-[#D4D4D8] sm:text-xs">
                  <span className="hidden text-[#A1A1AA] sm:inline">Playing: </span>
                  <span className="font-medium text-white">{movie.title}</span>
                </p>
              </div>

              <div className="flex shrink-0 flex-nowrap items-center gap-0.5 sm:gap-1">
                {!(isCinemaEmbed && isController && onSwitchCinemaProvider) && (
                  <span
                    title={
                      isVidSrc && !cinemaActive
                        ? "Tap play inside player once to sync"
                        : syncMode === "supabase"
                          ? "Room sync active"
                          : "Same-browser tab sync"
                    }
                    className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-zinc-300 xs:inline-flex"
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
                    className="liquid-glass-pill liquid-press inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white/90 hover:text-white sm:px-2"
                  >
                    Sources
                  </button>
                ) : (
                  onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={onOpenAdminPanel}
                      className="liquid-glass-pill liquid-press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium text-[#D4D4D8] hover:text-white sm:px-2"
                    >
                      <Crown className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                      <span>Admin</span>
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? "Unmute video audio" : "Mute video audio"}
                  className="liquid-press flex h-7 w-7 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-300 sm:h-4 sm:w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  className="liquid-press flex h-7 w-7 items-center justify-center rounded-full text-[#D4D4D8] hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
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
