export const PHOTO_MESSAGE_FALLBACK_TEXT = "📷 Photo";
export const MAX_CHAT_PHOTO_BYTES = 6 * 1024 * 1024;

const MAX_PHOTO_DIMENSION_PX = 1440;
const WEBP_QUALITY = 0.86;
const PASSTHROUGH_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

type OutputMime = "image/png" | "image/webp";

function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: OutputMime
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      mimeType,
      mimeType === "image/webp" ? WEBP_QUALITY : undefined
    );
  });
}

function buildPreparedFile(
  blob: Blob,
  originalName: string,
  fallbackMime: OutputMime
): File {
  const resolvedMime = blob.type || fallbackMime;
  const ext = resolvedMime === "image/png" ? "png" : "webp";
  const baseName = originalName.replace(/\.[^/.]+$/, "").trim() || "photo";
  return new File([blob], `${baseName}.${ext}`, {
    type: resolvedMime,
    lastModified: Date.now(),
  });
}

/**
 * Downscale oversized gallery photos client-side while preserving natural
 * aspect ratio, orientation, and animated GIFs under the upload size cap.
 */
export async function prepareGalleryPhotoFile(file: File): Promise<File> {
  const normalizedType = (file.type || "").toLowerCase();
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    (normalizedType === "image/gif" && file.size <= MAX_CHAT_PHOTO_BYTES)
  ) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Failed to decode image"));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width || 0;
    const naturalHeight = img.naturalHeight || img.height || 0;
    if (naturalWidth <= 0 || naturalHeight <= 0) {
      return file;
    }

    const longestSide = Math.max(naturalWidth, naturalHeight);
    const scale =
      longestSide > MAX_PHOTO_DIMENSION_PX
        ? MAX_PHOTO_DIMENSION_PX / longestSide
        : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let chosenMime: OutputMime =
      normalizedType === "image/png" ? "image/png" : "image/webp";
    let blob = await encodeCanvasToBlob(canvas, chosenMime);

    if (
      chosenMime === "image/png" &&
      blob &&
      blob.size > MAX_CHAT_PHOTO_BYTES
    ) {
      const webpFallback = await encodeCanvasToBlob(canvas, "image/webp");
      if (webpFallback && webpFallback.size < blob.size) {
        blob = webpFallback;
        chosenMime = "image/webp";
      }
    }

    if (!blob) {
      return file;
    }

    if (
      PASSTHROUGH_IMAGE_MIMES.has(normalizedType) &&
      file.size <= MAX_CHAT_PHOTO_BYTES &&
      blob.size >= file.size
    ) {
      return file;
    }

    return buildPreparedFile(blob, file.name, chosenMime);
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
