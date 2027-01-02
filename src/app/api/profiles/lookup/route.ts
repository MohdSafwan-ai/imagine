import { connection, NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { FriendPublicCard } from "@/types";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

interface LookupProfileRow {
  id: string;
  username: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  avatar_url?: string | null;
  role_badge?: string | null;
  bio?: string | null;
  friend_code?: string | null;
}

export async function GET(request: Request) {
  await connection();
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const code = (new URL(request.url).searchParams.get("code") || "").trim().slice(0, 64);
  if (!code) {
    return NextResponse.json(
      { error: "Enter an Imaginé ID code." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("profile_lookup_by_friend_code", {
    p_requester_id: session.userId,
    p_requester_email: session.email,
    p_code: code,
  });

  if (error) {
    const unauthorized = (error.message || "").includes("Account verification failed");
    return NextResponse.json(
      {
        error: unauthorized
          ? "Session could not be verified. Please sign in again."
          : error.message || "Could not look up Imaginé ID code.",
      },
      { status: unauthorized ? 401 : 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as LookupProfileRow[];
  const row = rows[0];
  if (!row?.id) {
    return NextResponse.json(
      { error: "No user found with that Imaginé ID code." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const friend: FriendPublicCard = {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    initials: row.initials,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url || "",
    roleBadge: row.role_badge || "Member",
    bio: row.bio || "",
    friendCode: row.friend_code || "",
  };

  return NextResponse.json({ friend }, { headers: PRIVATE_NO_STORE_HEADERS });
}
