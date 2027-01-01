import { del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { deleteCloudVideo, getCloudStorageConfig } from "@/lib/storage/s3Config";
import { getSupabaseClient } from "@/lib/supabase/client";

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;
const SUPABASE_BUCKET = "room-videos";
const RESERVED_PREFIXES = ["avatars/", "stickers/", "assets/"];

interface DeleteStorageBody {
  key?: unknown;
  streamUrl?: unknown;
}

function hasUnsafePathSegments(value: string): boolean {
  if (value.includes("..") || value.includes("\\")) {
    return true;
  }
  const lower = value.toLowerCase();
  return RESERVED_PREFIXES.some(
    (prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`)
  );
}

function isAllowedRoomVideoPath(value: string): boolean {
  if (!value || hasUnsafePathSegments(value)) {
    return false;
  }
  const lower = value.toLowerCase();
  if (lower.startsWith("rooms/") || lower.includes("/rooms/")) {
    return true;
  }
  try {
    const parsed = new URL(value);
    const pathname = parsed.pathname.replace(/^\/+/, "").toLowerCase();
    return pathname.startsWith("rooms/") || pathname.includes("/rooms/");
  } catch {
    return false;
  }
}

function normalizeRelativeSupabasePath(rawPath: string): string | null {
  const cleaned = rawPath.replace(/^\/+/, "");
  if (!cleaned || hasUnsafePathSegments(cleaned)) {
    return null;
  }
  if (!VIDEO_EXT_REGEX.test(cleaned)) {
    return null;
  }
  const segments = cleaned.split("/").filter(Boolean);
  if (segments.length < 2) {
    return null;
  }
  const firstSegment = segments[0].toLowerCase();
  if (
    firstSegment === "avatars" ||
    firstSegment === "stickers" ||
    firstSegment === "assets"
  ) {
    return null;
  }
  // Allow rooms/<roomCode>/... or legacy <roomCode>/...
  return segments.join("/");
}

function extractSupabaseRoomVideoPath(key: string, streamUrl: string): string | null {
  if (key) {
    if (/^https?:\/\//i.test(key)) {
      return extractSupabaseRoomVideoPath("", key);
    }
    return normalizeRelativeSupabasePath(key);
  }
  if (!streamUrl) {
    return null;
  }
  try {
    const parsed = new URL(streamUrl);
    const markers = [
      `/storage/v1/object/public/${SUPABASE_BUCKET}/`,
      `/storage/v1/object/sign/${SUPABASE_BUCKET}/`,
      `/storage/v1/object/${SUPABASE_BUCKET}/`,
      `/${SUPABASE_BUCKET}/`,
    ];
    for (const marker of markers) {
      const idx = parsed.pathname.indexOf(marker);
      if (idx >= 0) {
        const rawRelative = parsed.pathname.slice(idx + marker.length);
        const decoded = decodeURIComponent(rawRelative);
        return normalizeRelativeSupabasePath(decoded);
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first." },
      { status: 401 }
    );
  }

  let body: DeleteStorageBody;
  try {
    body = (await request.json()) as DeleteStorageBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const key = typeof body.key === "string" ? body.key.trim() : "";
  const streamUrl =
    typeof body.streamUrl === "string" ? body.streamUrl.trim() : "";

  if (!key && !streamUrl) {
    return NextResponse.json(
      { error: "File key or streamUrl is required." },
      { status: 400 }
    );
  }

  const s3Config = getCloudStorageConfig();
  if (s3Config) {
    if (
      (key && !isAllowedRoomVideoPath(key)) ||
      (streamUrl && !isAllowedRoomVideoPath(streamUrl))
    ) {
      return NextResponse.json(
        { error: "Only room video uploads can be deleted from this endpoint." },
        { status: 403 }
      );
    }
    if (!key) {
      return NextResponse.json(
        { error: "File key is required for cloud bucket deletion." },
        { status: 400 }
      );
    }
    try {
      await deleteCloudVideo(s3Config, key);
      return NextResponse.json({ deleted: true });
    } catch (error) {
      console.error("Failed to delete S3 video:", error);
      return NextResponse.json(
        { error: "Failed to delete video from cloud bucket." },
        { status: 500 }
      );
    }
  }

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    if (
      (key && !isAllowedRoomVideoPath(key)) ||
      (streamUrl && !isAllowedRoomVideoPath(streamUrl))
    ) {
      return NextResponse.json(
        { error: "Only room video uploads can be deleted from this endpoint." },
        { status: 403 }
      );
    }
    const target = streamUrl || key;
    try {
      await del(target);
      return NextResponse.json({ deleted: true });
    } catch (error) {
      console.error("Failed to delete Vercel Blob video:", error);
      return NextResponse.json(
        { error: "Failed to delete video from Vercel Blob." },
        { status: 500 }
      );
    }
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const objectPath = extractSupabaseRoomVideoPath(key, streamUrl);
    if (!objectPath) {
      return NextResponse.json(
        { error: "Only room video uploads can be deleted from this endpoint." },
        { status: 403 }
      );
    }

    try {
      const { error } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .remove([objectPath]);
      if (error) {
        return NextResponse.json(
          { error: `Failed to delete video from Supabase Storage: ${error.message}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ deleted: true });
    } catch (error) {
      console.error("Failed to delete Supabase Storage video:", error);
      return NextResponse.json(
        { error: "Failed to delete video from Supabase Storage." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { error: "No cloud storage provider configured for deletion." },
    { status: 400 }
  );
}
