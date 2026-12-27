import { del, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { UserSticker } from "@/types";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const MAX_STICKER_BYTES = 4 * 1024 * 1024; // 4 MB max per gallery sticker
const ALLOWED_IMAGE_MIME = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/gif",
]);

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account before uploading personal stickers." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: verifiedData, error: verifyErr } = await supabase.rpc(
    "auth_get_verified_profile",
    {
      p_id: session.userId,
      p_email: session.email,
    }
  );
  if (verifyErr) {
    return NextResponse.json(
      { error: "Could not verify your account right now." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
  const verifiedRows = (Array.isArray(verifiedData) ? verifiedData : verifiedData ? [verifiedData] : []) as { id?: string }[];
  if (!verifiedRows[0]?.id) {
    return NextResponse.json(
      { error: "Account not found. Please sign in again." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data with a sticker image." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const rawLabel = formData.get("label");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Select an image file from your gallery." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_STICKER_BYTES) {
    return NextResponse.json(
      { error: "Sticker image must be under 4 MB." },
      { status: 400 }
    );
  }

  const contentType = (file.type || "").toLowerCase();
  if (!ALLOWED_IMAGE_MIME.has(contentType)) {
    return NextResponse.json(
      { error: "Use PNG, WebP, JPG, or GIF images for stickers." },
      { status: 400 }
    );
  }

  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/webp"
        ? "webp"
        : contentType === "image/gif"
          ? "gif"
          : "jpg";

  const rawLabelText =
    typeof rawLabel === "string" && rawLabel.trim()
      ? rawLabel.trim().slice(0, 48)
      : file.name.replace(/\.[^/.]+$/, "").slice(0, 48) || "Sticker";

  const ownerId = session.userId;
  const safeSlug =
    rawLabelText.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 28) || "sticker";
  const pathname = `stickers/${ownerId}/${Date.now()}-${safeSlug}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  let imageUrl = "";
  let blobPathname = "";

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const blob = await put(pathname, buffer, {
      access: "public",
      contentType,
      addRandomSuffix: true,
    });
    imageUrl = blob.url;
    blobPathname = blob.pathname;
  } else {
    const { error: uploadErr } = await supabase.storage
      .from("room-videos")
      .upload(pathname, buffer, { contentType, upsert: false });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Sticker upload failed: ${uploadErr.message}` },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("room-videos").getPublicUrl(pathname);
    imageUrl = publicUrl;
    blobPathname = pathname;
  }

  const stickerId = `stk-${ownerId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const { data: insertedData, error: insertError } = await supabase.rpc(
    "sticker_add_for_account",
    {
      p_sticker_id: stickerId,
      p_id: ownerId,
      p_email: session.email,
      p_label: rawLabelText,
      p_image_url: imageUrl,
      p_blob_pathname: blobPathname,
    }
  );

  if (insertError) {
    if (
      process.env.BLOB_READ_WRITE_TOKEN?.trim() &&
      imageUrl.includes("blob.vercel-storage.com")
    ) {
      await del(imageUrl).catch(() => {});
    }
    const isLimit = (insertError.message || "").includes("Sticker limit");
    return NextResponse.json(
      { error: insertError.message || "Failed to save sticker to your account." },
      { status: isLimit ? 400 : 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(insertedData) ? insertedData : insertedData ? [insertedData] : []) as {
    id: string;
    owner_id: string;
    label: string;
    image_url: string;
    blob_pathname: string;
    created_at: string;
  }[];
  const row = rows[0];

  const sticker: UserSticker = {
    id: row?.id || stickerId,
    ownerId: row?.owner_id || ownerId,
    label: row?.label || rawLabelText,
    imageUrl: row?.image_url || imageUrl,
    blobPathname: row?.blob_pathname ?? blobPathname,
    createdAt: row?.created_at || new Date().toISOString(),
  };

  return NextResponse.json({ sticker }, { headers: PRIVATE_NO_STORE_HEADERS });
}
