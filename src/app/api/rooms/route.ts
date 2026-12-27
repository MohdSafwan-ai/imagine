import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { DEMO_MOVIES } from "@/lib/demo-data";
import { mapDbWatchRoom, type DbWatchRoomRow } from "@/lib/rooms";
import { getSupabaseClient } from "@/lib/supabase/client";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateSecureRoomCode(): string {
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += ROOM_CODE_CHARS[crypto.randomInt(ROOM_CODE_CHARS.length)];
  }
  return `WT-${suffix}`;
}

interface CreateRoomBody {
  roomName?: unknown;
  movieId?: unknown;
}

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first to create a room." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: CreateRoomBody;
  try {
    body = (await request.json()) as CreateRoomBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Room service temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const cleanName =
    typeof body.roomName === "string" && body.roomName.trim()
      ? body.roomName.trim().slice(0, 40)
      : "Watch Room";

  const requestedMovieId =
    typeof body.movieId === "string" ? body.movieId.trim() : "";
  const selectedMovie =
    DEMO_MOVIES.find((m) => m.id === requestedMovieId) ?? DEMO_MOVIES[0];

  let createdRow: DbWatchRoomRow | null = null;
  let lastErrorMessage = "";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidateCode = generateSecureRoomCode();
    const { data, error } = await supabase.rpc("room_create_for_account", {
      p_room_code: candidateCode,
      p_room_name: cleanName,
      p_movie_id: selectedMovie.id,
      p_host_id: session.userId,
      p_email: session.email,
    });

    if (!error) {
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as DbWatchRoomRow[];
      if (rows[0]?.room_code) {
        createdRow = rows[0];
        break;
      }
    } else {
      lastErrorMessage = error.message || "Failed to create room.";
      if (lastErrorMessage.includes("Account verification failed")) {
        return NextResponse.json(
          { error: "Session verification failed. Please sign in again." },
          { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
      if (!lastErrorMessage.toLowerCase().includes("duplicate")) {
        break;
      }
    }
  }

  if (!createdRow) {
    return NextResponse.json(
      { error: lastErrorMessage || "Could not create watch room." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  // Seed initial room_state so host & joining friends share the same starting movie immediately
  await supabase.from("room_state").upsert(
    {
      room_code: createdRow.room_code,
      movie_json: selectedMovie,
      is_playing: false,
      playback_time: 0,
      updated_by: session.userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "room_code" }
  );

  return NextResponse.json(
    { room: mapDbWatchRoom(createdRow) },
    { status: 201, headers: PRIVATE_NO_STORE_HEADERS }
  );
}
