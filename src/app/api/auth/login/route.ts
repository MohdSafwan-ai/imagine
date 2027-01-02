import { NextResponse } from "next/server";
import { buildSessionCookieHeader, createSessionToken } from "@/lib/auth-session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/types";

interface RpcAccountRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  avatar_url: string;
  role_badge: string;
  bio: string;
  favorite_place: string;
  friend_code?: string;
}

export async function POST(request: Request) {
  const rate = checkRateLimit({
    key: `auth-login:${getClientIp(request)}`,
    limit: 15,
    windowMs: 5 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Enter both email and password." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database is not configured for sign in." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase.rpc("auth_login_email_account", {
    p_email: email,
    p_password: password,
  });

  if (error) {
    if ((error.message || "").includes("INVALID_CREDENTIALS")) {
      return NextResponse.json(
        { error: "Incorrect email or password." },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Could not sign in." },
      { status: 500 }
    );
  }

  const rows = (Array.isArray(data) ? data : [data]) as RpcAccountRow[];
  const row = rows[0];
  if (!row?.id) {
    return NextResponse.json(
      { error: "Incorrect email or password." },
      { status: 401 }
    );
  }

  const profile: UserProfile = {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    initials: row.initials,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url || "",
    roleBadge: row.role_badge || "Member",
    bio: row.bio || "",
    favoritePlace: row.favorite_place || "",
    hasPin: false,
    friendCode: row.friend_code || "",
  };

  const token = createSessionToken({ userId: profile.id, email: row.email });
  const response = NextResponse.json(
    { profile },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
  response.headers.set("Set-Cookie", buildSessionCookieHeader(token, request));
  return response;
}
