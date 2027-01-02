import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { getSupabaseClient } from "@/lib/supabase/client";
import { isValidRoomCode, normalizeRoomCodeInput } from "@/lib/utils";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function DELETE(
  request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in as the room host to clear chat history." },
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

  const { data, error } = await supabase.rpc("room_clear_messages_for_host", {
    p_room_code: code,
    p_host_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    const unauthorized = (error.message || "").includes("Account verification failed");
    return NextResponse.json(
      { error: unauthorized ? "Session verification failed." : "Could not clear chat history." },
      { status: unauthorized ? 401 : 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Only the room host can clear room messages." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { cleared: true },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}
