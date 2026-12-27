import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "imagine_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface AuthSessionPayload {
  userId: string;
  email: string;
  exp: number;
}

function getVerificationSecrets(): string[] {
  const candidates = [
    process.env.AUTH_SESSION_SECRET?.trim(),
    process.env.LIVEKIT_API_SECRET?.trim(),
  ].filter((value): value is string => Boolean(value));

  if (candidates.length === 0 && process.env.NODE_ENV !== "production") {
    candidates.push("imagine-local-session-secret");
  }

  return Array.from(new Set(candidates));
}

function getSigningSecret(): string {
  const secrets = getVerificationSecrets();
  if (secrets.length > 0) {
    return secrets[0];
  }
  throw new Error("AUTH_SESSION_SECRET is not configured on the server.");
}

function signPayload(
  encodedPayload: string,
  secret: string = getSigningSecret()
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(params: {
  userId: string;
  email: string;
}): string {
  const payload: AuthSessionPayload = {
    userId: params.userId,
    email: params.email,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): AuthSessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const sigBuf = Buffer.from(sig, "utf8");
  const secrets = getVerificationSecrets();
  let signatureMatches = false;

  for (const secret of secrets) {
    const expectedSig = signPayload(encoded, secret);
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
      sigBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      signatureMatches = true;
      break;
    }
  }

  if (!signatureMatches) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<AuthSessionPayload>;
    if (
      !parsed.userId ||
      !parsed.email ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      email: parsed.email,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function getServerSessionFromRequest(
  request: Request
): AuthSessionPayload | null {
  const cookieHeader = request.headers.get("cookie") || "";
  if (!cookieHeader) return null;

  const pairs = cookieHeader.split(";");
  for (const part of pairs) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name !== SESSION_COOKIE_NAME) continue;
    const rawValue = part.slice(eqIdx + 1).trim();
    try {
      return verifySessionToken(decodeURIComponent(rawValue));
    } catch {
      return verifySessionToken(rawValue);
    }
  }
  return null;
}

function shouldUseSecureCookie(request?: Request): boolean {
  if (!request) {
    return process.env.NODE_ENV === "production";
  }
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function buildSessionCookieHeader(token: string, request?: Request): string {
  const secure = shouldUseSecureCookie(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function buildClearSessionCookieHeader(request?: Request): string {
  const secure = shouldUseSecureCookie(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
