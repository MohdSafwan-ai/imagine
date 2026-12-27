import { del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { deleteCloudVideo, getCloudStorageConfig } from "@/lib/storage/s3Config";

interface DeleteStorageBody {
  key?: unknown;
  streamUrl?: unknown;
}

function isAllowedRoomVideoPath(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes("/avatars/") || lower.startsWith("avatars/")) {
    return false;
  }
  if (lower.includes("/stickers/") || lower.startsWith("stickers/")) {
    return false;
  }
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

  if ((key && !isAllowedRoomVideoPath(key)) || (streamUrl && !isAllowedRoomVideoPath(streamUrl))) {
    return NextResponse.json(
      { error: "Only room video uploads can be deleted from this endpoint." },
      { status: 403 }
    );
  }

  const s3Config = getCloudStorageConfig();
  if (s3Config && key) {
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

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim() && streamUrl) {
    try {
      await del(streamUrl);
      return NextResponse.json({ deleted: true });
    } catch (error) {
      console.error("Failed to delete Vercel Blob video:", error);
      return NextResponse.json(
        { error: "Failed to delete video from Vercel Blob." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { error: "No cloud storage provider configured for deletion." },
    { status: 400 }
  );
}
