import { connection, NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { mapDbRowToUserProfile, type DbProfileRow } from "@/lib/profile-helpers";
import { getSupabaseClient } from "@/lib/supabase/client";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: Request) {
  await connection();
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { authenticated: false, profile: null },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { authenticated: false, error: "Database temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("auth_get_verified_profile", {
    p_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    return NextResponse.json(
      { authenticated: false, error: "Could not verify session." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as (DbProfileRow & {
    email?: string;
  })[];
  const row = rows[0];
  if (!row?.id || !row.id.startsWith("acct_")) {
    return NextResponse.json(
      { authenticated: false, profile: null },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const profile = mapDbRowToUserProfile(row);
  profile.email = row.email || session.email;
  return NextResponse.json(
    { authenticated: true, profile },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}
