import { connection, NextResponse } from "next/server";

const ASSET_LINKS_PACKAGE = "com.imagine.app";

export async function GET() {
  await connection();
  const rawFingerprints = (process.env.ANDROID_ASSETLINKS_SHA256 || "").trim();
  const sha256CertFingerprints = rawFingerprints
    .split(/[\s,]+/)
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp));

  if (sha256CertFingerprints.length === 0) {
    return NextResponse.json([], {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: ASSET_LINKS_PACKAGE,
          sha256_cert_fingerprints: sha256CertFingerprints,
        },
      },
    ],
    {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=3600",
      },
    }
  );
}
