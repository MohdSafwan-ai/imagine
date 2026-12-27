import { del } from "@vercel/blob";
import { connection, NextResponse } from "next/server";
import { getServerSessionFromRequest } from "@/lib/auth-session";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { UserSticker } from "@/types";

interface DbStickerRow {
  id: string;
  owner_id: string;
  label: string;
  image_url: string;
  blob_pathname: string;
  created_at: string;
}

function mapRow(row: DbStickerRow): UserSticker {
  return {
    id: row.id,
    ownerId: row.owner_id,
    label: row.label,
    imageUrl: row.image_url,
    blobPathname: row.blob_pathname,
    createdAt: row.created_at,
  };
}

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: Request) {
  await connection();
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json({ stickers: [] }, { headers: PRIVATE_NO_STORE_HEADERS });
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database temporarily unavailable.", stickers: [] },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("sticker_list_for_account", {
    p_id: session.userId,
    p_email: session.email,
  });

  if (error) {
    const unauthorized = (error.message || "").includes("Account verification failed");
    return NextResponse.json(
      { error: unauthorized ? "Session verification failed." : "Failed to load stickers.", stickers: [] },
      { status: unauthorized ? 401 : 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rows = (Array.isArray(data) ? data : []) as DbStickerRow[];
  const owned = rows.filter((row) => row.owner_id === session.userId);

  return NextResponse.json(
    {
      stickers: owned.map(mapRow),
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

export async function DELETE(request: Request) {
  const session = getServerSessionFromRequest(request);
  if (!session || !session.userId.startsWith("acct_")) {
    return NextResponse.json(
      { error: "Sign in first to manage your stickers." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: { id?: unknown };
  try {
    body = (await request.json()) as { id?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json(
      { error: "Sticker id is required." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: deletedData, error: deleteError } = await supabase.rpc(
    "sticker_delete_for_account",
    {
      p_sticker_id: id,
      p_id: session.userId,
      p_email: session.email,
    }
  );

  if (deleteError) {
    const unauthorized = (deleteError.message || "").includes("Account verification failed");
    return NextResponse.json(
      { error: unauthorized ? "Session could not be verified." : "Failed to delete sticker." },
      { status: unauthorized ? 401 : 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const deletedRows = (Array.isArray(deletedData)
    ? deletedData
    : deletedData
      ? [deletedData]
      : []) as { id: string; owner_id: string; image_url: string; blob_pathname: string }[];
  const row = deletedRows[0];
  if (!row?.id || row.owner_id !== session.userId) {
    return NextResponse.json(
      { error: "Sticker not found for your signed-in account." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (
    process.env.BLOB_READ_WRITE_TOKEN?.trim() &&
    row.image_url.includes("blob.vercel-storage.com")
  ) {
    await del(row.image_url).catch(() => {
      // Non-fatal if blob already gone
    });
  }

  return NextResponse.json({ deleted: true, id }, { headers: PRIVATE_NO_STORE_HEADERS });
}
