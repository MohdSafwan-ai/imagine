"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LiveKitVoiceAdapter } from "@/lib/voice/livekitAdapter";
import type {
  VoiceAdapterCallbacks,
  VoiceClientAdapter,
  VoiceConnectionStatus,
  VoiceParticipantInfo,
  VoiceRole,
  VoiceSessionController,
} from "@/lib/voice/types";

export type {
  VoiceConnectionStatus,
  VoiceParticipantInfo,
  VoiceRole,
  VoiceSessionController,
};

interface UseLiveKitVoiceOptions {
  roomCode: string;
  participantId: string;
  participantName: string;
  noiseSuppression?: boolean;
  adapterFactory?: () => VoiceClientAdapter;
}

export function useLiveKitVoice({
  roomCode,
  participantId,
  participantName,
  noiseSuppression = true,
  adapterFactory,
}: UseLiveKitVoiceOptions): VoiceSessionController {
  const [status, setStatus] = useState<VoiceConnectionStatus>("disconnected");
  const [role, setRole] = useState<VoiceRole>("listener");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [canPlaybackAudio, setCanPlaybackAudio] = useState<boolean>(true);
  const [participants, setParticipants] = useState<VoiceParticipantInfo[]>([]);
  const [speakingIds, setSpeakingIds] = useState<Set<string>>(new Set());

  const adapterRef = useRef<VoiceClientAdapter | null>(null);
  const statusRef = useRef<VoiceConnectionStatus>("disconnected");
  const roleRef = useRef<VoiceRole>("listener");
  const isMutedRef = useRef<boolean>(true);
  const connectedIdentityRef = useRef<string | null>(null);
  const inFlightConnectRef = useRef<Promise<boolean> | null>(null);
  const userLeftRoomRef = useRef<boolean>(false);
  const intendedRoleRef = useRef<VoiceRole>("listener");
  const intendedSeatIndexRef = useRef<number | undefined>(undefined);

  const roomCodeRef = useRef(roomCode);
  const participantIdRef = useRef(participantId);
  const participantNameRef = useRef(participantName);
  const noiseSuppressionRef = useRef(noiseSuppression);

  useEffect(() => {
    roomCodeRef.current = roomCode;
    participantIdRef.current = participantId;
    participantNameRef.current = participantName;
    noiseSuppressionRef.current = noiseSuppression;
  }, [roomCode, participantId, participantName, noiseSuppression]);

  useEffect(() => {
    if (adapterRef.current) {
      void adapterRef.current.setNoiseSuppression?.(noiseSuppression);
    }
  }, [noiseSuppression]);

  const handleStatusChange = useCallback((next: VoiceConnectionStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const handleRoleChange = useCallback((next: VoiceRole) => {
    roleRef.current = next;
    setRole(next);
  }, []);

  const handleMutedChange = useCallback((next: boolean) => {
    isMutedRef.current = next;
    setIsMuted(next);
  }, []);

  const getCallbacks = useCallback(
    (): VoiceAdapterCallbacks => ({
      onStatusChange: handleStatusChange,
      onRoleChange: handleRoleChange,
      onError: setErrorMessage,
      onParticipantsChange: setParticipants,
      onSpeakingChange: setSpeakingIds,
      onMutedChange: handleMutedChange,
      onAudioPlaybackChange: setCanPlaybackAudio,
    }),
    [handleMutedChange, handleRoleChange, handleStatusChange]
  );

  const getAdapter = useCallback((): VoiceClientAdapter => {
    if (!adapterRef.current) {
      const created = adapterFactory
        ? adapterFactory()
        : new LiveKitVoiceAdapter();
      adapterRef.current = created;
      return created;
    }
    return adapterRef.current;
  }, [adapterFactory]);

  useEffect(() => {
    return () => {
      if (adapterRef.current) {
        connectedIdentityRef.current = null;
        void adapterRef.current.disconnect();
        adapterRef.current = null;
      }
    };
  }, []);

  const connectWithMode = useCallback(
    async (mode: VoiceRole, seatIndex?: number): Promise<boolean> => {
      userLeftRoomRef.current = false;
      intendedRoleRef.current = mode;
      intendedSeatIndexRef.current = mode === "speaker" ? seatIndex : undefined;
      const targetKey = `${roomCodeRef.current}::${participantIdRef.current}`;
      if (inFlightConnectRef.current) {
        await inFlightConnectRef.current;
      }

      const adapter = getAdapter();
      connectedIdentityRef.current = targetKey;

      const task = adapter
        .connect(
          {
            roomCode: roomCodeRef.current,
            participantId: participantIdRef.current,
            participantName: participantNameRef.current,
            noiseSuppression: noiseSuppressionRef.current,
            mode,
            seatIndex,
          },
          getCallbacks()
        )
        .then(() =>
          mode === "speaker"
            ? statusRef.current === "connected" && roleRef.current === "speaker"
            : statusRef.current === "connected"
        )
        .catch(() => false)
        .finally(() => {
          inFlightConnectRef.current = null;
        });

      inFlightConnectRef.current = task;
      return task;
    },
    [getAdapter, getCallbacks]
  );

  const joinAsListener = useCallback(async () => {
    userLeftRoomRef.current = false;
    intendedRoleRef.current = "listener";
    intendedSeatIndexRef.current = undefined;
    const targetKey = `${roomCodeRef.current}::${participantIdRef.current}`;
    const currentStatus = statusRef.current;
    if (
      connectedIdentityRef.current === targetKey &&
      (currentStatus === "connecting" ||
        currentStatus === "connected" ||
        currentStatus === "reconnecting" ||
        currentStatus === "unconfigured")
    ) {
      return;
    }
    await connectWithMode("listener");
  }, [connectWithMode]);

  const claimVoiceSeat = useCallback(
    async (seatIndex?: number): Promise<boolean> => {
      userLeftRoomRef.current = false;
      intendedRoleRef.current = "speaker";
      intendedSeatIndexRef.current = seatIndex;
      const adapter = getAdapter();
      const targetKey = `${roomCodeRef.current}::${participantIdRef.current}`;
      if (inFlightConnectRef.current) {
        await inFlightConnectRef.current;
      }
      if (
        statusRef.current === "connected" &&
        connectedIdentityRef.current === targetKey
      ) {
        const updated = await adapter.setVoiceRole({
          roomCode: roomCodeRef.current,
          participantId: participantIdRef.current,
          participantName: participantNameRef.current,
          noiseSuppression: noiseSuppressionRef.current,
          mode: "speaker",
          seatIndex,
        });
        return (
          updated &&
          statusRef.current === "connected" &&
          roleRef.current === "speaker"
        );
      }
      return connectWithMode("speaker", seatIndex);
    },
    [connectWithMode, getAdapter]
  );

  const stepDownToListener = useCallback(async () => {
    intendedRoleRef.current = "listener";
    intendedSeatIndexRef.current = undefined;
    const adapter = getAdapter();
    if (statusRef.current === "connected") {
      await adapter.setVoiceRole({
        roomCode: roomCodeRef.current,
        participantId: participantIdRef.current,
        participantName: participantNameRef.current,
        noiseSuppression: noiseSuppressionRef.current,
        mode: "listener",
      });
    } else {
      handleRoleChange("listener");
      handleMutedChange(true);
    }
  }, [getAdapter, handleMutedChange, handleRoleChange]);

  const joinVoice = useCallback(async () => {
    await claimVoiceSeat();
  }, [claimVoiceSeat]);

  const leaveVoice = useCallback(async () => {
    userLeftRoomRef.current = true;
    connectedIdentityRef.current = null;
    if (adapterRef.current) {
      await adapterRef.current.disconnect();
    }
  }, []);

  // Reconnect dropped WebRTC voice or resume backgrounded audio seamlessly on tab return / focus
  useEffect(() => {
    if (typeof window === "undefined") return;
    const recoverVoiceIfDropped = () => {
      if (userLeftRoomRef.current) return;
      if (document.visibilityState && document.visibilityState !== "visible") return;
      const st = statusRef.current;
      if (st === "error" || st === "disconnected") {
        void connectWithMode(intendedRoleRef.current, intendedSeatIndexRef.current);
      } else if (st === "connected") {
        void adapterRef.current?.unlockAudio();
      }
    };
    document.addEventListener("visibilitychange", recoverVoiceIfDropped);
    document.addEventListener("resume", recoverVoiceIfDropped);
    window.addEventListener("pageshow", recoverVoiceIfDropped);
    window.addEventListener("focus", recoverVoiceIfDropped);
    window.addEventListener("online", recoverVoiceIfDropped);
    return () => {
      document.removeEventListener("visibilitychange", recoverVoiceIfDropped);
      document.removeEventListener("resume", recoverVoiceIfDropped);
      window.removeEventListener("pageshow", recoverVoiceIfDropped);
      window.removeEventListener("focus", recoverVoiceIfDropped);
      window.removeEventListener("online", recoverVoiceIfDropped);
    };
  }, [connectWithMode]);

  const toggleMute = useCallback(async (): Promise<boolean> => {
    if (
      !adapterRef.current ||
      statusRef.current !== "connected" ||
      roleRef.current !== "speaker"
    ) {
      return false;
    }
    return adapterRef.current.setMicrophoneEnabled(isMutedRef.current);
  }, []);

  const unlockAudio = useCallback(async () => {
    if (!adapterRef.current) return;
    await adapterRef.current.unlockAudio();
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    providerName: "livekit",
    status,
    role,
    isSeated: status === "connected" && role === "speaker",
    errorMessage,
    isMuted,
    canPlaybackAudio,
    participants,
    speakingIds,
    joinAsListener,
    claimVoiceSeat,
    stepDownToListener,
    joinVoice,
    leaveVoice,
    toggleMute,
    unlockAudio,
    clearError,
  };
}
