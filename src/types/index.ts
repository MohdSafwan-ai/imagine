export type MobileTab = "room" | "participants" | "settings" | "more";

export type VideoSourceType =
  | "catalog"
  | "url"
  | "upload"
  | "local"
  | "youtube"
  | "vidsrc";

export type CinemaProvider = "cinesrc" | "embedwave" | "vidsrc";

export interface VidSrcMovieMeta {
  mediaType: "movie" | "tv";
  id: string;
  tmdbId?: string;
  imdbId?: string;
  provider?: CinemaProvider;
  season?: number;
  episode?: number;
}

export interface UserProfile {
  id: string;
  email?: string;
  username: string;
  displayName: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  roleBadge: string;
  bio: string;
  favoritePlace: string;
  hasPin: boolean;
  friendCode?: string;
}

export interface FriendPublicCard {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  roleBadge: string;
  bio?: string;
  friendCode: string;
}

export interface UserSticker {
  id: string;
  ownerId: string;
  label: string;
  imageUrl: string;
  blobPathname?: string;
  createdAt?: string;
}

export interface Participant {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  isHost: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  isInVoice: boolean;
  seatIndex?: number;
  isSelf?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  avatarColor: string;
  text: string;
  stickerUrl?: string;
  imageUrl?: string;
  timestamp: string;
  isHost?: boolean;
  isSystem?: boolean;
}

export interface DemoMovie {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  year: number;
  durationSeconds: number;
  posterGradient: string;
  accentColor: string;
  synopsis: string;
  sourceType: VideoSourceType;
  streamUrl: string;
  youtubeId?: string;
  vidsrcMeta?: VidSrcMovieMeta;
  license?: string;
}

export interface RoomReaction {
  id: string;
  emoji: string;
  senderName: string;
}

export interface RoomData {
  id: string;
  code: string;
  name: string;
  hostId: string;
  participants: Participant[];
  messages: ChatMessage[];
  currentMovieId: string;
}
