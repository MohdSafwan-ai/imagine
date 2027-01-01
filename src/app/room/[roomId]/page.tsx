import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { ArrowLeft, Film, Plus } from "lucide-react";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth-session";
import type { DbWatchRoomRow } from "@/lib/rooms";
import { getSupabaseClient } from "@/lib/supabase/client";
import { isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";
import type { DemoMovie, VideoSourceType } from "@/types";
import { WatchRoomShell } from "@/components/room/WatchRoomShell";

const VALID_HYDRATED_SOURCE_TYPES = new Set<VideoSourceType>([
  "catalog",
  "url",
  "upload",
  "youtube",
  "vidsrc",
]);

function parseHydratedMovie(raw: unknown): DemoMovie | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  const sourceType = typeof obj.sourceType === "string" ? obj.sourceType.trim() : "";
  const streamUrl = typeof obj.streamUrl === "string" ? obj.streamUrl.trim() : "";

  if (
    !id ||
    !title ||
    !streamUrl ||
    !VALID_HYDRATED_SOURCE_TYPES.has(sourceType as VideoSourceType)
  ) {
    return undefined;
  }

  return obj as unknown as DemoMovie;
}

function RoomNotFoundView({ attemptedCode }: { attemptedCode: string }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#07090F] px-4 py-8 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(560px circle at 15% 15%, rgba(56, 189, 248, 0.12), transparent 68%)",
            "radial-gradient(600px circle at 85% 80%, rgba(148, 163, 184, 0.08), transparent 68%)",
          ].join(", "),
        }}
      />

      <div className="liquid-glass-elevated animate-sheet-in relative z-10 w-full max-w-md rounded-[28px] p-6 text-center sm:p-7">
        <div className="liquid-glass-slot mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-sky-300">
          <Film className="h-6 w-6" aria-hidden="true" />
        </div>

        <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 font-mono text-[11px] font-semibold tracking-wider text-zinc-200">
          CODE: {attemptedCode || "INVALID"}
        </p>

        <h1 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
          Room Does Not Exist
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
          No active watch room matches this code. Ask your host to create a room first and share the generated invite ID.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/?action=create"
            className="liquid-btn-primary liquid-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create a Room
          </Link>
          <Link
            href="/"
            className="liquid-glass-pill liquid-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back Home
          </Link>
        </div>
      </div>
    </div>
  );
}

async function RoomContent({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const { roomId } = await params;
  const query = await searchParams;

  const cleanCode = normalizeRoomCodeInput(roomId || "");
  if (!isValidRoomCode(cleanCode)) {
    return <RoomNotFoundView attemptedCode={cleanCode || roomId} />;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return <RoomNotFoundView attemptedCode={cleanCode} />;
  }

  const [roomResult, stateResult] = await Promise.all([
    supabase
      .from("watch_rooms")
      .select("room_code,room_name,movie_id,host_id,host_name,is_active")
      .eq("room_code", cleanCode)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("room_state")
      .select("movie_json,is_playing,playback_time,updated_at")
      .eq("room_code", cleanCode)
      .maybeSingle(),
  ]);

  const row = roomResult.data as Pick<
    DbWatchRoomRow,
    "room_code" | "room_name" | "movie_id" | "host_id" | "host_name" | "is_active"
  > | null;

  if (roomResult.error || !row || !row.is_active) {
    return <RoomNotFoundView attemptedCode={cleanCode} />;
  }

  const stateRow =
    !stateResult.error && stateResult.data
      ? (stateResult.data as {
          movie_json?: unknown;
          is_playing?: unknown;
          playback_time?: unknown;
          updated_at?: unknown;
        })
      : null;

  const hydratedMovie = parseHydratedMovie(stateRow?.movie_json);
  const hydratedIsPlaying =
    stateRow && typeof stateRow.is_playing === "boolean"
      ? stateRow.is_playing
      : undefined;
  const rawPlaybackTime =
    stateRow &&
    stateRow.playback_time !== null &&
    stateRow.playback_time !== undefined
      ? Number(stateRow.playback_time)
      : NaN;
  const hydratedPlaybackTime =
    Number.isFinite(rawPlaybackTime) && rawPlaybackTime >= 0
      ? rawPlaybackTime
      : undefined;
  const parsedUpdatedAtMs =
    stateRow && typeof stateRow.updated_at === "string"
      ? Date.parse(stateRow.updated_at)
      : NaN;
  const hydratedUpdatedAtMs = Number.isFinite(parsedUpdatedAtMs)
    ? parsedUpdatedAtMs
    : undefined;

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(sessionToken);

  const queryName = typeof query.name === "string" ? query.name : undefined;
  const queryMovie = typeof query.movie === "string" ? query.movie : undefined;
  const isOriginalHost = Boolean(session?.userId && session.userId === row.host_id);
  const host = isOriginalHost;

  return (
    <WatchRoomShell
      roomId={row.room_code}
      initialName={row.room_name || queryName}
      initialMovieId={row.movie_id || queryMovie}
      initialHost={host}
      initialMovie={hydratedMovie}
      initialIsPlaying={hydratedIsPlaying}
      initialPlaybackTime={hydratedPlaybackTime}
      initialStateUpdatedAtMs={hydratedUpdatedAtMs}
    />
  );
}

function RoomSkeleton() {
  return (
    <div className="min-h-screen bg-[#090B10] p-4 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="h-14 rounded-2xl bg-[#121622] animate-pulse" />
        <div className="aspect-video w-full rounded-2xl bg-[#121622] animate-pulse" />
        <div className="h-32 rounded-2xl bg-[#121622] animate-pulse" />
      </div>
    </div>
  );
}

export default function RoomPage({
  params,
  searchParams,
}: PageProps<"/room/[roomId]">) {
  return (
    <Suspense fallback={<RoomSkeleton />}>
      <RoomContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
