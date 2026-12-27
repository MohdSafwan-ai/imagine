import { NextResponse } from "next/server";
import { sanitizeRoomCode } from "@/lib/utils";
import type { VoiceRole } from "@/lib/voice/types";
import {
  getVoiceServerConfig,
  mintLiveKitParticipantToken,
  updateLiveKitParticipantRole,
} from "@/lib/voice/serverConfig";

interface SeatRoleBody {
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
      { configured: false, error: "LiveKit is not configured." },
      { status: 503 }
    );
  }

  let body: SeatRoleBody;
  try {
    body = (await request.json()) as SeatRoleBody;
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
      { configured: true, error: "roomCode and participantId are required." },
      { status: 400 }
    );
  }

  const roomName = `wt-${sanitizeRoomCode(rawRoom).toLowerCase()}`;

  const updated = await updateLiveKitParticipantRole({
    config,
    roomName,
    participantId,
    mode,
    seatIndex,
  });

  if (updated) {
    return NextResponse.json(
      { configured: true, updated: true, mode },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }

  // Fallback token in case in-place RoomService update wasn't reachable on self-hosted URL
  const token = await mintLiveKitParticipantToken({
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
      updated: false,
      token,
      url: config.url,
      mode,
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
