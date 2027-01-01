import {
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
} from "livekit-client";
import type {
  VoiceAdapterCallbacks,
  VoiceClientAdapter,
  VoiceConnectConfig,
  VoiceParticipantInfo,
  VoiceRole,
} from "@/lib/voice/types";

interface TokenApiResponse {
  configured?: boolean;
  token?: string;
  url?: string;
  error?: string;
}

interface SeatRoleApiResponse {
  configured?: boolean;
  updated?: boolean;
  token?: string;
  url?: string;
  mode?: VoiceRole;
  error?: string;
}

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iP(ad|hone|od)/i.test(ua) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua))
  );
}

function isInsecureOrigin(): boolean {
  return (
    typeof window !== "undefined" &&
    !window.isSecureContext &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  );
}

function isMicPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  const message = "message" in error ? String(error.message) : "";
  return (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    /permission\s*denied|not\s*allowed|denied\s*by\s*system/i.test(
      `${name} ${message}`
    )
  );
}

function formatMicErrorMessage(
  error: unknown,
  context: "join" | "toggle"
): string {
  if (isInsecureOrigin()) {
    return context === "join"
      ? "Seated in listen-only mode. Mobile browsers require HTTPS for microphone access."
      : "Mobile browsers require HTTPS for microphone access.";
  }
  if (isMicPermissionDeniedError(error)) {
    return "Microphone permission denied — allow mic access in browser settings.";
  }
  const msg =
    error instanceof Error && error.message
      ? error.message
      : "Microphone unavailable";
  return context === "join"
    ? `Seated with mic muted (${msg}).`
    : `Could not enable microphone: ${msg}`;
}

function isParticipantMicMuted(participant: Participant): boolean {
  const micPub = participant.getTrackPublication(Track.Source.Microphone);
  if (!micPub) return true;
  return micPub.isMuted;
}

function parseParticipantRole(participant: Participant): {
  role: VoiceRole;
  canPublish: boolean;
  seatIndex?: number;
} {
  const canPublish = Boolean(participant.permissions?.canPublish);
  let metaRole: VoiceRole | undefined;
  let seatIndex: number | undefined;

  if (participant.metadata) {
    try {
      const parsed = JSON.parse(participant.metadata) as {
        role?: unknown;
        seatIndex?: unknown;
      };
      if (parsed.role === "speaker" || parsed.role === "listener") {
        metaRole = parsed.role;
      }
      if (
        typeof parsed.seatIndex === "number" &&
        Number.isInteger(parsed.seatIndex) &&
        parsed.seatIndex >= 0 &&
        parsed.seatIndex < 12
      ) {
        seatIndex = parsed.seatIndex;
      }
    } catch {
      // Ignore malformed metadata
    }
  }

  const role: VoiceRole = metaRole ?? (canPublish ? "speaker" : "listener");
  return { role, canPublish, seatIndex };
}

function snapshotParticipants(
  room: Room,
  speakingIds: Set<string>
): VoiceParticipantInfo[] {
  const localMeta = parseParticipantRole(room.localParticipant);
  const list: VoiceParticipantInfo[] = [
    {
      id: room.localParticipant.identity,
      name: room.localParticipant.name || "You",
      role: localMeta.role,
      canPublish: localMeta.canPublish,
      seatIndex: localMeta.seatIndex,
      isMuted:
        localMeta.role !== "speaker" ||
        isParticipantMicMuted(room.localParticipant),
      isSpeaking:
        localMeta.role === "speaker" &&
        speakingIds.has(room.localParticipant.identity),
      isLocal: true,
    },
  ];

  room.remoteParticipants.forEach((remote) => {
    const remoteMeta = parseParticipantRole(remote);
    const hasMicTrack = Boolean(
      remote.getTrackPublication(Track.Source.Microphone)
    );
    const effectiveRole: VoiceRole =
      remoteMeta.role === "speaker" ||
      remoteMeta.canPublish ||
      (hasMicTrack && !isParticipantMicMuted(remote))
        ? "speaker"
        : "listener";

    list.push({
      id: remote.identity,
      name: remote.name || remote.identity,
      role: effectiveRole,
      canPublish: remoteMeta.canPublish || hasMicTrack,
      seatIndex: remoteMeta.seatIndex,
      isMuted: effectiveRole !== "speaker" || isParticipantMicMuted(remote),
      isSpeaking:
        effectiveRole === "speaker" && speakingIds.has(remote.identity),
      isLocal: false,
    });
  });

  return list;
}

export class LiveKitVoiceAdapter implements VoiceClientAdapter {
  public readonly providerName = "livekit" as const;

  private room: Room | null = null;
  private audioContainer: HTMLDivElement | null = null;
  private callbacks: VoiceAdapterCallbacks | null = null;
  private serverSpeakingIds = new Set<string>();
  private speakingIds = new Set<string>();
  private localMicSpeaking = false;
  private localLastSpeechAt = 0;
  private localVadTimer: number | null = null;
  private localVadCtx: AudioContext | null = null;
  private localVadStream: MediaStream | null = null;
  private keepAliveCtx: AudioContext | null = null;
  private keepAliveAudio: HTMLAudioElement | null = null;
  private keepAliveStream: MediaStream | null = null;
  private keepAliveOsc: OscillatorNode | null = null;
  private lifecycleCleanup: (() => void) | null = null;
  private intentionalDisconnect = false;
  private activeConfig: VoiceConnectConfig | null = null;

  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === "undefined") return null;
    if (!this.audioContainer) {
      const container = document.createElement("div");
      container.setAttribute("data-watchtogether-voice-audio", "true");
      container.style.display = "none";
      document.body.appendChild(container);
      this.audioContainer = container;
    }
    return this.audioContainer;
  }

  private clearAudioContainer() {
    if (this.audioContainer) {
      this.audioContainer.innerHTML = "";
    }
  }

  private syncSpeakingSet() {
    const next = new Set(this.serverSpeakingIds);
    const localIdentity = this.room?.localParticipant?.identity;
    if (
      localIdentity &&
      this.localMicSpeaking &&
      this.room &&
      !isParticipantMicMuted(this.room.localParticipant)
    ) {
      next.add(localIdentity);
    }

    const changed =
      next.size !== this.speakingIds.size ||
      Array.from(next).some((id) => !this.speakingIds.has(id));

    if (changed) {
      this.speakingIds = next;
      this.callbacks?.onSpeakingChange(next);
      this.emitParticipants();
    }
  }

  private startBackgroundKeepAlive() {
    if (typeof window === "undefined") return;

    // Register MediaSession so Chrome/Android/iOS treats the watch party as an active background audio session
    if ("mediaSession" in navigator) {
      try {
        if (typeof MediaMetadata !== "undefined") {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: `${this.activeConfig?.roomCode || "Watch Room"} · Voice Live`,
            artist: "Imaginé",
            album: "WatchTogether",
          });
        }
        navigator.mediaSession.playbackState = "playing";
        navigator.mediaSession.setActionHandler("play", () => {
          void this.resumeBackgroundAudio();
        });
        navigator.mediaSession.setActionHandler("pause", () => {
          void this.resumeBackgroundAudio();
        });
      } catch {
        // Ignore browsers with partial MediaSession support
      }
    }

    if (!this.keepAliveAudio) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const dest = ctx.createMediaStreamDestination();
          osc.frequency.value = 180;
          gain.gain.value = 0.00008; // Sub-audible carrier keeps browser audio pipeline & timers alive in background
          osc.connect(gain);
          gain.connect(dest);
          osc.start();

          const container = this.ensureAudioContainer();
          const audioEl = document.createElement("audio");
          audioEl.setAttribute("playsinline", "true");
          audioEl.setAttribute("data-keepalive", "true");
          audioEl.autoplay = true;
          audioEl.srcObject = dest.stream;
          audioEl.volume = 0.01;
          if (container) {
            container.appendChild(audioEl);
          }
          void audioEl.play().catch(() => {});

          this.keepAliveCtx = ctx;
          this.keepAliveOsc = osc;
          this.keepAliveStream = dest.stream;
          this.keepAliveAudio = audioEl;
        }
      } catch {
        // Ignore WebAudio restrictions until next user gesture
      }
    } else {
      void this.resumeBackgroundAudio();
    }

    if (!this.lifecycleCleanup) {
      const handleLifecycleResume = () => {
        if (
          typeof document !== "undefined" &&
          document.visibilityState === "hidden"
        ) {
          return;
        }
        void this.resumeBackgroundAudio();
      };
      const handleUserGesture = () => {
        const needsResume =
          this.keepAliveCtx?.state === "suspended" ||
          this.localVadCtx?.state === "suspended" ||
          Boolean(this.keepAliveAudio && this.keepAliveAudio.paused) ||
          Boolean(this.room && !this.room.canPlaybackAudio);
        if (needsResume) {
          void this.resumeBackgroundAudio();
        }
      };
      document.addEventListener("visibilitychange", handleLifecycleResume);
      document.addEventListener("resume", handleLifecycleResume);
      window.addEventListener("focus", handleLifecycleResume);
      window.addEventListener("pointerdown", handleUserGesture, { passive: true });
      window.addEventListener("keydown", handleUserGesture, { passive: true });
      this.lifecycleCleanup = () => {
        document.removeEventListener("visibilitychange", handleLifecycleResume);
        document.removeEventListener("resume", handleLifecycleResume);
        window.removeEventListener("focus", handleLifecycleResume);
        window.removeEventListener("pointerdown", handleUserGesture);
        window.removeEventListener("keydown", handleUserGesture);
      };
    }
  }

  private async resumeBackgroundAudio() {
    if (this.keepAliveCtx && this.keepAliveCtx.state === "suspended") {
      try {
        await this.keepAliveCtx.resume();
      } catch {
        // Ignore until user gesture
      }
    }
    if (this.keepAliveAudio && this.keepAliveAudio.paused) {
      void this.keepAliveAudio.play().catch(() => {});
    }
    const isVisible =
      typeof document === "undefined" || document.visibilityState === "visible";
    if (
      isVisible &&
      this.localVadCtx &&
      this.localVadCtx.state === "suspended"
    ) {
      try {
        await this.localVadCtx.resume();
      } catch {
        // Ignore
      }
    }
    if (
      isVisible &&
      !this.localVadTimer &&
      !isIosDevice() &&
      this.room &&
      !isParticipantMicMuted(this.room.localParticipant)
    ) {
      this.startLocalVoiceMonitor(this.room);
    }
    if (this.audioContainer) {
      const elements = this.audioContainer.querySelectorAll("audio");
      elements.forEach((el) => {
        if (el.paused) {
          void el.play().catch(() => {});
        }
      });
    }
    if (this.room && !this.room.canPlaybackAudio) {
      try {
        await this.room.startAudio();
        this.callbacks?.onAudioPlaybackChange(this.room.canPlaybackAudio);
      } catch {
        // Ignore
      }
    }
  }

  private stopBackgroundKeepAlive() {
    if (this.lifecycleCleanup) {
      this.lifecycleCleanup();
      this.lifecycleCleanup = null;
    }
    if (this.keepAliveOsc) {
      try {
        this.keepAliveOsc.stop();
        this.keepAliveOsc.disconnect();
      } catch {
        // Ignore
      }
      this.keepAliveOsc = null;
    }
    if (this.keepAliveStream) {
      this.keepAliveStream.getTracks().forEach((t) => t.stop());
      this.keepAliveStream = null;
    }
    if (this.keepAliveAudio) {
      try {
        this.keepAliveAudio.pause();
        this.keepAliveAudio.srcObject = null;
        this.keepAliveAudio.remove();
      } catch {
        // Ignore
      }
      this.keepAliveAudio = null;
    }
    if (this.keepAliveCtx) {
      void this.keepAliveCtx.close().catch(() => {});
      this.keepAliveCtx = null;
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
      } catch {
        // Ignore
      }
    }
  }

  private stopLocalVoiceMonitor() {
    if (this.localVadTimer !== null) {
      window.clearInterval(this.localVadTimer);
      this.localVadTimer = null;
    }
    if (this.localVadStream) {
      this.localVadStream.getTracks().forEach((t) => t.stop());
      this.localVadStream = null;
    }
    if (this.localVadCtx) {
      void this.localVadCtx.close().catch(() => {});
      this.localVadCtx = null;
    }
    if (this.localMicSpeaking) {
      this.localMicSpeaking = false;
      this.syncSpeakingSet();
    }
  }

  private startLocalVoiceMonitor(room: Room) {
    this.stopLocalVoiceMonitor();
    if (typeof window === "undefined" || isIosDevice()) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }

    const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    const mediaTrack = micPub?.track?.mediaStreamTrack;
    if (!mediaTrack || micPub?.isMuted) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const clonedTrack = mediaTrack.clone();
      const stream = new MediaStream([clonedTrack]);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const samples = new Uint8Array(analyser.fftSize);
      this.localVadCtx = ctx;
      this.localVadStream = stream;

      this.localVadTimer = window.setInterval(() => {
        if (
          !this.room ||
          (typeof document !== "undefined" && document.visibilityState !== "visible") ||
          ctx.state !== "running" ||
          isParticipantMicMuted(this.room.localParticipant)
        ) {
          if (this.localMicSpeaking) {
            this.localMicSpeaking = false;
            this.syncSpeakingSet();
          }
          return;
        }
        analyser.getByteTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i += 1) {
          const norm = (samples[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / samples.length);
        const now = Date.now();
        if (rms > 0.015) {
          this.localLastSpeechAt = now;
          if (!this.localMicSpeaking) {
            this.localMicSpeaking = true;
            this.syncSpeakingSet();
          }
        } else if (this.localMicSpeaking && now - this.localLastSpeechAt > 320) {
          this.localMicSpeaking = false;
          this.syncSpeakingSet();
        }
      }, 90);
    } catch {
      // Fall back cleanly to LiveKit SFU ActiveSpeakersChanged
    }
  }

  private emitParticipants() {
    if (!this.room || !this.callbacks) return;
    this.callbacks.onParticipantsChange(
      snapshotParticipants(this.room, this.speakingIds)
    );
  }

  private async connectWithToken(params: {
    url: string;
    token: string;
    config: VoiceConnectConfig;
    callbacks: VoiceAdapterCallbacks;
  }): Promise<void> {
    const { url, token, config, callbacks } = params;
    const mode: VoiceRole = config.mode === "speaker" ? "speaker" : "listener";

    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: false,
      publishDefaults: {
        stopMicTrackOnMute: false,
      },
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: config.noiseSuppression,
        autoGainControl: true,
      },
    });

    this.room = room;
    this.activeConfig = { ...config, mode };

    room.on(
      RoomEvent.TrackSubscribed,
      (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const container = this.ensureAudioContainer();
        if (!container) return;

        const audioEl = track.attach() as HTMLAudioElement;
        audioEl.dataset.participantId = participant.identity;
        audioEl.autoplay = true;
        audioEl.setAttribute("playsinline", "true");
        container.appendChild(audioEl);
        void audioEl.play().catch(() => {});

        this.emitParticipants();
      }
    );

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        track.detach().forEach((el) => el.remove());
      }
      this.emitParticipants();
    });

    room.on(RoomEvent.ParticipantConnected, () => this.emitParticipants());
    room.on(RoomEvent.ParticipantDisconnected, () => this.emitParticipants());
    room.on(RoomEvent.ParticipantMetadataChanged, () => this.emitParticipants());
    room.on(RoomEvent.ParticipantPermissionsChanged, (prev, participant) => {
      if (participant.isLocal && !participant.permissions?.canPublish) {
        callbacks.onRoleChange("listener");
        callbacks.onMutedChange(true);
      } else if (participant.isLocal && prev?.canPublish !== participant.permissions?.canPublish) {
        const parsed = parseParticipantRole(participant);
        callbacks.onRoleChange(parsed.role);
      }
      this.emitParticipants();
    });
    room.on(RoomEvent.TrackMuted, () => {
      this.syncSpeakingSet();
      this.emitParticipants();
    });
    room.on(RoomEvent.TrackUnmuted, () => {
      this.startLocalVoiceMonitor(room);
      this.emitParticipants();
    });
    room.on(RoomEvent.LocalTrackPublished, () => {
      this.startLocalVoiceMonitor(room);
      this.emitParticipants();
    });
    room.on(RoomEvent.LocalTrackUnpublished, () => {
      this.stopLocalVoiceMonitor();
      this.emitParticipants();
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      this.serverSpeakingIds = new Set(speakers.map((s) => s.identity));
      this.syncSpeakingSet();
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      callbacks.onAudioPlaybackChange(room.canPlaybackAudio);
    });

    room.on(RoomEvent.Reconnecting, () => {
      callbacks.onStatusChange("reconnecting");
    });

    room.on(RoomEvent.Reconnected, () => {
      callbacks.onError(null);
      callbacks.onStatusChange("connected");
      this.emitParticipants();
    });

    room.on(RoomEvent.MediaDevicesError, (error: Error) => {
      callbacks.onError(formatMicErrorMessage(error, "toggle"));
    });

    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      this.stopLocalVoiceMonitor();
      this.stopBackgroundKeepAlive();
      this.clearAudioContainer();
      this.serverSpeakingIds = new Set();
      this.speakingIds = new Set();
      callbacks.onSpeakingChange(this.speakingIds);
      callbacks.onParticipantsChange([]);
      callbacks.onMutedChange(true);
      callbacks.onRoleChange("listener");

      if (
        !this.intentionalDisconnect &&
        reason !== DisconnectReason.CLIENT_INITIATED
      ) {
        callbacks.onStatusChange("error");
        callbacks.onError(
          "Room audio connection dropped. Tap to reconnect."
        );
      } else {
        callbacks.onStatusChange("disconnected");
      }
    });

    try {
      await room.connect(url, token);
      try {
        await room.startAudio();
      } catch {
        // Handled via AudioPlaybackStatusChanged / canPlaybackAudio
      }
      this.startBackgroundKeepAlive();
      callbacks.onAudioPlaybackChange(room.canPlaybackAudio);

      if (mode === "speaker") {
        callbacks.onRoleChange("speaker");
        await this.enableMicrophoneSafe(room, callbacks);
        this.startLocalVoiceMonitor(room);
      } else {
        // Strictly listen-only until user sits on a voice seat
        callbacks.onRoleChange("listener");
        callbacks.onMutedChange(true);
      }

      callbacks.onStatusChange("connected");
      this.emitParticipants();
    } catch (connectError) {
      this.clearAudioContainer();
      this.room = null;
      callbacks.onStatusChange("error");
      callbacks.onRoleChange("listener");
      if (mode === "speaker") {
        const message =
          connectError instanceof Error
            ? connectError.message
            : "Unable to connect to the LiveKit server.";
        callbacks.onError(
          `Could not connect to LiveKit (${message}).`
        );
      }
    }
  }

  private async enableMicrophoneSafe(
    room: Room,
    callbacks: VoiceAdapterCallbacks
  ): Promise<boolean> {
    try {
      await room.localParticipant.setMicrophoneEnabled(true, {
        echoCancellation: true,
        noiseSuppression: this.activeConfig?.noiseSuppression ?? true,
        autoGainControl: true,
      });
      callbacks.onMutedChange(false);
      return true;
    } catch (micError) {
      callbacks.onMutedChange(true);
      callbacks.onError(formatMicErrorMessage(micError, "join"));
      return false;
    }
  }

  private async waitForPublishPermission(room: Room, timeoutMs = 1500): Promise<boolean> {
    if (room.localParticipant.permissions?.canPublish) {
      return true;
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (allowed: boolean) => {
        if (settled) return;
        settled = true;
        room.off(RoomEvent.ParticipantPermissionsChanged, onPerm);
        window.clearTimeout(timer);
        resolve(allowed);
      };
      const onPerm = () => {
        if (room.localParticipant.permissions?.canPublish) {
          done(true);
        }
      };
      const timer = window.setTimeout(() => {
        done(Boolean(room.localParticipant.permissions?.canPublish));
      }, timeoutMs);
      room.on(RoomEvent.ParticipantPermissionsChanged, onPerm);
    });
  }

  public async connect(
    config: VoiceConnectConfig,
    callbacks: VoiceAdapterCallbacks
  ): Promise<void> {
    await this.disconnect();

    this.callbacks = callbacks;
    this.intentionalDisconnect = false;
    this.speakingIds = new Set();

    const mode: VoiceRole = config.mode === "speaker" ? "speaker" : "listener";
    callbacks.onError(null);
    callbacks.onStatusChange("connecting");
    callbacks.onRoleChange(mode);
    callbacks.onMutedChange(true);

    let payload: TokenApiResponse;
    let statusCode = 0;

    try {
      const response = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: config.roomCode,
          participantId: config.participantId,
          participantName: config.participantName,
          mode,
          seatIndex: config.seatIndex,
        }),
        cache: "no-store",
      });
      statusCode = response.status;
      payload = (await response.json()) as TokenApiResponse;
    } catch {
      callbacks.onStatusChange("error");
      if (mode === "speaker") {
        callbacks.onError(
          "Unable to reach the WatchTogether token endpoint. Check your connection and try again."
        );
      }
      return;
    }

    if (statusCode === 503 || payload.configured === false) {
      callbacks.onStatusChange("unconfigured");
      if (mode === "speaker") {
        callbacks.onError(
          payload.error ||
            "Voice server is not configured yet."
        );
      }
      return;
    }

    if (statusCode >= 400 || !payload.token || !payload.url) {
      callbacks.onStatusChange("error");
      callbacks.onError(
        payload.error || "Unable to issue a LiveKit access token."
      );
      return;
    }

    await this.connectWithToken({
      url: payload.url,
      token: payload.token,
      config,
      callbacks,
    });
  }

  public async setVoiceRole(params: {
    roomCode: string;
    participantId: string;
    participantName: string;
    noiseSuppression: boolean;
    mode: VoiceRole;
    seatIndex?: number;
  }): Promise<boolean> {
    const callbacks = this.callbacks;
    const room = this.room;

    if (!room || room.state !== "connected" || !callbacks) {
      if (!callbacks) return false;
      await this.connect(
        {
          roomCode: params.roomCode,
          participantId: params.participantId,
          participantName: params.participantName,
          noiseSuppression: params.noiseSuppression,
          mode: params.mode,
          seatIndex: params.seatIndex,
        },
        callbacks
      );
      return Boolean(this.room && this.room.state === "connected");
    }

    callbacks.onError(null);
    if (params.mode === "speaker") {
      try {
        await room.startAudio();
        callbacks.onAudioPlaybackChange(room.canPlaybackAudio);
      } catch {
        // Ignore until user taps again
      }
    } else {
      // Stop microphone immediately when stepping down from a seat
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // Ignore if mic was already inactive
      }
      callbacks.onMutedChange(true);
      callbacks.onRoleChange("listener");
    }

    let data: SeatRoleApiResponse;
    try {
      const res = await fetch("/api/livekit/seat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: params.roomCode,
          participantId: params.participantId,
          participantName: params.participantName,
          mode: params.mode,
          seatIndex: params.seatIndex,
        }),
        cache: "no-store",
      });
      data = (await res.json()) as SeatRoleApiResponse;
      if (!res.ok) {
        callbacks.onError(data.error || "Could not update seat permissions.");
        return false;
      }
    } catch {
      callbacks.onError("Network error while updating voice seat.");
      return false;
    }

    if (data.updated) {
      if (params.mode === "speaker") {
        callbacks.onRoleChange("speaker");
        const granted = await this.waitForPublishPermission(room);
        if (granted) {
          await this.enableMicrophoneSafe(room, callbacks);
          this.startLocalVoiceMonitor(room);
          this.emitParticipants();
          return true;
        }
        // Fallback if permission signal didn't arrive on time
        await this.connect(
          {
            roomCode: params.roomCode,
            participantId: params.participantId,
            participantName: params.participantName,
            noiseSuppression: params.noiseSuppression,
            mode: "speaker",
            seatIndex: params.seatIndex,
          },
          callbacks
        );
        return Boolean(this.room && this.room.state === "connected");
      }

      callbacks.onRoleChange("listener");
      callbacks.onMutedChange(true);
      this.emitParticipants();
      return true;
    }

    // Fallback: reconnect seamlessly with newly minted token when in-place update unavailable
    if (data.token && data.url) {
      await this.disconnect();
      this.callbacks = callbacks;
      this.intentionalDisconnect = false;
      await this.connectWithToken({
        url: data.url,
        token: data.token,
        config: {
          roomCode: params.roomCode,
          participantId: params.participantId,
          participantName: params.participantName,
          noiseSuppression: params.noiseSuppression,
          mode: params.mode,
          seatIndex: params.seatIndex,
        },
        callbacks,
      });
      return Boolean(this.room && this.room.state === "connected");
    }

    return false;
  }

  public async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    const activeRoom = this.room;
    this.room = null;
    this.activeConfig = null;

    this.stopLocalVoiceMonitor();
    this.stopBackgroundKeepAlive();

    if (activeRoom) {
      await activeRoom.disconnect();
    }
    this.clearAudioContainer();

    if (this.audioContainer) {
      this.audioContainer.remove();
      this.audioContainer = null;
    }

    this.serverSpeakingIds = new Set();
    this.speakingIds = new Set();
    this.callbacks?.onSpeakingChange(this.speakingIds);
    this.callbacks?.onParticipantsChange([]);
    this.callbacks?.onMutedChange(true);
    this.callbacks?.onRoleChange("listener");
    this.callbacks?.onStatusChange("disconnected");
  }

  public async setNoiseSuppression(enabled: boolean): Promise<void> {
    if (this.activeConfig) {
      this.activeConfig.noiseSuppression = enabled;
    }
    if (!this.room) return;
    const micPub = this.room.localParticipant.getTrackPublication(
      Track.Source.Microphone
    );
    const mediaTrack = micPub?.track?.mediaStreamTrack;
    if (!mediaTrack || typeof mediaTrack.applyConstraints !== "function") {
      return;
    }
    try {
      await mediaTrack.applyConstraints({
        noiseSuppression: enabled,
        echoCancellation: true,
        autoGainControl: true,
      });
    } catch {
      // Ignore devices or browsers that reject live constraint updates
    }
  }

  public async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
    if (!this.room) return false;
    if (enabled && !this.room.localParticipant.permissions?.canPublish) {
      this.callbacks?.onError("Take an empty + seat first to unmute and talk.");
      this.callbacks?.onMutedChange(true);
      return false;
    }
    try {
      await this.room.localParticipant.setMicrophoneEnabled(
        enabled,
        enabled
          ? {
              echoCancellation: true,
              noiseSuppression: this.activeConfig?.noiseSuppression ?? true,
              autoGainControl: true,
            }
          : undefined
      );
      this.callbacks?.onError(null);
      this.callbacks?.onMutedChange(!enabled);
      if (enabled) {
        this.startLocalVoiceMonitor(this.room);
      } else {
        this.stopLocalVoiceMonitor();
      }
      this.emitParticipants();
      return true;
    } catch (error) {
      this.callbacks?.onError(formatMicErrorMessage(error, "toggle"));
      this.callbacks?.onMutedChange(true);
      return false;
    }
  }

  public async unlockAudio(): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.startAudio();
      await this.resumeBackgroundAudio();
      this.callbacks?.onAudioPlaybackChange(this.room.canPlaybackAudio);
    } catch {
      this.callbacks?.onError("Tap again to enable room audio playback.");
    }
  }
}
