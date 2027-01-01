import { list } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MAX_BLOB_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB Hobby limit
const AUTO_DELETE_TTL_DAYS = 7;

export async function POST(request: Request): Promise<NextResponse> {
  const session = getServerSessionFromRequest(request);
  const isAuthenticatedUser = Boolean(session && session.userId.startsWith("acct_"));
  const hasVercelSignature = Boolean(
    request.headers.get("x-vercel-signature")?.trim()
  );

  if (!isAuthenticatedUser && !(process.env.BLOB_READ_WRITE_TOKEN?.trim() && hasVercelSignature)) {
    return NextResponse.json(
      { error: "Sign in with your account first to upload room videos." },
      { status: 401 }
    );
  }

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

  if (!isAuthenticatedUser && body.type !== "blob.upload-completed") {
    return NextResponse.json(
      { error: "Sign in with your account first to upload room videos." },
      { status: 401 }
    );
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!isAuthenticatedUser) {
          throw new Error("Sign in with your account first.");
        }
        if (!pathname.startsWith("rooms/") || pathname.includes("..")) {
          throw new Error("Only room video uploads under rooms/ are allowed.");
        }
        if (!VIDEO_EXT_REGEX.test(pathname)) {
          throw new Error(
            "Only video files (.mp4, .mov, .m4v, .webm, .mkv) are supported."
          );
        }

        let totalUsedBytes = 0;
        let cursor: string | undefined;
        do {
          const page = await list({ prefix: "rooms/", limit: 100, cursor });
          for (const blob of page.blobs) {
            totalUsedBytes += blob.size;
          }
          cursor = page.hasMore ? page.cursor : undefined;
        } while (cursor);

        const remainingBytes = Math.max(0, MAX_BLOB_UPLOAD_BYTES - totalUsedBytes);
        if (remainingBytes <= 0) {
          throw new Error(
            "Vercel Blob 1 GB storage cap is full. Delete older videos from the list first."
          );
        }

        return {
          addRandomSuffix: true,
          maximumSizeInBytes: remainingBytes,
          ttlDays: AUTO_DELETE_TTL_DAYS,
          tokenPayload: JSON.stringify({
            pathname,
            ttlDays: AUTO_DELETE_TTL_DAYS,
            userId: session?.userId,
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
