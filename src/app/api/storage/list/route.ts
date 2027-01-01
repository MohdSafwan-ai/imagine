import { del, list, type ListBlobResultBlob } from "@vercel/blob";
import { connection, NextResponse } from "next/server";
import {
  deleteCloudVideo,
  formatObjectTitle,
  getCloudStorageConfig,
  listCloudVideos,
} from "@/lib/storage/s3Config";
import { getSupabaseClient } from "@/lib/supabase/client";

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;
const VERCEL_BLOB_HOBBY_LIMIT_BYTES = 1024 * 1024 * 1024;
const SUPABASE_FREE_MAX_FILE_BYTES = 50 * 1024 * 1024;
const SUPABASE_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024;
const AUTO_DELETE_DAYS = 7;
const AUTO_DELETE_MS = AUTO_DELETE_DAYS * 24 * 60 * 60 * 1000;
const SUPABASE_RESERVED_FOLDERS = new Set(["avatars", "stickers", "assets"]);
const SUPABASE_BUCKET = "room-videos";

interface SupabaseListedVideo {
  key: string;
  title: string;
  sizeBytes: number;
  lastModified: string;
  uploadedMs: number | null;
  streamUrl: string;
}

type SupabaseClientInstance = NonNullable<ReturnType<typeof getSupabaseClient>>;

async function listSupabaseFolderEntries(
  supabase: SupabaseClientInstance,
  folderPath: string
) {
  const entries: NonNullable<
    Awaited<ReturnType<ReturnType<SupabaseClientInstance["storage"]["from"]>["list"]>>["data"]
  > = [];
  const pageSize = 100;

  for (let page = 0; page < 20; page += 1) {
    const offset = page * pageSize;
    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .list(folderPath, {
        limit: pageSize,
        offset,
        sortBy: { column: "created_at", order: "desc" },
      });

    if (error) {
      throw error;
    }

    const batch = data ?? [];
    entries.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
  }

  return entries;
}

async function listSupabaseRoomVideos(
  supabase: SupabaseClientInstance
): Promise<SupabaseListedVideo[]> {
  const collected: SupabaseListedVideo[] = [];

  async function walk(folderPath: string, depth: number): Promise<void> {
    if (depth > 4) return;

    const entries = await listSupabaseFolderEntries(supabase, folderPath);
    const subfolders: string[] = [];

    for (const entry of entries) {
      const cleanName = entry.name.replace(/^\/+|\/+$/g, "");
      if (!cleanName) continue;

      if (entry.id === null) {
        if (
          depth === 0 &&
          SUPABASE_RESERVED_FOLDERS.has(cleanName.toLowerCase())
        ) {
          continue;
        }
        const nextFolder = folderPath ? `${folderPath}/${cleanName}` : cleanName;
        subfolders.push(nextFolder);
        continue;
      }

      if (!folderPath || !VIDEO_EXT_REGEX.test(cleanName)) {
        continue;
      }

      const firstSegment = folderPath.split("/")[0]?.toLowerCase() ?? "";
      if (SUPABASE_RESERVED_FOLDERS.has(firstSegment)) {
        continue;
      }

      const fullPath = `${folderPath}/${cleanName}`;
      const sizeBytes =
        Number(entry.metadata?.size ?? entry.metadata?.contentLength ?? 0) || 0;
      const rawTimestamp =
        entry.updated_at ||
        entry.created_at ||
        (typeof entry.metadata?.lastModified === "string"
          ? entry.metadata.lastModified
          : "");
      const parsedMs = rawTimestamp ? Date.parse(rawTimestamp) : NaN;
      const uploadedMs = Number.isFinite(parsedMs) ? parsedMs : null;
      const lastModified =
        uploadedMs !== null ? new Date(uploadedMs).toISOString() : "";

      const {
        data: { publicUrl },
      } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(fullPath);

      collected.push({
        key: fullPath,
        title: formatObjectTitle(fullPath),
        sizeBytes,
        lastModified,
        uploadedMs,
        streamUrl: publicUrl,
      });
    }

    for (let i = 0; i < subfolders.length; i += 6) {
      const batch = subfolders.slice(i, i + 6);
      await Promise.all(batch.map((sub) => walk(sub, depth + 1)));
    }
  }

  await walk("", 0);
  return collected;
}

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
      const allBlobs: ListBlobResultBlob[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: "rooms/", limit: 100, cursor });
        allBlobs.push(...page.blobs);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);

      const roomVideoBlobs = allBlobs.filter(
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

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const allVideos = await listSupabaseRoomVideos(supabase);
      const expiredVideos = allVideos.filter(
        (item) => item.uploadedMs !== null && item.uploadedMs < cutoffMs
      );

      if (expiredVideos.length > 0) {
        const expiredPaths = expiredVideos.map((item) => item.key);
        for (let i = 0; i < expiredPaths.length; i += 100) {
          const chunk = expiredPaths.slice(i, i + 100);
          const { error: removeError } = await supabase.storage
            .from(SUPABASE_BUCKET)
            .remove(chunk);
          if (removeError) {
            console.warn(
              "Unable to prune expired Supabase room videos:",
              removeError.message
            );
          }
        }
      }

      const activeVideos = allVideos
        .filter((item) => item.uploadedMs === null || item.uploadedMs >= cutoffMs)
        .sort((a, b) => (b.uploadedMs ?? 0) - (a.uploadedMs ?? 0));

      const totalSizeBytes = activeVideos.reduce(
        (sum, item) => sum + item.sizeBytes,
        0
      );

      const items = activeVideos.map((item) => {
        const baseMs = item.uploadedMs ?? Date.now();
        return {
          key: item.key,
          title: item.title,
          sizeBytes: item.sizeBytes,
          lastModified: item.lastModified,
          expiresAt: new Date(baseMs + AUTO_DELETE_MS).toISOString(),
          streamUrl: item.streamUrl,
        };
      });

      return NextResponse.json({
        configured: true,
        provider: "Supabase Storage",
        canDelete: true,
        ttlDays: AUTO_DELETE_DAYS,
        maxFileBytes: SUPABASE_FREE_MAX_FILE_BYTES,
        storageLimitBytes: SUPABASE_STORAGE_LIMIT_BYTES,
        totalSizeBytes,
        items,
      });
    } catch (error) {
      console.error("Failed to list Supabase room videos:", error);
      return NextResponse.json(
        {
          configured: true,
          provider: "Supabase Storage",
          canDelete: false,
          ttlDays: AUTO_DELETE_DAYS,
          items: [],
          error: "Could not list Supabase room videos.",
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
    maxFileBytes: SUPABASE_FREE_MAX_FILE_BYTES,
    storageLimitBytes: null,
    totalSizeBytes: 0,
    items: [],
  });
}
