import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface CloudStorageConfig {
  providerLabel: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string | null;
}

const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const ONE_HOUR_SECONDS = 60 * 60;

function inferRegionFromEndpoint(endpoint: string): string {
  const b2Match = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  if (b2Match?.[1]) {
    return b2Match[1];
  }
  return "auto";
}

function inferProviderLabel(endpoint: string): string {
  if (/r2\.cloudflarestorage\.com/i.test(endpoint)) {
    return "Cloudflare R2";
  }
  if (/backblazeb2\.com/i.test(endpoint)) {
    return "Backblaze B2";
  }
  return "Cloud Storage";
}

export function getCloudStorageConfig(): CloudStorageConfig | null {
  const rawEndpoint = (
    process.env.CLOUD_STORAGE_ENDPOINT ||
    process.env.R2_ENDPOINT ||
    process.env.B2_ENDPOINT ||
    ""
  ).trim();
  const bucket = (
    process.env.CLOUD_STORAGE_BUCKET ||
    process.env.R2_BUCKET ||
    process.env.B2_BUCKET ||
    ""
  ).trim();
  const accessKeyId = (
    process.env.CLOUD_STORAGE_ACCESS_KEY_ID ||
    process.env.R2_ACCESS_KEY_ID ||
    process.env.B2_ACCESS_KEY_ID ||
    ""
  ).trim();
  const secretAccessKey = (
    process.env.CLOUD_STORAGE_SECRET_ACCESS_KEY ||
    process.env.R2_SECRET_ACCESS_KEY ||
    process.env.B2_SECRET_ACCESS_KEY ||
    ""
  ).trim();

  if (!rawEndpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  const endpoint = /^https?:\/\//i.test(rawEndpoint)
    ? rawEndpoint.replace(/\/+$/, "")
    : `https://${rawEndpoint.replace(/\/+$/, "")}`;

  const explicitRegion = (
    process.env.CLOUD_STORAGE_REGION ||
    process.env.R2_REGION ||
    process.env.B2_REGION ||
    ""
  ).trim();

  const region = explicitRegion || inferRegionFromEndpoint(endpoint);

  const rawPublicUrl = (
    process.env.CLOUD_STORAGE_PUBLIC_URL ||
    process.env.R2_PUBLIC_URL ||
    ""
  ).trim();

  const publicUrl = rawPublicUrl
    ? (/^https?:\/\//i.test(rawPublicUrl)
        ? rawPublicUrl
        : `https://${rawPublicUrl}`
      ).replace(/\/+$/, "")
    : null;

  return {
    providerLabel: inferProviderLabel(endpoint),
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicUrl,
  };
}

export function createCloudS3Client(config: CloudStorageConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function inferVideoMimeType(fileName: string, fallbackType?: string): string {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "mov") return "video/quicktime";
  if (ext === "webm") return "video/webm";
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  if (fallbackType && fallbackType.startsWith("video/")) {
    return fallbackType;
  }
  return "video/mp4";
}

function encodeObjectKeyPath(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function createPlayableCloudUrl(
  client: S3Client,
  config: CloudStorageConfig,
  key: string,
  contentType?: string
): Promise<string> {
  if (config.publicUrl) {
    return `${config.publicUrl}/${encodeObjectKeyPath(key)}`;
  }

  const command = new GetObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ResponseContentType: contentType || inferVideoMimeType(key),
    ResponseContentDisposition: "inline",
  });

  return getSignedUrl(client, command, { expiresIn: SEVEN_DAYS_SECONDS });
}

export async function createPresignedCloudUpload(params: {
  config: CloudStorageConfig;
  key: string;
  contentType: string;
}) {
  const { config, key, contentType } = params;
  const client = createCloudS3Client(config);

  const putCommand = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: contentType,
  });

  const [uploadUrl, streamUrl] = await Promise.all([
    getSignedUrl(client, putCommand, { expiresIn: ONE_HOUR_SECONDS }),
    createPlayableCloudUrl(client, config, key, contentType),
  ]);

  return { uploadUrl, streamUrl };
}

const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|webm|mkv)$/i;

export interface CloudLibraryItem {
  key: string;
  title: string;
  sizeBytes: number;
  lastModified: string;
  streamUrl: string;
}

export function formatObjectTitle(key: string): string {
  const baseName = key.split("/").pop() || key;
  const withoutTimestamp = baseName.replace(/^\d{10,15}-/, "");
  return (
    withoutTimestamp.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() ||
    baseName
  );
}

export async function deleteCloudVideo(
  config: CloudStorageConfig,
  key: string
): Promise<void> {
  const client = createCloudS3Client(config);
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: key,
    })
  );
}

export async function listCloudVideos(
  config: CloudStorageConfig
): Promise<CloudLibraryItem[]> {
  const client = createCloudS3Client(config);
  const response = await client.send(
    new ListObjectsV2Command({
      Bucket: config.bucket,
      MaxKeys: 100,
    })
  );

  const rawObjects = (response.Contents ?? [])
    .filter((obj) => Boolean(obj.Key) && VIDEO_EXT_REGEX.test(obj.Key || ""))
    .sort((a, b) => {
      const aTime = a.LastModified ? a.LastModified.getTime() : 0;
      const bTime = b.LastModified ? b.LastModified.getTime() : 0;
      return bTime - aTime;
    })
    .slice(0, 30);

  return Promise.all(
    rawObjects.map(async (obj) => {
      const key = obj.Key as string;
      const streamUrl = await createPlayableCloudUrl(client, config, key);
      return {
        key,
        title: formatObjectTitle(key),
        sizeBytes: obj.Size ?? 0,
        lastModified: obj.LastModified ? obj.LastModified.toISOString() : "",
        streamUrl,
      };
    })
  );
}
