import { del, list } from "@vercel/blob";
import { connection, NextResponse } from "next/server";
import {
  deleteCloudVideo,
  formatObjectTitle,
  getCloudStorageConfig,
  listCloudVideos,
} from "@/lib/storage/s3Config";

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;
const VERCEL_BLOB_HOBBY_LIMIT_BYTES = 1024 * 1024 * 1024;
const AUTO_DELETE_DAYS = 7;
const AUTO_DELETE_MS = AUTO_DELETE_DAYS * 24 * 60 * 60 * 1000;

export async function GET() {
  await connection();
  const cutoffMs = Date.now() - AUTO_DELETE_MS;

  const s3Config = getCloudStorageConfig();
  if (s3Config) {
    try {
      const allItems = await listCloudVideos(s3Config);
      const expiredItems = allItems.filter((item) => {
        const uploadedMs = item.lastModified ? Date.parse(item.lastModified) : NaN;
        return Number.isFinite(uploadedMs) && uploadedMs < cutoffMs;
      });

      if (expiredItems.length > 0) {
        await Promise.allSettled(
          expiredItems.map((item) => deleteCloudVideo(s3Config, item.key))
        );
      }

      const activeItems = allItems
        .filter((item) => !expiredItems.some((exp) => exp.key === item.key))
        .map((item) => {
          const uploadedMs = item.lastModified
            ? Date.parse(item.lastModified)
            : Date.now();
          return {
            ...item,
            expiresAt: new Date(uploadedMs + AUTO_DELETE_MS).toISOString(),
          };
        });

      const totalSizeBytes = activeItems.reduce(
        (sum, item) => sum + item.sizeBytes,
        0
      );

      return NextResponse.json({
        configured: true,
        provider: s3Config.providerLabel,
        canDelete: true,
        ttlDays: AUTO_DELETE_DAYS,
        maxFileBytes: 5 * 1024 * 1024 * 1024,
        storageLimitBytes: null,
        totalSizeBytes,
        items: activeItems,
      });
    } catch (error) {
      console.error("Failed to list cloud bucket videos:", error);
      return NextResponse.json(
        {
          configured: true,
          provider: s3Config.providerLabel,
          canDelete: false,
          ttlDays: AUTO_DELETE_DAYS,
          items: [],
          error: "Could not read cloud bucket contents. Check bucket permissions.",
        },
        { status: 500 }
      );
    }
  }

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    try {
      const { blobs } = await list({ prefix: "rooms/", limit: 50 });
      const roomVideoBlobs = blobs.filter(
        (blob) =>
          blob.pathname.startsWith("rooms/") && VIDEO_EXT_REGEX.test(blob.pathname)
      );
      const expiredBlobs = roomVideoBlobs.filter(
        (blob) => blob.uploadedAt.getTime() < cutoffMs
      );

      if (expiredBlobs.length > 0) {
        await del(expiredBlobs.map((blob) => blob.url)).catch((err) => {
          console.warn("Unable to prune expired Vercel Blobs:", err);
        });
      }

      const activeBlobs = roomVideoBlobs.filter(
        (blob) => blob.uploadedAt.getTime() >= cutoffMs
      );
      const totalSizeBytes = activeBlobs.reduce((sum, blob) => sum + blob.size, 0);
      const items = activeBlobs
        .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
        .map((blob) => ({
          key: blob.pathname,
          title: formatObjectTitle(blob.pathname),
          sizeBytes: blob.size,
          lastModified: blob.uploadedAt.toISOString(),
          expiresAt: new Date(
            blob.uploadedAt.getTime() + AUTO_DELETE_MS
          ).toISOString(),
          streamUrl: blob.url,
        }));

      return NextResponse.json({
        configured: true,
        provider: "Vercel Blob",
        canDelete: true,
        ttlDays: AUTO_DELETE_DAYS,
        maxFileBytes: VERCEL_BLOB_HOBBY_LIMIT_BYTES,
        storageLimitBytes: VERCEL_BLOB_HOBBY_LIMIT_BYTES,
        totalSizeBytes,
        items,
      });
    } catch (error) {
      console.error("Failed to list Vercel Blob videos:", error);
      return NextResponse.json(
        {
          configured: true,
          provider: "Vercel Blob",
          canDelete: false,
          ttlDays: AUTO_DELETE_DAYS,
          items: [],
          error: "Could not list Vercel Blob videos.",
        },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({
    configured: false,
    provider: null,
    canDelete: false,
    ttlDays: AUTO_DELETE_DAYS,
    maxFileBytes: 50 * 1024 * 1024,
    storageLimitBytes: null,
    totalSizeBytes: 0,
    items: [],
  });
}
