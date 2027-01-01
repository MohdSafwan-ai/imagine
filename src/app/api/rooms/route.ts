import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { DEMO_MOVIES } from "@/lib/demo-data";
import { mapDbWatchRoom, type DbWatchRoomRow } from "@/lib/rooms";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { CinemaProvider, DemoMovie, VideoSourceType, VidSrcMovieMeta } from "@/types";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SAFE_INITIAL_SOURCE_TYPES = new Set<VideoSourceType>([
  "catalog",
  "youtube",
  "vidsrc",
  "url",
]);
const SAFE_CINEMA_PROVIDERS = new Set<CinemaProvider>([
  "cinesrc",
  "embedwave",
  "vidsrc",
]);

function generateSecureRoomCode(): string {
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += ROOM_CODE_CHARS[crypto.randomInt(ROOM_CODE_CHARS.length)];
  }
  return `WT-${suffix}`;
}

function sanitizeVidSrcMeta(raw: unknown): VidSrcMovieMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const mediaType = obj.mediaType === "tv" ? "tv" : obj.mediaType === "movie" ? "movie" : null;
  const id = typeof obj.id === "string" ? obj.id.trim().slice(0, 64) : "";
  if (!mediaType || !id) {
    return undefined;
  }

  const meta: VidSrcMovieMeta = { mediaType, id };
  if (typeof obj.tmdbId === "string" && obj.tmdbId.trim()) {
    meta.tmdbId = obj.tmdbId.trim().slice(0, 40);
  }
  if (typeof obj.imdbId === "string" && obj.imdbId.trim()) {
    meta.imdbId = obj.imdbId.trim().slice(0, 40);
  }
  if (
    typeof obj.provider === "string" &&
    SAFE_CINEMA_PROVIDERS.has(obj.provider as CinemaProvider)
  ) {
    meta.provider = obj.provider as CinemaProvider;
  }
  if (typeof obj.season === "number" && Number.isInteger(obj.season) && obj.season > 0) {
    meta.season = obj.season;
  }
  if (typeof obj.episode === "number" && Number.isInteger(obj.episode) && obj.episode > 0) {
    meta.episode = obj.episode;
  }
  return meta;
}

function sanitizeInitialMovie(raw: unknown): DemoMovie | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === "string" ? obj.id.trim().slice(0, 120) : "";
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 160) : "";
  const rawSourceType = typeof obj.sourceType === "string" ? obj.sourceType.trim() : "";
  const streamUrl =
    typeof obj.streamUrl === "string" ? obj.streamUrl.trim().slice(0, 2048) : "";

  if (!id || !title || !streamUrl) {
    return null;
  }
  if (!SAFE_INITIAL_SOURCE_TYPES.has(rawSourceType as VideoSourceType)) {
    return null;
  }
  const sourceType = rawSourceType as VideoSourceType;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(streamUrl);
  } catch {
    return null;
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return null;
  }

  const sanitized: DemoMovie = {
    id,
    title,
    subtitle:
      typeof obj.subtitle === "string" && obj.subtitle.trim()
        ? obj.subtitle.trim().slice(0, 160)
        : "WatchTogether Stream",
    genre:
      typeof obj.genre === "string" && obj.genre.trim()
        ? obj.genre.trim().slice(0, 80)
        : sourceType === "youtube"
          ? "YouTube"
          : sourceType === "vidsrc"
            ? "Cinema"
            : "Stream",
    year:
      typeof obj.year === "number" && Number.isFinite(obj.year)
        ? Math.trunc(obj.year)
        : new Date().getFullYear(),
    durationSeconds:
      typeof obj.durationSeconds === "number" &&
      Number.isFinite(obj.durationSeconds) &&
      obj.durationSeconds >= 0
        ? obj.durationSeconds
        : 0,
    posterGradient:
      typeof obj.posterGradient === "string" && obj.posterGradient.trim()
        ? obj.posterGradient.trim().slice(0, 120)
        : "from-[#1E293B] via-[#0F172A] to-[#090B10]",
    accentColor:
      typeof obj.accentColor === "string" && obj.accentColor.trim()
        ? obj.accentColor.trim().slice(0, 32)
        : "#38BDF8",
    synopsis:
      typeof obj.synopsis === "string" ? obj.synopsis.trim().slice(0, 500) : "",
    sourceType,
    streamUrl,
  };

  if (
    typeof obj.youtubeId === "string" &&
    /^[a-zA-Z0-9_-]{6,20}$/.test(obj.youtubeId.trim())
  ) {
    sanitized.youtubeId = obj.youtubeId.trim();
  }
  const vidsrcMeta = sanitizeVidSrcMeta(obj.vidsrcMeta);
  if (vidsrcMeta) {
    sanitized.vidsrcMeta = vidsrcMeta;
  }
  if (typeof obj.license === "string" && obj.license.trim()) {
    sanitized.license = obj.license.trim().slice(0, 120);
  }

  return sanitized;
}

interface CreateRoomBody {
  roomName?: unknown;
  movieId?: unknown;
  initialMovie?: unknown;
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
  const validatedInitialMovie = sanitizeInitialMovie(body.initialMovie);
  const selectedMovie =
    validatedInitialMovie ??
    DEMO_MOVIES.find((m) => m.id === requestedMovieId) ??
    DEMO_MOVIES[0];

  const dbMovieId = DEMO_MOVIES.some((m) => m.id === selectedMovie.id)
    ? selectedMovie.id
    : selectedMovie.id.slice(0, 40);

  let createdRow: DbWatchRoomRow | null = null;
  let lastErrorMessage = "";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidateCode = generateSecureRoomCode();
    const { data, error } = await supabase.rpc("room_create_for_account", {
      p_room_code: candidateCode,
      p_room_name: cleanName,
      p_movie_id: dbMovieId,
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
