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

const SIGNUP_AVATAR_GRADIENTS = [
  "from-[#1E293B] to-[#334155]",
  "from-[#0F172A] to-[#1E3A5F]",
  "from-[#064E3B] to-[#0F766E]",
  "from-[#172554] to-[#1D4ED8]",
];

export async function POST(request: Request) {
  const rate = checkRateLimit({
    key: `auth-signup:${getClientIp(request)}`,
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts. Wait a few minutes before retrying." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: {
    email?: unknown;
    password?: unknown;
    confirmPassword?: unknown;
    displayName?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : "";
  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim().slice(0, 40) : "";

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 }
    );
  }

  if (password.length < 6) {
    return NextResponse.json(
      { error: "Create a password with at least 6 characters." },
      { status: 400 }
    );
  }

  if (confirmPassword && password !== confirmPassword) {
    return NextResponse.json(
      { error: "Passwords do not match." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database is not configured for account signup." },
      { status: 503 }
    );
  }

  const colorIdx = email.length % SIGNUP_AVATAR_GRADIENTS.length;
  const { data, error } = await supabase.rpc("auth_create_email_account", {
    p_email: email,
    p_password: password,
    p_display_name: displayName || email.split("@")[0] || "Member",
    p_avatar_color: SIGNUP_AVATAR_GRADIENTS[colorIdx],
  });

  if (error) {
    const msg = error.message || "";
    if (msg.includes("EMAIL_EXISTS")) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }
    if (msg.includes("WEAK_PASSWORD")) {
      return NextResponse.json(
        { error: "Create a password with at least 6 characters." },
        { status: 400 }
      );
    }
    if (msg.includes("INVALID_EMAIL")) {
      return NextResponse.json(
        { error: "Enter a valid email address." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Could not create account." },
      { status: 500 }
    );
  }

  const rows = (Array.isArray(data) ? data : [data]) as RpcAccountRow[];
  const row = rows[0];
  if (!row?.id) {
    return NextResponse.json(
      { error: "Account created but profile could not be loaded." },
      { status: 500 }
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
