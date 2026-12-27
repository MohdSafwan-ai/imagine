import { connection, NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { mapDbWatchRoom, type DbWatchRoomRow } from "@/lib/rooms";
import { getSupabaseClient } from "@/lib/supabase/client";
import { isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  await connection();
  const { roomCode: rawCode } = await context.params;
  const code = normalizeRoomCodeInput(rawCode || "");

  if (!isValidRoomCode(code)) {
    return NextResponse.json(
      {
        exists: false,
        error: "Invalid room code. Enter a generated room ID such as WT-XXXX.",
      },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { exists: false, error: "Room service temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase
    .from("watch_rooms")
    .select(
      "room_code,room_name,movie_id,host_id,host_name,is_active,created_at,last_active_at"
    )
    .eq("room_code", code)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { exists: false, error: "Could not verify room status." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (!data) {
    return NextResponse.json(
      {
        exists: false,
        error: `No active room found for code "${code}". Create a room first or check the invite code.`,
      },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      exists: true,
      room: mapDbWatchRoom(data as DbWatchRoomRow),
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in first to end a room." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { roomCode: rawCode } = await context.params;
  const code = normalizeRoomCodeInput(rawCode || "");
  if (!isValidRoomCode(code)) {
    return NextResponse.json(
      { error: "Invalid room code." },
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

  const { data, error } = await supabase.rpc("room_deactivate_for_host", {
    p_room_code: code,
    p_host_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    return NextResponse.json(
      { error: "Could not end room." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ended: Boolean(data) },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}
