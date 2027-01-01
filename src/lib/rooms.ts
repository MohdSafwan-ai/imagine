import type { DemoMovie } from "@/types";

export interface WatchRoomRecord {
  roomCode: string;
  roomName: string;
  movieId: string;
  hostId: string;
  hostName: string;
  isActive: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface DbWatchRoomRow {
  room_code: string;
  room_name: string;
  movie_id: string;
  host_id: string;
  host_name: string;
  is_active: boolean;
  created_at: string;
  last_active_at: string;
}

export function mapDbWatchRoom(row: DbWatchRoomRow): WatchRoomRecord {
  return {
    roomCode: row.room_code,
    roomName: row.room_name || "Watch Room",
    movieId: row.movie_id || "big-buck-bunny",
    hostId: row.host_id,
    hostName: row.host_name || "Host",
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    lastActiveAt: row.last_active_at,
  };
}

export async function createRoomOnServer(params: {
  roomName?: string;
  movieId?: string;
  initialMovie?: DemoMovie;
}): Promise<{ room?: WatchRoomRecord; error?: string; status?: number }> {
  try {
    const res = await fetch("/api/rooms", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomName: params.roomName ?? "",
        movieId: params.movieId ?? params.initialMovie?.id ?? "big-buck-bunny",
        initialMovie: params.initialMovie,
      }),
    });

    const data = (await res.json()) as { room?: WatchRoomRecord; error?: string };
    if (!res.ok || !data.room) {
      return {
        error: data.error || "Could not create room. Please try again.",
        status: res.status,
      };
    }

    return { room: data.room, status: res.status };
  } catch {
    return { error: "Network error while creating room." };
  }
}

export async function lookupActiveRoomOnServer(
  roomCode: string
): Promise<{ exists: boolean; room?: WatchRoomRecord; error?: string }> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
      cache: "no-store",
      credentials: "same-origin",
    });

    const data = (await res.json()) as {
      exists?: boolean;
      room?: WatchRoomRecord;
      error?: string;
    };

    if (!res.ok || !data.exists || !data.room) {
      return {
        exists: false,
        error:
          data.error ||
          `No active room found for code "${roomCode}". Ask your host to create a room first.`,
      };
    }

    return { exists: true, room: data.room };
  } catch {
    return {
      exists: false,
      error: "Could not verify room code right now. Please try again.",
    };
  }
}

export async function endRoomOnServer(roomCode: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    return res.ok;
  } catch {
    return false;
  }
}
