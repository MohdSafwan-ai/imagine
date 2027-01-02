import type { UserProfile } from "@/types";

export interface LocalIdentity {
  id: string;
  email: string;
  username: string;
  name: string;
  initials: string;
  avatarColor: string;
  avatarUrl: string;
  roleBadge: string;
  bio: string;
  favoritePlace: string;
  hasPin: boolean;
  friendCode: string;
  hasConfirmedName: boolean;
  isSignedIn: boolean;
}

const AVATAR_GRADIENTS = [
  "from-[#1E293B] to-[#334155]",
  "from-[#0F172A] to-[#1E3A5F]",
  "from-[#111827] to-[#374151]",
  "from-[#064E3B] to-[#0F766E]",
  "from-[#172554] to-[#1D4ED8]",
];

const LOCAL_STORAGE_KEY = "imagine_last_profile_v4";

export const SSR_IDENTITY: LocalIdentity = {
  id: "user-pending",
  email: "",
  username: "guest",
  name: "Guest",
  initials: "GU",
  avatarColor: AVATAR_GRADIENTS[0],
  avatarUrl: "",
  roleBadge: "Member",
  bio: "",
  favoritePlace: "",
  hasPin: false,
  friendCode: "",
  hasConfirmedName: false,
  isSignedIn: false,
};

let tabFallbackIdentity: LocalIdentity = SSR_IDENTITY;
let cachedClientIdentity: LocalIdentity | null = null;
let cachedRuntimeId: string | null = null;
let authMutationEpoch = 0;
let storageListenerAttached = false;
const listeners = new Set<() => void>();

export function getAuthMutationEpoch(): number {
  return authMutationEpoch;
}

export function getTabRuntimeId(): string {
  if (typeof window === "undefined") {
    return "ssr";
  }
  if (!cachedRuntimeId) {
    cachedRuntimeId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
  }
  return cachedRuntimeId;
}

export function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IM";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function identitiesEqual(a: LocalIdentity, b: LocalIdentity): boolean {
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.username === b.username &&
    a.name === b.name &&
    a.initials === b.initials &&
    a.avatarColor === b.avatarColor &&
    a.avatarUrl === b.avatarUrl &&
    a.roleBadge === b.roleBadge &&
    a.bio === b.bio &&
    a.favoritePlace === b.favoritePlace &&
    a.hasPin === b.hasPin &&
    a.friendCode === b.friendCode &&
    a.hasConfirmedName === b.hasConfirmedName &&
    a.isSignedIn === b.isSignedIn
  );
}

function emitIdentityChange() {
  listeners.forEach((listener) => listener());
}

function persistIdentity(identity: LocalIdentity) {
  cachedClientIdentity = identity;
  if (typeof window === "undefined") return;
  if (!identity.isSignedIn || !identity.id.startsWith("acct_")) return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore storage quota errors
  }
}

function readSignedInIdentityFromStorage(): LocalIdentity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalIdentity>;
    if (parsed?.id && parsed.id.startsWith("acct_") && parsed?.name) {
      return {
        id: parsed.id,
        email: typeof parsed.email === "string" ? parsed.email : "",
        username: parsed.username || parsed.id,
        name: parsed.name,
        initials: parsed.initials || computeInitials(parsed.name),
        avatarColor: parsed.avatarColor || AVATAR_GRADIENTS[0],
        avatarUrl: typeof parsed.avatarUrl === "string" ? parsed.avatarUrl : "",
        roleBadge: parsed.roleBadge || "Member",
        bio: parsed.bio || "",
        favoritePlace: parsed.favoritePlace || "",
        hasPin: Boolean(parsed.hasPin),
        friendCode: typeof parsed.friendCode === "string" ? parsed.friendCode : "",
        hasConfirmedName: true,
        isSignedIn: true,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function handleStorageSync(event: StorageEvent) {
  if (event.key !== null && event.key !== LOCAL_STORAGE_KEY) {
    return;
  }
  const prev = cachedClientIdentity ?? tabFallbackIdentity;
  const stored = readSignedInIdentityFromStorage();
  if (stored) {
    if (!identitiesEqual(prev, stored)) {
      authMutationEpoch += 1;
      cachedClientIdentity = stored;
      emitIdentityChange();
    }
  } else {
    tabFallbackIdentity = SSR_IDENTITY;
    if (!identitiesEqual(prev, tabFallbackIdentity)) {
      authMutationEpoch += 1;
      cachedClientIdentity = tabFallbackIdentity;
      emitIdentityChange();
    }
  }
}

export function profileToIdentity(profile: UserProfile): LocalIdentity {
  const isSignedIn = Boolean(profile.id && profile.id.startsWith("acct_"));
  return {
    id: profile.id,
    email: profile.email || "",
    username: profile.username,
    name: profile.displayName,
    initials: profile.initials || computeInitials(profile.displayName),
    avatarColor: profile.avatarColor || AVATAR_GRADIENTS[0],
    avatarUrl: profile.avatarUrl || "",
    roleBadge: profile.roleBadge || "Member",
    bio: profile.bio || "",
    favoritePlace: profile.favoritePlace || "",
    hasPin: Boolean(profile.hasPin),
    friendCode: profile.friendCode || "",
    hasConfirmedName: isSignedIn,
    isSignedIn,
  };
}

export function getOrCreateLocalIdentity(): LocalIdentity {
  if (typeof window === "undefined") {
    return SSR_IDENTITY;
  }

  if (cachedClientIdentity) {
    return cachedClientIdentity;
  }

  const stored = readSignedInIdentityFromStorage();
  if (stored) {
    cachedClientIdentity = stored;
    return stored;
  }

  cachedClientIdentity = tabFallbackIdentity;
  return tabFallbackIdentity;
}

export function subscribeTabIdentity(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !storageListenerAttached) {
    window.addEventListener("storage", handleStorageSync);
    storageListenerAttached = true;
  }
  return () => {
    listeners.delete(listener);
    if (
      listeners.size === 0 &&
      typeof window !== "undefined" &&
      storageListenerAttached
    ) {
      window.removeEventListener("storage", handleStorageSync);
      storageListenerAttached = false;
    }
  };
}

export function getTabIdentitySnapshot(): LocalIdentity {
  return getOrCreateLocalIdentity();
}

export function getTabIdentityServerSnapshot(): LocalIdentity {
  return SSR_IDENTITY;
}

export function signInWithProfile(profile: UserProfile): LocalIdentity {
  const next = profileToIdentity(profile);
  if (!next.isSignedIn || !next.id.startsWith("acct_")) {
    return signOutIdentity();
  }

  const current = getOrCreateLocalIdentity();
  if (identitiesEqual(current, next)) {
    return current;
  }

  authMutationEpoch += 1;
  persistIdentity(next);
  emitIdentityChange();
  return next;
}

export function signOutIdentity(): LocalIdentity {
  const prev = cachedClientIdentity ?? getOrCreateLocalIdentity();
  authMutationEpoch += 1;
  tabFallbackIdentity = SSR_IDENTITY;
  cachedClientIdentity = tabFallbackIdentity;

  let hadStored = false;
  if (typeof window !== "undefined") {
    try {
      hadStored = Boolean(window.localStorage.getItem(LOCAL_STORAGE_KEY));
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      window.localStorage.removeItem("imagine_last_profile_v3");
    } catch {
      // Ignore storage errors
    }
  }

  if (prev.isSignedIn || prev.id !== SSR_IDENTITY.id || hadStored) {
    emitIdentityChange();
  }
  return tabFallbackIdentity;
}

export function updateTabIdentityName(newName: string): LocalIdentity {
  const current = getOrCreateLocalIdentity();
  const clean = newName.trim().slice(0, 40);
  if (!clean) {
    return current;
  }

  authMutationEpoch += 1;

  if (!current.isSignedIn || !current.id.startsWith("acct_")) {
    tabFallbackIdentity = {
      ...current,
      name: clean,
      initials: computeInitials(clean),
      isSignedIn: false,
      hasConfirmedName: false,
    };
    cachedClientIdentity = tabFallbackIdentity;
    emitIdentityChange();
    return tabFallbackIdentity;
  }

  const updated: LocalIdentity = {
    ...current,
    name: clean,
    initials: computeInitials(clean),
  };
  persistIdentity(updated);
  emitIdentityChange();
  return updated;
}

export function updateTabIdentityAvatar(avatarUrl: string): LocalIdentity {
  const current = getOrCreateLocalIdentity();
  if (!current.isSignedIn || !current.id.startsWith("acct_")) {
    return current;
  }
  authMutationEpoch += 1;
  const updated: LocalIdentity = {
    ...current,
    avatarUrl: avatarUrl.trim(),
  };
  persistIdentity(updated);
  emitIdentityChange();
  return updated;
}
