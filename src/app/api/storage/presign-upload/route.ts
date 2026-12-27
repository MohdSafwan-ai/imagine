import { NextResponse } from "next/server";
import { sanitizeRoomCode } from "@/lib/utils";
import {
  createPresignedCloudUpload,
  getCloudStorageConfig,
  inferVideoMimeType,
} from "@/lib/storage/s3Config";

const SUPABASE_FREE_MAX_BYTES = 50 * 1024 * 1024;
const VERCEL_BLOB_HOBBY_MAX_BYTES = 1024 * 1024 * 1024;
const CLOUD_S3_SINGLE_PUT_MAX_BYTES = 5 * 1024 * 1024 * 1024;

interface PresignUploadRequestBody {
  roomCode?: unknown;
  fileName?: unknown;
  contentType?: unknown;
  fileSize?: unknown;
}

export async function POST(request: Request) {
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
    typeof body.fileSize === "number" && Number.isFinite(body.fileSize)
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
    if (fileSize > VERCEL_BLOB_HOBBY_MAX_BYTES) {
      return NextResponse.json(
        {
          error:
            "This file exceeds the 1 GB Vercel Blob free storage cap. Compress to <= 1 GB MP4 or delete older videos from the list.",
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
