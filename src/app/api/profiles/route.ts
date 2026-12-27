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
    return NextResponse.json({ profile: null }, { headers: PRIVATE_NO_STORE_HEADERS });
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { profile: null, error: "Database temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("auth_get_verified_profile", {
    p_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    return NextResponse.json(
      { profile: null, error: "Failed to load profile." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as (DbProfileRow & {
    email?: string;
  })[];
  const row = rows[0];
  if (!row?.id || !row.id.startsWith("acct_")) {
    return NextResponse.json({ profile: null }, { headers: PRIVATE_NO_STORE_HEADERS });
  }

  const profile = mapDbRowToUserProfile(row);
  profile.email = row.email || session.email;
  return NextResponse.json({ profile }, { headers: PRIVATE_NO_STORE_HEADERS });
}

interface ProfileRequestBody {
  action?: "save";
  displayName?: unknown;
  bio?: unknown;
  favoritePlace?: unknown;
  roleBadge?: unknown;
}

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: ProfileRequestBody;
  try {
    body = (await request.json()) as ProfileRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rawName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (!rawName) {
    return NextResponse.json(
      { error: "Display name cannot be empty." },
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

  const cleanName = rawName.slice(0, 40);
  const cleanBio =
    typeof body.bio === "string" ? body.bio.trim().slice(0, 160) : "";
  const cleanPlace =
    typeof body.favoritePlace === "string"
      ? body.favoritePlace.trim().slice(0, 80)
      : "";
  const cleanBadge =
    typeof body.roleBadge === "string" && body.roleBadge.trim()
      ? body.roleBadge.trim().slice(0, 24)
      : "Member";

  const { data: updatedData, error: updateError } = await supabase.rpc(
    "profile_save_details_for_account",
    {
      p_id: session.userId,
      p_email: session.email,
      p_display_name: cleanName,
      p_bio: cleanBio,
      p_favorite_place: cleanPlace,
      p_role_badge: cleanBadge,
    }
  );

  if (updateError) {
    const unauthorized = (updateError.message || "").includes("Account verification failed");
    return NextResponse.json(
      { error: unauthorized ? "Session could not be verified. Please sign in again." : updateError.message || "Failed to save profile details." },
      { status: unauthorized ? 401 : 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(updatedData)
    ? updatedData
    : updatedData
      ? [updatedData]
      : []) as (DbProfileRow & { email?: string })[];
  const updated = rows[0];
  if (!updated?.id) {
    return NextResponse.json(
      { error: "Failed to save profile details." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const profile = mapDbRowToUserProfile(updated);
  profile.email = updated.email || session.email;
  return NextResponse.json({ profile }, { headers: PRIVATE_NO_STORE_HEADERS });
}
