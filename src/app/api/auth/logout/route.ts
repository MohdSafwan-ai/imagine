import { NextResponse } from "next/server";
import { buildClearSessionCookieHeader } from "@/lib/auth-session";

export async function POST(request: Request) {
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
  response.headers.set("Set-Cookie", buildClearSessionCookieHeader(request));
  return response;
}
