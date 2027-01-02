import { list, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { MAX_CHAT_PHOTO_BYTES } from "@/lib/chat-media";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSupabaseClient } from "@/lib/supabase/client";
import { sanitizeRoomCode } from "@/lib/utils";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const VERCEL_BLOB_CAP_BYTES = 1024 * 1024 * 1024;
const SUPABASE_BUCKET = "room-videos";
const MAX_BLOB_LIST_PAGES = 10;

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

interface DetectedImageFormat {
  ext: "jpg" | "png" | "gif" | "webp";
  contentType: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
}

interface WatchRoomLookupRow {
  room_code: string;
  is_active: boolean;
}

/**
 * Inspect file header bytes to ensure uploaded data is genuinely a supported image.
 */
function detectImageFormatFromMagic(
  buffer: Buffer
): DetectedImageFormat | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }

  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: "png", contentType: "image/png" };
  }

  if (
    buffer.length >= 4 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return { ext: "gif", contentType: "image/gif" };
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }

  return null;
}

async function getApproximateBlobUsedBytes(): Promise<number> {
  let totalUsedBytes = 0;
  let cursor: string | undefined;

  for (let pageIndex = 0; pageIndex < MAX_BLOB_LIST_PAGES; pageIndex += 1) {
    const page = await list({ limit: 1000, cursor });
    for (const blob of page.blobs) {
      totalUsedBytes += blob.size;
    }
    if (!page.hasMore || !page.cursor) {
      break;
    }
    cursor = page.cursor;
  }

  return totalUsedBytes;
}

export async function POST(request: Request) {
  const rate = checkRateLimit({
    key: `chat-photo:${getClientIp(request)}`,
    limit: 24,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Sending photos too quickly. Wait a few seconds." },
      {
        status: 429,
        headers: {
          ...PRIVATE_NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data with a photo and roomCode." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rawRoomCodeValue = formData.get("roomCode");
  const rawRoomCode =
    typeof rawRoomCodeValue === "string" ? rawRoomCodeValue.trim() : "";
  if (!rawRoomCode || !/[a-zA-Z0-9]/.test(rawRoomCode)) {
    return NextResponse.json(
      { error: "A valid room code is required." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const roomCode = sanitizeRoomCode(rawRoomCode);
  if (roomCode.length < 3 || !/[A-Z0-9]/.test(roomCode)) {
    return NextResponse.json(
      { error: "Invalid room code." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const session = getServerSessionFromRequest(request);
  const hasAccountSession = Boolean(
    session && session.userId.startsWith("acct_")
  );
  const supabase = getSupabaseClient();

  let room: WatchRoomLookupRow | null = null;
  if (supabase) {
    const { data: roomData, error: roomErr } = await supabase
      .from("watch_rooms")
      .select("room_code,is_active")
      .eq("room_code", roomCode)
      .maybeSingle();

    if (roomErr) {
      return NextResponse.json(
        { error: "Could not verify watch room status." },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    room = (roomData as WatchRoomLookupRow | null) ?? null;
    if (!room || !room.is_active) {
      return NextResponse.json(
        {
          error: hasAccountSession
            ? "Active watch room not found. Join or create an active room first."
            : "Sign in or join an active watch room to share photos.",
        },
        {
          status: hasAccountSession ? 403 : 401,
          headers: PRIVATE_NO_STORE_HEADERS,
        }
      );
    }
  } else if (!hasAccountSession) {
    return NextResponse.json(
      { error: "Sign in with your account to share photos." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Select a photo file to upload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (file.size <= 0 || file.size > MAX_CHAT_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "Photo must be between 1 byte and 6 MB." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const declaredMime = (file.type || "").toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME.has(declaredMime)) {
    return NextResponse.json(
      { error: "Use JPG, PNG, WebP, or GIF images for chat photos." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_CHAT_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "Photo must be between 1 byte and 6 MB." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const detected = detectImageFormatFromMagic(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: "Invalid or corrupted image file." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { ext, contentType } = detected;
  const pathname = `chat-photos/${roomCode}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  let imageUrl = "";
  let storedPathname = pathname;
  const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());

  if (hasBlobToken) {
    try {
      const approxUsedBytes = await getApproximateBlobUsedBytes();
      if (approxUsedBytes + buffer.byteLength > VERCEL_BLOB_CAP_BYTES) {
        throw new Error("Vercel Blob 1 GB storage cap reached.");
      }

      const blob = await put(pathname, buffer, {
        access: "public",
        contentType,
        addRandomSuffix: true,
      });
      imageUrl = blob.url;
      storedPathname = blob.pathname;
    } catch (blobError) {
      console.warn(
        "Chat photo Vercel Blob upload failed; attempting Supabase fallback:",
        blobError
      );
      if (!supabase) {
        const isCapReached =
          blobError instanceof Error &&
          blobError.message.includes("storage cap reached");
        return NextResponse.json(
          {
            error: isCapReached
              ? "Photo storage capacity limit reached."
              : "Could not upload chat photo right now.",
          },
          {
            status: isCapReached ? 400 : 503,
            headers: PRIVATE_NO_STORE_HEADERS,
          }
        );
      }
    }
  }

  if (!imageUrl) {
    if (!supabase) {
      return NextResponse.json(
        { error: "Storage is not configured for photo uploads." },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { error: uploadErr } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(pathname, buffer, { contentType, upsert: false });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Photo upload failed: ${uploadErr.message}` },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(pathname);
    imageUrl = publicUrl;
    storedPathname = pathname;
  }

  return NextResponse.json(
    { imageUrl, pathname: storedPathname },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
  );
}
