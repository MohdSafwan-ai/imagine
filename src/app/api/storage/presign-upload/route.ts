import { list } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { sanitizeRoomCode } from "@/lib/utils";
import {
  createPresignedCloudUpload,
  getCloudStorageConfig,
  inferVideoMimeType,
} from "@/lib/storage/s3Config";

const SUPABASE_FREE_MAX_BYTES = 50 * 1024 * 1024;
const VERCEL_BLOB_HOBBY_MAX_BYTES = 1024 * 1024 * 1024;
const CLOUD_S3_SINGLE_PUT_MAX_BYTES = 5 * 1024 * 1024 * 1024;

function formatBytes(bytes: number): string {
  const clamped = Math.max(0, bytes);
  if (clamped < 1024) return `${clamped} B`;
  if (clamped < 1024 * 1024) return `${(clamped / 1024).toFixed(1)} KB`;
  if (clamped < 1024 * 1024 * 1024) {
    return `${(clamped / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(clamped / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface PresignUploadRequestBody {
  roomCode?: unknown;
  fileName?: unknown;
  contentType?: unknown;
  fileSize?: unknown;
}

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first to upload room videos." },
      { status: 401 }
    );
  }

  let body: PresignUploadRequestBody;
  try {
    body = (await request.json()) as PresignUploadRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const rawRoomCode = typeof body.roomCode === "string" ? body.roomCode : "ROOM";
  const cleanRoomCode = sanitizeRoomCode(rawRoomCode) || "ROOM";
  const rawFileName =
    typeof body.fileName === "string" && body.fileName.trim()
      ? body.fileName.trim()
      : "video.mp4";
  const safeFileName =
    rawFileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "video.mp4";

  const fileSize =
    typeof body.fileSize === "number" &&
    Number.isFinite(body.fileSize) &&
    body.fileSize > 0
      ? body.fileSize
      : 0;

  // Priority 1: External S3-compatible bucket (Cloudflare R2 / Backblaze B2)
  const s3Config = getCloudStorageConfig();
  if (s3Config) {
    if (fileSize > CLOUD_S3_SINGLE_PUT_MAX_BYTES) {
      return NextResponse.json(
        {
          error: "File exceeds the 5 GB single-upload limit for cloud buckets.",
        },
        { status: 400 }
      );
    }

    const rawContentType =
      typeof body.contentType === "string" ? body.contentType.trim() : "";
    const contentType = inferVideoMimeType(safeFileName, rawContentType);
    const key = `rooms/${cleanRoomCode}/${Date.now()}-${safeFileName}`;

    try {
      const { uploadUrl, streamUrl } = await createPresignedCloudUpload({
        config: s3Config,
        key,
        contentType,
      });

      return NextResponse.json({
        configured: true,
        uploadMode: "s3-presign",
        provider: s3Config.providerLabel,
        key,
        contentType,
        uploadUrl,
        streamUrl,
        maxFileBytes: CLOUD_S3_SINGLE_PUT_MAX_BYTES,
      });
    } catch (error) {
      console.error("Failed to create presigned cloud upload URL:", error);
      return NextResponse.json(
        { error: "Failed to initialize cloud upload URL." },
        { status: 500 }
      );
    }
  }

  // Priority 2: Provisioned Vercel Blob store (up to 1 GB store capacity)
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    let totalUsedBytes = 0;
    let cursor: string | undefined;
    try {
      do {
        const page = await list({ prefix: "rooms/", limit: 100, cursor });
        for (const blob of page.blobs) {
          totalUsedBytes += blob.size;
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    } catch (error) {
      console.error("Failed to inspect Vercel Blob storage usage:", error);
      return NextResponse.json(
        { error: "Could not verify available Vercel Blob storage capacity." },
        { status: 500 }
      );
    }

    const remainingBytes = Math.max(0, VERCEL_BLOB_HOBBY_MAX_BYTES - totalUsedBytes);

    if (fileSize > VERCEL_BLOB_HOBBY_MAX_BYTES) {
      return NextResponse.json(
        {
          error: `This file (${formatBytes(fileSize)}) exceeds the 1 GB Vercel Blob free storage cap (${formatBytes(remainingBytes)} remaining). Compress to <= 1 GB MP4 or delete older videos from the list.`,
          remainingBytes,
          totalUsedBytes,
          storageLimitBytes: VERCEL_BLOB_HOBBY_MAX_BYTES,
        },
        { status: 400 }
      );
    }

    if (totalUsedBytes + fileSize > VERCEL_BLOB_HOBBY_MAX_BYTES) {
      return NextResponse.json(
        {
          error: `Not enough Vercel Blob storage space: ${formatBytes(remainingBytes)} remaining of 1 GB cap, but this video is ${formatBytes(fileSize)}. Delete older videos from the list first.`,
          remainingBytes,
          totalUsedBytes,
          storageLimitBytes: VERCEL_BLOB_HOBBY_MAX_BYTES,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      configured: true,
      uploadMode: "vercel-blob",
      provider: "Vercel Blob",
      key: `rooms/${cleanRoomCode}/${Date.now()}-${safeFileName}`,
      handleUploadUrl: "/api/storage/blob-upload",
      maxFileBytes: VERCEL_BLOB_HOBBY_MAX_BYTES,
      remainingBytes,
    });
  }

  // Priority 3: Built-in Supabase Storage (<= 50 MB)
  return NextResponse.json({
    configured: false,
    uploadMode: "supabase",
    provider: "supabase",
    maxFileBytes: SUPABASE_FREE_MAX_BYTES,
  });
}
