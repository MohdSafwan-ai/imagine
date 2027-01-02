import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseClient } from "@/lib/supabase/client";
import { isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";
import type { VoiceRole } from "@/lib/voice/types";
import {
  getVoiceServerConfig,
  mintLiveKitParticipantToken,
} from "@/lib/voice/serverConfig";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

interface TokenRequestBody {
  roomCode?: unknown;
  participantId?: unknown;
  participantName?: unknown;
  mode?: unknown;
  seatIndex?: unknown;
}

export async function POST(request: Request) {
  const rate = checkRateLimit({
    key: `lk-token:${getClientIp(request)}`,
    limit: 45,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { configured: true, error: "Too many voice token requests. Wait a moment." },
      {
        status: 429,
        headers: {
          ...PRIVATE_NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  const config = getVoiceServerConfig();

  if (!config) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Self-hosted LiveKit is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in .env.local.",
      },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: TokenRequestBody;
  try {
    body = (await request.json()) as TokenRequestBody;
  } catch {
    return NextResponse.json(
      { configured: true, error: "Invalid JSON request body." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const cleanRoomCode = normalizeRoomCodeInput(
    typeof body.roomCode === "string" ? body.roomCode : ""
  );
  const rawParticipantId =
    typeof body.participantId === "string" ? body.participantId.trim().slice(0, 80) : "";
  const participantName =
    typeof body.participantName === "string" && body.participantName.trim()
      ? body.participantName.trim().slice(0, 40)
      : "Guest";
  const mode: VoiceRole = body.mode === "speaker" ? "speaker" : "listener";
  const seatIndex =
    typeof body.seatIndex === "number" &&
    Number.isInteger(body.seatIndex) &&
    body.seatIndex >= 0 &&
    body.seatIndex < 12
      ? body.seatIndex
      : undefined;

  if (!isValidRoomCode(cleanRoomCode) || !rawParticipantId) {
    return NextResponse.json(
      {
        configured: true,
        error: "Valid roomCode (WT-XXXX) and participantId are required.",
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const session = getServerSessionFromRequest(request);
  const sessionAccountId =
    session && session.userId.startsWith("acct_") ? session.userId : null;
  let effectiveParticipantId = rawParticipantId;

  if (sessionAccountId) {
    effectiveParticipantId = sessionAccountId;
  } else if (!rawParticipantId.startsWith("guest-")) {
    return NextResponse.json(
      { configured: true, error: "Sign in to use your account voice identity." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: activeRoom, error: roomErr } = await supabase
      .from("watch_rooms")
      .select("room_code")
      .eq("room_code", cleanRoomCode)
      .eq("is_active", true)
      .maybeSingle();

    if (roomErr) {
      return NextResponse.json(
        { configured: true, error: "Could not verify watch room status." },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (!activeRoom) {
      return NextResponse.json(
        { configured: true, error: "Watch room not found or has ended." },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
  }

  const roomName = `wt-${cleanRoomCode.toLowerCase()}`;

  const jwt = await mintLiveKitParticipantToken({
    config,
    roomName,
    participantId: effectiveParticipantId,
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
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}
