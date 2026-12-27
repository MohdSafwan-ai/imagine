import { NextResponse } from "next/server";
import { sanitizeRoomCode } from "@/lib/utils";
import type { VoiceRole } from "@/lib/voice/types";
import {
  getVoiceServerConfig,
  mintLiveKitParticipantToken,
} from "@/lib/voice/serverConfig";

interface TokenRequestBody {
  roomCode?: unknown;
  participantId?: unknown;
  participantName?: unknown;
  mode?: unknown;
  seatIndex?: unknown;
}

export async function POST(request: Request) {
  const config = getVoiceServerConfig();

  if (!config) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Self-hosted LiveKit is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in .env.local.",
      },
      { status: 503 }
    );
  }

  let body: TokenRequestBody;
  try {
    body = (await request.json()) as TokenRequestBody;
  } catch {
    return NextResponse.json(
      { configured: true, error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const rawRoom = typeof body.roomCode === "string" ? body.roomCode : "";
  const participantId =
    typeof body.participantId === "string" ? body.participantId.trim() : "";
  const participantName =
    typeof body.participantName === "string"
      ? body.participantName.trim()
      : "Guest";
  const mode: VoiceRole = body.mode === "speaker" ? "speaker" : "listener";
  const seatIndex =
    typeof body.seatIndex === "number" &&
    Number.isInteger(body.seatIndex) &&
    body.seatIndex >= 0 &&
    body.seatIndex < 12
      ? body.seatIndex
      : undefined;

  if (!rawRoom || !participantId) {
    return NextResponse.json(
      {
        configured: true,
        error: "roomCode and participantId are required.",
      },
      { status: 400 }
    );
  }

  const roomName = `wt-${sanitizeRoomCode(rawRoom).toLowerCase()}`;

  const jwt = await mintLiveKitParticipantToken({
    config,
    roomName,
    participantId,
    participantName,
    mode,
    seatIndex,
  });

  return NextResponse.json(
    {
      configured: true,
      provider: config.provider,
      token: jwt,
      url: config.url,
      room: roomName,
      mode,
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
