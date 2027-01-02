import {
  getAuthMutationEpoch,
  signInWithProfile,
  signOutIdentity,
} from "@/lib/identity";
import type { UserProfile } from "@/types";

const MAX_AVATAR_DIMENSION = 320;
const MAX_AVATAR_UPLOAD_BYTES = 4 * 1024 * 1024;

export type AuthSessionStatus = "authenticated" | "unauthenticated" | "error";

export interface AuthSessionResult {
  status: AuthSessionStatus;
  authenticated: boolean;
  profile: UserProfile | null;
}

let inFlightSessionSync: Promise<{
  status: AuthSessionStatus;
  profile: UserProfile | null;
}> | null = null;

async function safeReadJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAuthSessionOnServer(): Promise<AuthSessionResult> {
  try {
    const res = await fetch("/api/auth/session", { cache: "no-store" });
    if (res.status === 401) {
      return { status: "unauthenticated", authenticated: false, profile: null };
    }
    if (res.status >= 500 || !res.ok) {
      return { status: "error", authenticated: false, profile: null };
    }
    const data = await safeReadJson<{
      authenticated?: boolean;
      profile?: UserProfile | null;
    }>(res);
    if (!data) {
      return { status: "error", authenticated: false, profile: null };
    }
    if (data.authenticated && data.profile && data.profile.id.startsWith("acct_")) {
      return {
        status: "authenticated",
        authenticated: true,
        profile: data.profile,
      };
    }
    return { status: "unauthenticated", authenticated: false, profile: null };
  } catch {
    return { status: "error", authenticated: false, profile: null };
  }
}

export function syncAuthSession(): Promise<{
  status: AuthSessionStatus;
  profile: UserProfile | null;
}> {
  if (inFlightSessionSync) {
    return inFlightSessionSync;
  }

  const startEpoch = getAuthMutationEpoch();

  inFlightSessionSync = (async () => {
    try {
      const session = await fetchAuthSessionOnServer();
      if (getAuthMutationEpoch() !== startEpoch) {
        return {
          status: session.status,
          profile: session.profile,
        };
      }

      if (
        session.status === "authenticated" &&
        session.profile &&
        session.profile.id.startsWith("acct_")
      ) {
        signInWithProfile(session.profile);
      } else if (session.status === "unauthenticated") {
        signOutIdentity();
      }

      return {
        status: session.status,
        profile: session.profile,
      };
    } finally {
      inFlightSessionSync = null;
    }
  })();

  return inFlightSessionSync;
}

export async function signUpWithEmailOnServer(params: {
  email: string;
  password: string;
  confirmPassword: string;
  displayName: string;
}): Promise<{ profile?: UserProfile; error?: string }> {
  try {
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      cache: "no-store",
    });
    const data = await safeReadJson<{
      profile?: UserProfile;
      error?: string;
    }>(res);
    if (!res.ok || !data?.profile) {
      return { error: data?.error || "Could not create account." };
    }
    return { profile: data.profile };
  } catch {
    return { error: "Network error while creating account." };
  }
}

export async function signInWithEmailOnServer(params: {
  email: string;
  password: string;
}): Promise<{ profile?: UserProfile; error?: string }> {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      cache: "no-store",
    });
    const data = await safeReadJson<{
      profile?: UserProfile;
      error?: string;
    }>(res);
    if (!res.ok || !data?.profile) {
      return { error: data?.error || "Incorrect email or password." };
    }
    return { profile: data.profile };
  } catch {
    return { error: "Network error while signing in." };
  }
}

export async function signOutOnServer(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      cache: "no-store",
    });
  } catch {
    // Ignore transient network errors
  }
}

export async function saveProfileDetailsOnServer(params: {
  displayName: string;
  bio: string;
  favoritePlace: string;
  roleBadge?: string;
}): Promise<{ profile?: UserProfile; error?: string }> {
  try {
    const res = await fetch("/api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save",
        ...params,
      }),
      cache: "no-store",
    });
    const data = await safeReadJson<{
      profile?: UserProfile;
      error?: string;
    }>(res);
    if (!res.ok || !data?.profile) {
      return { error: data?.error || "Could not update profile details." };
    }
    if (data.profile.id.startsWith("acct_")) {
      signInWithProfile(data.profile);
    }
    return { profile: data.profile };
  } catch {
    return { error: "Network error while saving profile." };
  }
}

/**
 * Center-crops an image to a 1:1 square and scales down to <= 320x320 WebP/PNG
 * so high-resolution phone gallery photos upload quickly.
 */
export async function cropAndResizeAvatarFile(file: File): Promise<File> {
  if (file.type === "image/gif" && file.size <= MAX_AVATAR_UPLOAD_BYTES) {
    return file;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        const side = Math.min(srcW, srcH);
        const sx = Math.floor((srcW - side) / 2);
        const sy = Math.floor((srcH - side) / 2);
        const targetSize = Math.min(MAX_AVATAR_DIMENSION, side);

        const canvas = document.createElement("canvas");
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

        const encode = (mime: "image/webp" | "image/png", quality?: number) =>
          new Promise<Blob | null>((res) => canvas.toBlob(res, mime, quality));

        void (async () => {
          let blob = await encode("image/webp", 0.88);
          let ext = "webp";
          let mime = "image/webp";

          if (!blob || blob.type !== "image/webp") {
            blob = await encode("image/png");
            ext = "png";
            mime = "image/png";
          }

          URL.revokeObjectURL(objectUrl);
          if (!blob || blob.size === 0) {
            resolve(file);
            return;
          }

          const baseName = file.name.replace(/\.[^/.]+$/, "") || "avatar";
          resolve(new File([blob], `${baseName}.${ext}`, { type: mime }));
        })();
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export async function uploadProfileAvatarOnServer(params: {
  file: File;
}): Promise<{ avatarUrl?: string; profile?: UserProfile; error?: string }> {
  try {
    const preparedFile = await cropAndResizeAvatarFile(params.file);
    if (preparedFile.size > MAX_AVATAR_UPLOAD_BYTES) {
      return { error: "Profile picture must be under 4 MB." };
    }

    const formData = new FormData();
    formData.append("file", preparedFile);

    const res = await fetch("/api/profiles/avatar", {
      method: "POST",
      body: formData,
      cache: "no-store",
    });
    const data = await safeReadJson<{
      avatarUrl?: string;
      profile?: UserProfile;
      error?: string;
    }>(res);

    if (!res.ok || !data?.avatarUrl) {
      return { error: data?.error || "Could not upload profile picture." };
    }

    if (data.profile && data.profile.id.startsWith("acct_")) {
      signInWithProfile(data.profile);
    }

    return { avatarUrl: data.avatarUrl, profile: data.profile };
  } catch {
    return { error: "Network error while uploading profile picture." };
  }
}

export async function clearProfileAvatarOnServer(): Promise<{
  cleared?: boolean;
  profile?: UserProfile;
  error?: string;
}> {
  try {
    const res = await fetch("/api/profiles/avatar", {
      method: "DELETE",
      cache: "no-store",
    });
    const data = await safeReadJson<{
      cleared?: boolean;
      profile?: UserProfile;
      error?: string;
    }>(res);

    if (!res.ok || !data) {
      return { error: data?.error || "Could not remove profile picture." };
    }

    if (data.profile && data.profile.id.startsWith("acct_")) {
      signInWithProfile(data.profile);
    }

    return { cleared: Boolean(data.cleared), profile: data.profile };
  } catch {
    return { error: "Network error while removing profile picture." };
  }
}

export async function rotateFriendCodeOnServer(): Promise<{
  profile?: UserProfile;
  error?: string;
}> {
  try {
    const res = await fetch("/api/profiles/rotate-code", {
      method: "POST",
      cache: "no-store",
    });
    const data = await safeReadJson<{
      profile?: UserProfile;
      error?: string;
    }>(res);
    if (!res.ok || !data?.profile) {
      return { error: data?.error || "Could not rotate Imaginé ID code." };
    }
    if (data.profile.id.startsWith("acct_")) {
      signInWithProfile(data.profile);
    }
    return { profile: data.profile };
  } catch {
    return { error: "Network error while rotating Imaginé ID code." };
  }
}
