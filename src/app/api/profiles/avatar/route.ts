import { del, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { mapDbRowToUserProfile, type DbProfileRow } from "@/lib/profile-helpers";
import { getSupabaseClient } from "@/lib/supabase/client";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/gif",
]);

async function deleteOldBlobIfManaged(oldUrl: string | undefined) {
  if (
    oldUrl &&
    process.env.BLOB_READ_WRITE_TOKEN?.trim() &&
    oldUrl.includes("blob.vercel-storage.com")
  ) {
    await del(oldUrl).catch(() => {
      // Non-fatal if blob already expired or removed
    });
  }
}

export async function POST(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account before setting a DP." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured." },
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
  const verifiedRows = (Array.isArray(verifiedData)
    ? verifiedData
    : verifiedData
      ? [verifiedData]
      : []) as (DbProfileRow & { email?: string })[];
  const existingRow = verifiedRows[0];
  if (!existingRow?.id) {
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
      { error: "Expected multipart form data with a profile picture." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Select an image file from your gallery." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json(
      { error: "Profile picture must be under 4 MB." },
      { status: 400 }
    );
  }

  const contentType = (file.type || "").toLowerCase();
  if (!ALLOWED_IMAGE_MIME.has(contentType)) {
    return NextResponse.json(
      { error: "Use PNG, WebP, JPG, or GIF images for your DP." },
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

  const userId = session.userId;
  const pathname = `avatars/${userId}/${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  let avatarUrl = "";

  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const blob = await put(pathname, buffer, {
      access: "public",
      contentType,
      addRandomSuffix: true,
    });
    avatarUrl = blob.url;
  } else {
    const { error: uploadErr } = await supabase.storage
      .from("room-videos")
      .upload(pathname, buffer, { contentType, upsert: false });

    if (uploadErr) {
      return NextResponse.json(
        { error: `DP upload failed: ${uploadErr.message}` },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("room-videos").getPublicUrl(pathname);
    avatarUrl = publicUrl;
  }

  const { data: updatedData, error: updateErr } = await supabase.rpc(
    "profile_set_avatar_for_account",
    {
      p_id: userId,
      p_email: session.email,
      p_avatar_url: avatarUrl,
    }
  );

  const updatedRows = (Array.isArray(updatedData)
    ? updatedData
    : updatedData
      ? [updatedData]
      : []) as (DbProfileRow & { email?: string })[];
  const updated = updatedRows[0];

  if (updateErr || !updated?.id) {
    await deleteOldBlobIfManaged(avatarUrl);
    return NextResponse.json(
      { error: updateErr?.message || "Failed to save DP to your account." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (existingRow.avatar_url && existingRow.avatar_url !== avatarUrl) {
    await deleteOldBlobIfManaged(existingRow.avatar_url);
  }

  const profile = mapDbRowToUserProfile(updated);
  profile.email = updated.email || session.email;
  return NextResponse.json({ avatarUrl, profile }, { headers: PRIVATE_NO_STORE_HEADERS });
}

export async function DELETE(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in with your account first." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const userId = session.userId;
  const { data: verifiedData, error: verifyErr } = await supabase.rpc(
    "auth_get_verified_profile",
    {
      p_id: userId,
      p_email: session.email,
    }
  );
  if (verifyErr) {
    return NextResponse.json(
      { error: "Could not verify account." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const verifiedRows = (Array.isArray(verifiedData)
    ? verifiedData
    : verifiedData
      ? [verifiedData]
      : []) as (DbProfileRow & { email?: string })[];
  const existingRow = verifiedRows[0];
  if (!existingRow?.id) {
    return NextResponse.json(
      { error: "Account not found." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: updatedData, error: updateErr } = await supabase.rpc(
    "profile_set_avatar_for_account",
    {
      p_id: userId,
      p_email: session.email,
      p_avatar_url: "",
    }
  );

  const updatedRows = (Array.isArray(updatedData)
    ? updatedData
    : updatedData
      ? [updatedData]
      : []) as (DbProfileRow & { email?: string })[];
  const updated = updatedRows[0];

  if (updateErr || !updated?.id) {
    return NextResponse.json(
      { error: updateErr?.message || "Failed to clear profile DP." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  await deleteOldBlobIfManaged(existingRow.avatar_url);

  const profile = mapDbRowToUserProfile(updated);
  profile.email = updated.email || session.email;
  return NextResponse.json({ cleared: true, profile }, { headers: PRIVATE_NO_STORE_HEADERS });
}
