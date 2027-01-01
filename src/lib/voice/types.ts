export type VoiceProviderName = "livekit";

export type VoiceRole = "listener" | "speaker";

export type VoiceConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unconfigured"
  | "error";

export interface VoiceParticipantInfo {
  id: string;
  name: string;
  role: VoiceRole;
  canPublish: boolean;
  seatIndex?: number;
  isMuted: boolean;
  isSpeaking: boolean;
  isLocal: boolean;
}

export interface VoiceConnectConfig {
  roomCode: string;
  participantId: string;
  participantName: string;
  noiseSuppression: boolean;
  mode?: VoiceRole;
  seatIndex?: number;
}

export interface VoiceAdapterCallbacks {
  onStatusChange: (status: VoiceConnectionStatus) => void;
  onRoleChange: (role: VoiceRole) => void;
  onError: (message: string | null) => void;
  onParticipantsChange: (participants: VoiceParticipantInfo[]) => void;
  onSpeakingChange: (speakingIds: Set<string>) => void;
  onMutedChange: (muted: boolean) => void;
  onAudioPlaybackChange: (canPlayback: boolean) => void;
}

export interface VoiceClientAdapter {
  readonly providerName: VoiceProviderName;
  connect: (
    config: VoiceConnectConfig,
    callbacks: VoiceAdapterCallbacks
  ) => Promise<void>;
  disconnect: () => Promise<void>;
  setVoiceRole: (params: {
    roomCode: string;
    participantId: string;
    participantName: string;
    noiseSuppression: boolean;
    mode: VoiceRole;
    seatIndex?: number;
  }) => Promise<boolean>;
  setMicrophoneEnabled: (enabled: boolean) => Promise<boolean>;
  setNoiseSuppression?: (enabled: boolean) => Promise<void>;
  unlockAudio: () => Promise<void>;
}

export interface VoiceSessionController {
  providerName: VoiceProviderName;
  status: VoiceConnectionStatus;
  role: VoiceRole;
  isSeated: boolean;
  errorMessage: string | null;
  isMuted: boolean;
  canPlaybackAudio: boolean;
  participants: VoiceParticipantInfo[];
  speakingIds: Set<string>;
  joinAsListener: () => Promise<void>;
  claimVoiceSeat: (seatIndex?: number) => Promise<boolean>;
  stepDownToListener: () => Promise<void>;
  joinVoice: () => Promise<void>;
  leaveVoice: () => Promise<void>;
  toggleMute: () => Promise<boolean>;
  unlockAudio: () => Promise<void>;
  clearError: () => void;
}
