import type { UserProfile } from "@/types";

export interface DbProfileRow {
  id: string;
  username: string;
  display_name: string;
  initials: string;
  avatar_color: string;
  avatar_url: string;
  role_badge: string;
  bio: string;
  favorite_place: string;
  pin_code: string;
  friend_code?: string;
}

export const PROFILE_SELECT_COLUMNS =
  "id,username,display_name,initials,avatar_color,avatar_url,role_badge,bio,favorite_place,pin_code,friend_code";

export function mapDbRowToUserProfile(row: DbProfileRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    initials: row.initials,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url || "",
    roleBadge: row.role_badge || "Member",
    bio: row.bio || "",
    favoritePlace: row.favorite_place || "",
    hasPin: Boolean(row.pin_code && row.pin_code.length > 0),
    friendCode: row.friend_code || "",
  };
}

export function sanitizeProfileId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
}
