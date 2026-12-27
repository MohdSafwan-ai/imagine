import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import type { VoiceProviderName, VoiceRole } from "@/lib/voice/types";

export interface LiveKitServerConfig {
  provider: VoiceProviderName;
  url: string;
  httpUrl: string;
  apiKey: string;
  apiSecret: string;
}

function toHttpServiceUrl(wsOrHttpUrl: string): string {
  if (wsOrHttpUrl.startsWith("wss://")) {
    return `https://${wsOrHttpUrl.slice(6)}`;
  }
  if (wsOrHttpUrl.startsWith("ws://")) {
    return `http://${wsOrHttpUrl.slice(5)}`;
  }
  return wsOrHttpUrl;
}

export function getVoiceServerConfig(): LiveKitServerConfig | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!url || !apiKey || !apiSecret) {
    return null;
  }

  return {
    provider: "livekit",
    url,
    httpUrl: toHttpServiceUrl(url),
    apiKey,
    apiSecret,
  };
}

export function buildVoiceMetadata(role: VoiceRole, seatIndex?: number): string {
  return JSON.stringify(
    role === "speaker" && typeof seatIndex === "number"
      ? { role: "speaker", seatIndex }
      : { role }
  );
}

export async function mintLiveKitParticipantToken(params: {
  config: LiveKitServerConfig;
  roomName: string;
  participantId: string;
  participantName: string;
  mode?: VoiceRole;
  seatIndex?: number;
}): Promise<string> {
  const {
    config,
    roomName,
    participantId,
    participantName,
    mode = "listener",
    seatIndex,
  } = params;
  const canPublish = mode === "speaker";

  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: participantId.slice(0, 64),
    name: participantName.slice(0, 48) || "Guest",
    metadata: buildVoiceMetadata(mode, seatIndex),
    ttl: "4h",
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export async function updateLiveKitParticipantRole(params: {
  config: LiveKitServerConfig;
  roomName: string;
  participantId: string;
  mode: VoiceRole;
  seatIndex?: number;
}): Promise<boolean> {
  const { config, roomName, participantId, mode, seatIndex } = params;
  const canPublish = mode === "speaker";

  try {
    const client = new RoomServiceClient(
      config.httpUrl,
      config.apiKey,
      config.apiSecret
    );
    await client.updateParticipant(roomName, participantId.slice(0, 64), {
      metadata: buildVoiceMetadata(mode, seatIndex),
      permission: {
        canPublish,
        canSubscribe: true,
        canPublishData: true,
      },
    });
    return true;
  } catch {
    return false;
  }
}
