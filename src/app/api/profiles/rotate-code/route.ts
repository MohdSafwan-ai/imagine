import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { mapDbRowToUserProfile, type DbProfileRow } from "@/lib/profile-helpers";
import { getSupabaseClient } from "@/lib/supabase/client";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("profile_rotate_friend_code", {
    p_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    const unauthorized = (error.message || "").includes("Account verification failed");
    return NextResponse.json(
      {
        error: unauthorized
          ? "Session could not be verified. Please sign in again."
          : error.message || "Failed to rotate Imaginé ID code.",
      },
      { status: unauthorized ? 401 : 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as (DbProfileRow & {
    email?: string;
  })[];
  const row = rows[0];
  if (!row?.id || !row.id.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Failed to rotate Imaginé ID code." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const profile = mapDbRowToUserProfile(row);
  profile.email = row.email || session.email;
  return NextResponse.json({ profile }, { headers: PRIVATE_NO_STORE_HEADERS });
}
