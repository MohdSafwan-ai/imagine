import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MAX_BLOB_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB Hobby limit
const AUTO_DELETE_TTL_DAYS = 7;

export async function POST(request: Request): Promise<NextResponse> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return NextResponse.json(
      { error: "Vercel Blob storage is not configured." },
      { status: 503 }
    );
  }

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON upload request." },
      { status: 400 }
    );
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!VIDEO_EXT_REGEX.test(pathname)) {
          throw new Error(
            "Only video files (.mp4, .mov, .m4v, .webm, .mkv) are supported."
          );
        }

        return {
          addRandomSuffix: true,
          maximumSizeInBytes: MAX_BLOB_UPLOAD_BYTES,
          ttlDays: AUTO_DELETE_TTL_DAYS,
          tokenPayload: JSON.stringify({
            pathname,
            ttlDays: AUTO_DELETE_TTL_DAYS,
          }),
        };
      },
      onUploadCompleted: async () => {
        // Room sync persists the movie URL via WatchTogether realtime room_state
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to authorize cloud video upload.",
      },
      { status: 400 }
    );
  }
}
