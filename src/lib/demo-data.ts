import type { ChatMessage, DemoMovie, Participant, RoomData } from "@/types";
import { sanitizeRoomCode } from "@/lib/utils";

export const DEMO_MOVIES: DemoMovie[] = [
  {
    id: "big-buck-bunny",
    title: "Big Buck Bunny",
    subtitle: "Blender Open Movie • 720p MP4",
    genre: "Animation • CC BY 3.0",
    year: 2008,
    durationSeconds: 596,
    posterGradient: "from-[#1E293B] via-[#0F172A] to-[#090B10]",
    accentColor: "#38BDF8",
    synopsis:
      "A giant peaceful rabbit takes creative revenge on three bullying woodland rodents.",
    sourceType: "catalog",
    streamUrl:
      "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
    license: "Creative Commons Attribution 3.0",
  },
  {
    id: "sintel",
    title: "Sintel",
    subtitle: "Blender Open Movie • Stereo MP4",
    genre: "Fantasy • CC BY 3.0",
    year: 2010,
    durationSeconds: 888,
    posterGradient: "from-[#0F172A] via-[#111827] to-[#090B10]",
    accentColor: "#E2E8F0",
    synopsis:
      "A young wanderer searches across unforgiving lands to reunite with the baby dragon she raised.",
    sourceType: "catalog",
    streamUrl:
      "https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4",
    license: "Creative Commons Attribution 3.0",
  },
  {
    id: "tears-of-steel",
    title: "Tears of Steel",
    subtitle: "Blender Open Movie • 720p MP4",
    genre: "Sci-Fi • CC BY 3.0",
    year: 2012,
    durationSeconds: 734,
    posterGradient: "from-[#172554] via-[#0F172A] to-[#090B10]",
    accentColor: "#22C55E",
    synopsis:
      "In a future Amsterdam, a group of warriors and scientists stage a desperate stand to save the world.",
    sourceType: "catalog",
    streamUrl:
      "https://archive.org/download/Tears-of-Steel/tears_of_steel_720p.mp4",
    license: "Creative Commons Attribution 3.0",
  },
];

export const DEMO_PARTICIPANTS: Participant[] = [
  {
    id: "user-maya",
    name: "Maya",
    initials: "ML",
    avatarColor: "from-[#1E293B] to-[#334155]",
    isHost: true,
    isSpeaking: true,
    isMuted: false,
    isInVoice: true,
  },
  {
    id: "user-liam",
    name: "Liam",
    initials: "LK",
    avatarColor: "from-[#0F172A] to-[#1E3A5F]",
    isHost: false,
    isSpeaking: false,
    isMuted: false,
    isInVoice: true,
  },
  {
    id: "user-zoe",
    name: "Zoe",
    initials: "ZR",
    avatarColor: "from-[#111827] to-[#374151]",
    isHost: false,
    isSpeaking: false,
    isMuted: true,
    isInVoice: true,
  },
  {
    id: "user-noah",
    name: "Noah",
    initials: "NP",
    avatarColor: "from-[#172554] to-[#1D4ED8]",
    isHost: false,
    isSpeaking: false,
    isMuted: true,
    isInVoice: false,
  },
  {
    id: "user-aria",
    name: "Aria",
    initials: "AS",
    avatarColor: "from-[#064E3B] to-[#0F766E]",
    isHost: false,
    isSpeaking: false,
    isMuted: false,
    isInVoice: true,
  },
];

export const DEMO_MESSAGES: ChatMessage[] = [
  {
    id: "msg-1",
    senderId: "system",
    senderName: "WatchTogether",
    senderInitials: "WT",
    avatarColor: "from-[#1E293B] to-[#334155]",
    text: "HTML5 video playback is active. Choose a public-domain film, paste a direct MP4/WebM link, or pick a local file.",
    timestamp: "8:58 PM",
    isSystem: true,
  },
  {
    id: "msg-2",
    senderId: "user-maya",
    senderName: "Maya",
    senderInitials: "ML",
    avatarColor: "from-[#1E293B] to-[#334155]",
    text: "Grab snacks — queuing up Big Buck Bunny in 720p!",
    timestamp: "9:01 PM",
    isHost: true,
  },
  {
    id: "msg-3",
    senderId: "user-liam",
    senderName: "Liam",
    senderInitials: "LK",
    avatarColor: "from-[#0F172A] to-[#1E3A5F]",
    text: "Ready! Audio and picture look crisp on mobile.",
    timestamp: "9:02 PM",
  },
  {
    id: "msg-4",
    senderId: "user-zoe",
    senderName: "Zoe",
    senderInitials: "ZR",
    avatarColor: "from-[#111827] to-[#374151]",
    text: "Muted my mic while grabbing popcorn, back in 30s!",
    timestamp: "9:03 PM",
  },
];

export function createDemoRoom(
  rawRoomId: string,
  options?: { customName?: string; movieId?: string }
): RoomData {
  const code = sanitizeRoomCode(rawRoomId);
  const validMovie = DEMO_MOVIES.some((m) => m.id === options?.movieId)
    ? (options?.movieId as string)
    : DEMO_MOVIES[0].id;

  return {
    id: code.toLowerCase(),
    code,
    name: options?.customName?.trim() || "Watch Room",
    hostId: "user-maya",
    participants: DEMO_PARTICIPANTS,
    messages: DEMO_MESSAGES,
    currentMovieId: validMovie,
  };
}
