"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type {
  ChatMessage,
  DemoMovie,
  Participant,
  RoomReaction,
} from "@/types";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { getTabRuntimeId, type LocalIdentity } from "@/lib/identity";

export type SyncTransportMode = "connecting" | "supabase" | "local-tabs";

export interface PlaybackSyncPayload {
  senderId: string;
  senderClientId?: string;
  action: "play" | "pause" | "seek" | "heartbeat";
  currentTime: number;
  isPlaying: boolean;
  movieId: string;
  sentAt: number;
}

export interface MovieSyncPayload {
  senderId: string;
  senderClientId?: string;
  movie: DemoMovie;
}

export interface RoomStateSyncPayload {
  movie: DemoMovie;
  isPlaying: boolean;
  currentTime: number;
  updatedBy: string;
  updatedAtMs: number;
  fromHydration?: boolean;
}

export interface ControllerChangePayload {
  controllerClientId: string;
  controllerId: string;
  controllerName: string;
  assignedAt: number;
}

interface PresencePayload {
  clientId: string;
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string;
  isHost: boolean;
  isInVoice: boolean;
  isMuted: boolean;
  seatIndex?: number;
  joinedAt: number;
  controllerClientId?: string;
  controllerId?: string;
  controllerName?: string;
  controllerAssignedAt?: number;
}

interface DbRoomMessageRow {
  id: string;
  room_code: string;
  sender_id: string;
  sender_name: string;
  sender_initials: string;
  avatar_color: string;
  text: string;
  sticker_url?: string | null;
  image_url?: string | null;
  display_time: string;
  is_host: boolean;
  is_system: boolean;
  created_at: string;
}

interface DbRoomStateRow {
  room_code: string;
  movie_json: DemoMovie;
  is_playing: boolean;
  playback_time: number;
  updated_by: string | null;
  updated_at: string;
}

interface UseRoomSyncOptions {
  roomCode: string;
  identity: LocalIdentity;
  isHost: boolean;
  isInVoice: boolean;
  isMuted: boolean;
  seatIndex?: number;
  speakingIds: Set<string>;
  currentMovie: DemoMovie;
  onRemotePlayback: (payload: PlaybackSyncPayload) => void;
  onRemoteMovie: (payload: MovieSyncPayload) => void;
  onRemoteRoomState: (payload: RoomStateSyncPayload) => void;
  onRemoteChat: (message: ChatMessage) => void;
  onRemoteMessagesHydrated: (messages: ChatMessage[]) => void;
  onRemoteReaction: (reaction: RoomReaction) => void;
  onRemoteClearChat: () => void;
  onRemoteRoomEnded?: () => void;
}

type LocalTabEnvelope =
  | { type: "presence_hello"; presence: PresencePayload }
  | { type: "presence_ping"; presence: PresencePayload }
  | { type: "presence_bye"; senderClientId: string }
  | { type: "playback_sync"; senderClientId: string; payload: PlaybackSyncPayload }
  | { type: "movie_change"; senderClientId: string; payload: MovieSyncPayload }
  | { type: "chat_message"; senderClientId: string; payload: ChatMessage }
  | { type: "reaction"; senderClientId: string; payload: RoomReaction }
  | { type: "clear_chat"; senderClientId: string }
  | { type: "room_ended"; senderClientId: string }
  | { type: "controller_change"; senderClientId: string; payload: ControllerChangePayload };

function safePostBcMessage(
  bc: BroadcastChannel | null,
  message: LocalTabEnvelope
): void {
  if (!bc) return;
  try {
    bc.postMessage(message);
  } catch {
    // Ignore closed channel errors during rapid unmount/navigation
  }
}

function getClientTabSuffix(clientId: string): string {
  const idx = clientId.lastIndexOf(":");
  return idx >= 0 ? clientId.slice(idx) : "";
}

function mapDbRowToChatMessage(row: DbRoomMessageRow): ChatMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    senderInitials: row.sender_initials,
    avatarColor: row.avatar_color,
    text: row.text,
    stickerUrl: row.sticker_url || undefined,
    imageUrl: row.image_url || undefined,
    timestamp: row.display_time || "Now",
    isHost: row.is_host,
    isSystem: row.is_system,
  };
}

function mapDbRowToRoomState(
  row: DbRoomStateRow,
  fromHydration = false
): RoomStateSyncPayload {
  const parsedUpdatedAt = Date.parse(row.updated_at);
  return {
    movie: row.movie_json,
    isPlaying: Boolean(row.is_playing),
    currentTime: Number(row.playback_time) || 0,
    updatedBy: row.updated_by ?? "",
    updatedAtMs: Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : Date.now(),
    fromHydration,
  };
}

export function useRoomSync({
  roomCode,
  identity,
  isHost,
  isInVoice,
  isMuted,
  seatIndex,
  speakingIds,
  currentMovie,
  onRemotePlayback,
  onRemoteMovie,
  onRemoteRoomState,
  onRemoteChat,
  onRemoteMessagesHydrated,
  onRemoteReaction,
  onRemoteClearChat,
  onRemoteRoomEnded,
}: UseRoomSyncOptions) {
  const [syncMode, setSyncMode] = useState<SyncTransportMode>(() =>
    isSupabaseConfigured() ? "connecting" : "local-tabs"
  );
  const [remotePresence, setRemotePresence] = useState<PresencePayload[]>([]);
  const [activeLeaderClientId, setActiveLeaderClientId] = useState<string | null>(null);
  const [selfJoinedAt] = useState<number>(() =>
    typeof window !== "undefined" ? Date.now() : 0
  );
  const [controllerState, setControllerState] = useState<ControllerChangePayload | null>(() =>
    isHost
      ? {
          controllerClientId: `${identity.id}:${getTabRuntimeId()}`,
          controllerId: identity.id,
          controllerName: identity.name,
          assignedAt: typeof window !== "undefined" ? Date.now() : 0,
        }
      : null
  );
  const [reconnectTick, setReconnectTick] = useState(0);

  const runtimeTabId = getTabRuntimeId();
  const clientId = `${identity.id}:${runtimeTabId}`;

  const channelRef = useRef<RealtimeChannel | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const currentMovieRef = useRef<DemoMovie>(currentMovie);
  const hasHydratedRoomStateRef = useRef(false);
  const lastLocalControlAtRef = useRef(0);
  const lastHistoryFetchAtRef = useRef(0);
  const inFlightHistoryRef = useRef<Promise<void> | null>(null);
  const lastRoomStateFetchAtRef = useRef(0);
  const inFlightRoomStateRef = useRef<Promise<void> | null>(null);
  const lastResumeAtRef = useRef(0);

  const onRemotePlaybackRef = useRef(onRemotePlayback);
  const onRemoteMovieRef = useRef(onRemoteMovie);
  const onRemoteRoomStateRef = useRef(onRemoteRoomState);
  const onRemoteChatRef = useRef(onRemoteChat);
  const onRemoteMessagesHydratedRef = useRef(onRemoteMessagesHydrated);
  const onRemoteReactionRef = useRef(onRemoteReaction);
  const onRemoteClearChatRef = useRef(onRemoteClearChat);
  const onRemoteRoomEndedRef = useRef(onRemoteRoomEnded);

  useEffect(() => {
    currentMovieRef.current = currentMovie;
    onRemotePlaybackRef.current = onRemotePlayback;
    onRemoteMovieRef.current = onRemoteMovie;
    onRemoteRoomStateRef.current = onRemoteRoomState;
    onRemoteChatRef.current = onRemoteChat;
    onRemoteMessagesHydratedRef.current = onRemoteMessagesHydrated;
    onRemoteReactionRef.current = onRemoteReaction;
    onRemoteClearChatRef.current = onRemoteClearChat;
    onRemoteRoomEndedRef.current = onRemoteRoomEnded;
  }, [
    currentMovie,
    onRemotePlayback,
    onRemoteMovie,
    onRemoteRoomState,
    onRemoteChat,
    onRemoteMessagesHydrated,
    onRemoteReaction,
    onRemoteClearChat,
    onRemoteRoomEnded,
  ]);

  const selfPresenceRef = useRef<PresencePayload>({
    clientId,
    id: identity.id,
    name: identity.name,
    initials: identity.initials,
    avatarColor: identity.avatarColor,
    avatarUrl: identity.avatarUrl || undefined,
    isHost,
    isInVoice,
    isMuted,
    seatIndex,
    joinedAt: selfJoinedAt,
    controllerClientId: controllerState?.controllerClientId,
    controllerId: controllerState?.controllerId,
    controllerName: controllerState?.controllerName,
    controllerAssignedAt: controllerState?.assignedAt,
  });

  useEffect(() => {
    const ctrlIsThisTab = Boolean(
      controllerState?.controllerClientId?.endsWith(`:${runtimeTabId}`)
    );
    selfPresenceRef.current = {
      ...selfPresenceRef.current,
      clientId,
      id: identity.id,
      name: identity.name,
      initials: identity.initials,
      avatarColor: identity.avatarColor,
      avatarUrl: identity.avatarUrl || undefined,
      isHost,
      isInVoice,
      isMuted,
      seatIndex,
      joinedAt: selfJoinedAt,
      controllerClientId: ctrlIsThisTab
        ? clientId
        : controllerState?.controllerClientId,
      controllerId: ctrlIsThisTab ? identity.id : controllerState?.controllerId,
      controllerName: ctrlIsThisTab
        ? identity.name
        : controllerState?.controllerName,
      controllerAssignedAt: controllerState?.assignedAt,
    };
  }, [
    clientId,
    identity,
    isHost,
    isInVoice,
    isMuted,
    seatIndex,
    selfJoinedAt,
    controllerState,
    runtimeTabId,
  ]);

  const fetchMessageHistory = useCallback(async () => {
    if (inFlightHistoryRef.current) {
      return inFlightHistoryRef.current;
    }
    const now = Date.now();
    if (now - lastHistoryFetchAtRef.current < 1500) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    lastHistoryFetchAtRef.current = now;
    const task = (async () => {
      try {
        const { data, error } = await supabase
          .from("room_messages")
          .select(
            "id,room_code,sender_id,sender_name,sender_initials,avatar_color,text,sticker_url,image_url,display_time,is_host,is_system,created_at"
          )
          .eq("room_code", roomCode)
          .order("created_at", { ascending: true })
          .limit(100);

        if (!error && Array.isArray(data)) {
          const mapped = (data as DbRoomMessageRow[]).map(mapDbRowToChatMessage);
          onRemoteMessagesHydratedRef.current(mapped);
        }
      } finally {
        inFlightHistoryRef.current = null;
      }
    })();

    inFlightHistoryRef.current = task;
    return task;
  }, [roomCode]);

  useEffect(() => {
    hasHydratedRoomStateRef.current = false;
    lastHistoryFetchAtRef.current = 0;
    lastRoomStateFetchAtRef.current = 0;
  }, [roomCode]);

  const fetchRoomState = useCallback(async () => {
    if (inFlightRoomStateRef.current) {
      return inFlightRoomStateRef.current;
    }
    const now = Date.now();
    if (now - lastRoomStateFetchAtRef.current < 1500) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    lastRoomStateFetchAtRef.current = now;
    const task = (async () => {
      try {
        const { data, error } = await supabase
          .from("room_state")
          .select("room_code,movie_json,is_playing,playback_time,updated_by,updated_at")
          .eq("room_code", roomCode)
          .maybeSingle();

        if (!error && data) {
          const row = data as DbRoomStateRow;
          if (row.movie_json?.id) {
            const isInitialHydration = !hasHydratedRoomStateRef.current;
            hasHydratedRoomStateRef.current = true;
            const mapped = mapDbRowToRoomState(row, isInitialHydration);
            // Never rewind active playback on tab focus/visibility resume from our own or older state
            if (
              !isInitialHydration &&
              (row.updated_by === clientId || mapped.updatedAtMs <= lastLocalControlAtRef.current)
            ) {
              return;
            }
            onRemoteRoomStateRef.current(mapped);
          }
        }
      } finally {
        inFlightRoomStateRef.current = null;
      }
    })();

    inFlightRoomStateRef.current = task;
    return task;
  }, [roomCode, clientId]);

  // Same-browser BroadcastChannel works instantaneously alongside Supabase
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") {
      return;
    }

    const bc = new BroadcastChannel(`watchtogether-room-${roomCode}`);
    bcRef.current = bc;

    const selfTabSuffix = `:${runtimeTabId}`;
    const upsertPeer = (peer: PresencePayload) => {
      if (!peer.clientId || peer.clientId === clientId || peer.clientId.endsWith(selfTabSuffix)) {
        return;
      }
      const peerTabSuffix = getClientTabSuffix(peer.clientId);
      setRemotePresence((prev) => {
        const filtered = prev.filter(
          (p) =>
            p.clientId !== peer.clientId &&
            (!peerTabSuffix || !p.clientId.endsWith(peerTabSuffix))
        );
        return [...filtered, peer];
      });
    };

    bc.onmessage = (event: MessageEvent<LocalTabEnvelope>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === "presence_hello") {
        upsertPeer(msg.presence);
        safePostBcMessage(bc, {
          type: "presence_ping",
          presence: selfPresenceRef.current,
        });
      } else if (msg.type === "presence_ping") {
        upsertPeer(msg.presence);
      } else if (msg.type === "presence_bye") {
        setRemotePresence((prev) =>
          prev.filter((p) => p.clientId !== msg.senderClientId)
        );
      } else if (msg.type === "playback_sync") {
        if (msg.senderClientId !== clientId) {
          if (msg.payload.action !== "heartbeat") {
            setActiveLeaderClientId(msg.payload.senderClientId || msg.senderClientId);
          }
          onRemotePlaybackRef.current(msg.payload);
        }
      } else if (msg.type === "movie_change") {
        if (msg.senderClientId !== clientId) {
          setActiveLeaderClientId(msg.payload.senderClientId || msg.senderClientId);
          onRemoteMovieRef.current(msg.payload);
        }
      } else if (msg.type === "chat_message") {
        if (msg.senderClientId !== clientId) {
          onRemoteChatRef.current(msg.payload);
        }
      } else if (msg.type === "reaction") {
        if (msg.senderClientId !== clientId) {
          onRemoteReactionRef.current(msg.payload);
        }
      } else if (msg.type === "clear_chat") {
        if (msg.senderClientId !== clientId) {
          onRemoteClearChatRef.current();
        }
      } else if (msg.type === "room_ended") {
        if (msg.senderClientId !== clientId) {
          onRemoteRoomEndedRef.current?.();
        }
      } else if (msg.type === "controller_change") {
        if (msg.senderClientId !== clientId && msg.payload?.controllerClientId) {
          setControllerState((prev) =>
            !prev || msg.payload.assignedAt >= prev.assignedAt ? msg.payload : prev
          );
          setActiveLeaderClientId(msg.payload.controllerClientId);
        }
      }
    };

    safePostBcMessage(bc, {
      type: "presence_hello",
      presence: selfPresenceRef.current,
    });

    const handleBeforeUnload = () => {
      safePostBcMessage(bc, {
        type: "presence_bye",
        senderClientId: clientId,
      });
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handleBeforeUnload);
      handleBeforeUnload();
      bcRef.current = null;
      bc.close();
    };
  }, [roomCode, clientId, runtimeTabId]);

  // Supabase Realtime (Presence + Broadcast + Postgres Changes) + automatic reconnect & wake catch-up
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;

    void fetchMessageHistory();
    void fetchRoomState();

    const sharedChannel = supabase.channel(`watchtogether:room:${roomCode}`, {
      config: {
        presence: { key: clientId },
        broadcast: { self: false },
      },
    });

    sharedChannel
      .on("presence", { event: "sync" }, () => {
        const state = sharedChannel.presenceState<PresencePayload>();
        const peers: PresencePayload[] = [];
        const selfTabSuffix = `:${runtimeTabId}`;
        let bestRemoteCtrl: ControllerChangePayload | null = null;
        Object.values(state).forEach((entries) => {
          entries.forEach((entry) => {
            if (
              entry.clientId &&
              entry.clientId !== clientId &&
              !entry.clientId.endsWith(selfTabSuffix)
            ) {
              peers.push(entry);
              if (
                entry.controllerClientId &&
                entry.controllerId &&
                entry.controllerName &&
                typeof entry.controllerAssignedAt === "number" &&
                (!bestRemoteCtrl || entry.controllerAssignedAt > bestRemoteCtrl.assignedAt)
              ) {
                bestRemoteCtrl = {
                  controllerClientId: entry.controllerClientId,
                  controllerId: entry.controllerId,
                  controllerName: entry.controllerName,
                  assignedAt: entry.controllerAssignedAt,
                };
              }
            }
          });
        });
        setRemotePresence(peers);
        if (bestRemoteCtrl) {
          const remoteCtrl: ControllerChangePayload = bestRemoteCtrl;
          setControllerState((prev) =>
            !prev || remoteCtrl.assignedAt > prev.assignedAt ? remoteCtrl : prev
          );
        }
      })
      .on("broadcast", { event: "playback_sync" }, ({ payload }) => {
        const pb = payload as PlaybackSyncPayload;
        if (pb.action !== "heartbeat" && pb.senderClientId) {
          setActiveLeaderClientId(pb.senderClientId);
        }
        onRemotePlaybackRef.current(pb);
      })
      .on("broadcast", { event: "movie_change" }, ({ payload }) => {
        const mv = payload as MovieSyncPayload;
        if (mv.senderClientId) {
          setActiveLeaderClientId(mv.senderClientId);
        }
        onRemoteMovieRef.current(mv);
      })
      .on("broadcast", { event: "chat_message" }, ({ payload }) => {
        onRemoteChatRef.current(payload as ChatMessage);
      })
      .on("broadcast", { event: "reaction" }, ({ payload }) => {
        onRemoteReactionRef.current(payload as RoomReaction);
      })
      .on("broadcast", { event: "clear_chat" }, () => {
        onRemoteClearChatRef.current();
      })
      .on("broadcast", { event: "room_ended" }, ({ payload }) => {
        const senderClientId =
          payload && typeof payload === "object" && "senderClientId" in payload
            ? (payload as { senderClientId?: string }).senderClientId
            : undefined;
        if (!senderClientId || senderClientId !== clientId) {
          onRemoteRoomEndedRef.current?.();
        }
      })
      .on("broadcast", { event: "controller_change" }, ({ payload }) => {
        const ctrl = payload as ControllerChangePayload | undefined;
        if (ctrl?.controllerClientId) {
          setControllerState((prev) =>
            !prev || ctrl.assignedAt >= prev.assignedAt ? ctrl : prev
          );
          setActiveLeaderClientId(ctrl.controllerClientId);
        }
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "room_messages",
          filter: `room_code=eq.${roomCode}`,
        },
        (payload) => {
          const row = payload.new as DbRoomMessageRow | undefined;
          if (row?.id) {
            onRemoteChatRef.current(mapDbRowToChatMessage(row));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "room_messages",
          filter: `room_code=eq.${roomCode}`,
        },
        () => {
          onRemoteClearChatRef.current();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_state",
          filter: `room_code=eq.${roomCode}`,
        },
        (payload) => {
          const row = payload.new as DbRoomStateRow | undefined;
          if (row?.movie_json?.id && row.updated_by !== clientId) {
            const mapped = mapDbRowToRoomState(row, false);
            if (mapped.updatedAtMs > lastLocalControlAtRef.current) {
              onRemoteRoomStateRef.current(mapped);
            }
          }
        }
      )
      .subscribe(async (status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          setSyncMode("supabase");
          try {
            await sharedChannel.track(selfPresenceRef.current);
          } catch {
            // Ignore transient track errors during teardown/reconnect
          }
          await Promise.all([fetchMessageHistory(), fetchRoomState()]);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setSyncMode("connecting");
          if (reconnectTimer === undefined) {
            reconnectTimer = window.setTimeout(() => {
              if (!cancelled) {
                setReconnectTick((n) => n + 1);
              }
            }, 2500);
          }
        }
      });

    channelRef.current = sharedChannel;

    const handleResume = () => {
      if (document.visibilityState && document.visibilityState !== "visible") {
        return;
      }
      const now = Date.now();
      if (now - lastResumeAtRef.current < 1500) {
        return;
      }
      lastResumeAtRef.current = now;
      void fetchMessageHistory();
      void fetchRoomState();
      if (sharedChannel.state === "joined") {
        void sharedChannel.track(selfPresenceRef.current).catch(() => {});
      } else if (!cancelled) {
        setReconnectTick((n) => n + 1);
      }
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("pageshow", handleResume);
    window.addEventListener("online", handleResume);

    return () => {
      cancelled = true;
      if (reconnectTimer !== undefined) {
        window.clearTimeout(reconnectTimer);
      }
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("pageshow", handleResume);
      window.removeEventListener("online", handleResume);
      channelRef.current = null;
      void supabase.removeChannel(sharedChannel);
    };
  }, [roomCode, clientId, runtimeTabId, reconnectTick, fetchMessageHistory, fetchRoomState]);

  useEffect(() => {
    const channel = channelRef.current;
    if (channel && channel.state === "joined") {
      void channel.track(selfPresenceRef.current).catch(() => {});
    }
    safePostBcMessage(bcRef.current, {
      type: "presence_ping",
      presence: selfPresenceRef.current,
    });
  }, [isHost, isInVoice, isMuted, seatIndex, identity.name, identity.avatarUrl, syncMode, controllerState]);

  const broadcastPlayback = useCallback(
    (payload: Omit<PlaybackSyncPayload, "senderId" | "senderClientId" | "sentAt">) => {
      if (payload.action !== "heartbeat") {
        setActiveLeaderClientId(clientId);
      }
      const fullPayload: PlaybackSyncPayload = {
        ...payload,
        senderId: identity.id,
        senderClientId: clientId,
        sentAt: Date.now(),
      };
      if (channelRef.current?.state === "joined") {
        void channelRef.current
          .send({
            type: "broadcast",
            event: "playback_sync",
            payload: fullPayload,
          })
          .catch(() => {});
      }
      safePostBcMessage(bcRef.current, {
        type: "playback_sync",
        senderClientId: clientId,
        payload: fullPayload,
      });
      if (
        payload.action !== "heartbeat" &&
        currentMovieRef.current.sourceType !== "local"
      ) {
        lastLocalControlAtRef.current = Date.now();
        const supabase = getSupabaseClient();
        if (supabase) {
          void supabase
            .from("room_state")
            .upsert(
              {
                room_code: roomCode,
                movie_json: currentMovieRef.current,
                is_playing: payload.isPlaying,
                playback_time: payload.currentTime,
                updated_by: clientId,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "room_code" }
            )
            .then(({ error }) => {
              if (error && process.env.NODE_ENV !== "production") {
                console.warn("Unable to persist room playback state:", error.message);
              }
            });
        }
      }
    },
    [identity.id, clientId, roomCode]
  );

  const broadcastMovie = useCallback(
    (movie: DemoMovie) => {
      currentMovieRef.current = movie;
      setActiveLeaderClientId(clientId);
      const payload: MovieSyncPayload = {
        senderId: identity.id,
        senderClientId: clientId,
        movie:
          movie.sourceType === "local"
            ? {
                ...movie,
                streamUrl: "",
              }
            : movie,
      };
      if (channelRef.current?.state === "joined") {
        void channelRef.current
          .send({
            type: "broadcast",
            event: "movie_change",
            payload,
          })
          .catch(() => {});
      }
      safePostBcMessage(bcRef.current, {
        type: "movie_change",
        senderClientId: clientId,
        payload,
      });
      if (movie.sourceType !== "local") {
        lastLocalControlAtRef.current = Date.now();
        const supabase = getSupabaseClient();
        if (supabase) {
          void supabase
            .from("room_state")
            .upsert(
              {
                room_code: roomCode,
                movie_json: movie,
                is_playing: false,
                playback_time: 0,
                updated_by: clientId,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "room_code" }
            )
            .then(({ error }) => {
              if (error && process.env.NODE_ENV !== "production") {
                console.warn("Unable to persist room video:", error.message);
              }
            });
        }
      }
    },
    [identity.id, clientId, roomCode]
  );

  const broadcastChat = useCallback(
    (message: ChatMessage) => {
      if (channelRef.current?.state === "joined") {
        void channelRef.current
          .send({
            type: "broadcast",
            event: "chat_message",
            payload: message,
          })
          .catch(() => {});
      }
      safePostBcMessage(bcRef.current, {
        type: "chat_message",
        senderClientId: clientId,
        payload: message,
      });
      const supabase = getSupabaseClient();
      if (supabase) {
        void supabase
          .from("room_messages")
          .upsert(
            {
              id: message.id,
              room_code: roomCode,
              sender_id: message.senderId,
              sender_name: message.senderName,
              sender_initials: message.senderInitials,
              avatar_color: message.avatarColor,
              text: message.text || "📷 Photo",
              sticker_url: message.stickerUrl ?? null,
              image_url: message.imageUrl ?? null,
              display_time: message.timestamp,
              is_host: Boolean(message.isHost),
              is_system: Boolean(message.isSystem),
            },
            { onConflict: "id", ignoreDuplicates: true }
          )
          .then(({ error }) => {
            if (error && process.env.NODE_ENV !== "production") {
              console.warn("Failed to persist room message:", error.message);
            }
          });
      }
    },
    [roomCode, clientId]
  );

  const broadcastReaction = useCallback(
    (reaction: RoomReaction) => {
      if (channelRef.current?.state === "joined") {
        void channelRef.current
          .send({
            type: "broadcast",
            event: "reaction",
            payload: reaction,
          })
          .catch(() => {});
      }
      safePostBcMessage(bcRef.current, {
        type: "reaction",
        senderClientId: clientId,
        payload: reaction,
      });
    },
    [clientId]
  );

  const broadcastClearChat = useCallback(() => {
    if (channelRef.current?.state === "joined") {
      void channelRef.current
        .send({
          type: "broadcast",
          event: "clear_chat",
          payload: { senderId: identity.id },
        })
        .catch(() => {});
    }
    safePostBcMessage(bcRef.current, {
      type: "clear_chat",
      senderClientId: clientId,
    });
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from("room_messages")
        .delete()
        .eq("room_code", roomCode)
        .then(({ error }) => {
          if (error && process.env.NODE_ENV !== "production") {
            console.warn("Failed to clear room messages:", error.message);
          }
        });
    }
  }, [identity.id, roomCode, clientId]);

  const broadcastRoomEnded = useCallback(() => {
    if (channelRef.current?.state === "joined") {
      void channelRef.current
        .send({
          type: "broadcast",
          event: "room_ended",
          payload: { senderId: identity.id, senderClientId: clientId },
        })
        .catch(() => {});
    }
    safePostBcMessage(bcRef.current, {
      type: "room_ended",
      senderClientId: clientId,
    });
  }, [identity.id, clientId]);

  const assignController = useCallback(
    (target: { controllerClientId?: string; controllerId: string; controllerName: string }) => {
      const isTargetingSelf =
        target.controllerClientId === clientId ||
        (!target.controllerClientId &&
          identity.id.startsWith("acct_") &&
          target.controllerId === identity.id);
      const matchedPeer = isTargetingSelf
        ? undefined
        : remotePresence.find(
            (p) =>
              (target.controllerClientId &&
                p.clientId === target.controllerClientId) ||
              p.id === target.controllerId
          );
      const resolvedClientId = isTargetingSelf
        ? clientId
        : matchedPeer?.clientId || target.controllerClientId || target.controllerId;
      const next: ControllerChangePayload = {
        controllerClientId: resolvedClientId,
        controllerId: isTargetingSelf
          ? identity.id
          : matchedPeer?.id || target.controllerId,
        controllerName: isTargetingSelf
          ? identity.name
          : matchedPeer?.name || target.controllerName,
        assignedAt: Date.now(),
      };
      setControllerState(next);
      setActiveLeaderClientId(next.controllerClientId);
      selfPresenceRef.current = {
        ...selfPresenceRef.current,
        controllerClientId: next.controllerClientId,
        controllerId: next.controllerId,
        controllerName: next.controllerName,
        controllerAssignedAt: next.assignedAt,
      };
      if (channelRef.current?.state === "joined") {
        void channelRef.current.track(selfPresenceRef.current).catch(() => {});
        void channelRef.current
          .send({
            type: "broadcast",
            event: "controller_change",
            payload: next,
          })
          .catch(() => {});
      }
      safePostBcMessage(bcRef.current, {
        type: "controller_change",
        senderClientId: clientId,
        payload: next,
      });
    },
    [clientId, identity.id, identity.name, remotePresence]
  );

  const claimController = useCallback(() => {
    assignController({
      controllerClientId: clientId,
      controllerId: identity.id,
      controllerName: identity.name,
    });
  }, [assignController, clientId, identity.id, identity.name]);

  const effectiveController = useMemo(() => {
    if (!controllerState) return null;
    const isSelf =
      controllerState.controllerClientId === clientId ||
      controllerState.controllerClientId.endsWith(`:${runtimeTabId}`) ||
      (identity.id.startsWith("acct_") && controllerState.controllerId === identity.id);
    const stillOnline =
      isSelf ||
      remotePresence.some(
        (p) =>
          p.clientId === controllerState.controllerClientId ||
          (controllerState.controllerId.startsWith("acct_") &&
            p.id === controllerState.controllerId)
      );
    if (!stillOnline) return null;
    return {
      clientId: isSelf ? clientId : controllerState.controllerClientId,
      id: isSelf ? identity.id : controllerState.controllerId,
      name: isSelf ? identity.name : controllerState.controllerName,
      isSelf,
      assignedAt: controllerState.assignedAt,
    };
  }, [controllerState, clientId, runtimeTabId, identity.id, identity.name, remotePresence]);

  const activeIsHost = effectiveController ? effectiveController.isSelf : isHost;

  const liveParticipants: Participant[] = useMemo(() => {
    const dedupedByCanonicalId = new Map<string, PresencePayload>();
    const selfTabSuffix = `:${runtimeTabId}`;

    remotePresence.forEach((peer) => {
      if (
        peer.clientId === clientId ||
        peer.clientId.endsWith(selfTabSuffix) ||
        (identity.id.startsWith("acct_") && peer.id === identity.id)
      ) {
        return;
      }

      const canonicalId = peer.id.startsWith("acct_")
        ? peer.id
        : peer.clientId || peer.id;
      const existing = dedupedByCanonicalId.get(canonicalId);

      if (
        !existing ||
        peer.joinedAt > existing.joinedAt ||
        (peer.joinedAt === existing.joinedAt &&
          peer.isInVoice &&
          !existing.isInVoice)
      ) {
        dedupedByCanonicalId.set(canonicalId, peer);
      }
    });

    return [
      {
        id: identity.id,
        name: identity.name,
        initials: identity.initials,
        avatarColor: identity.avatarColor,
        avatarUrl: identity.avatarUrl || undefined,
        isHost: activeIsHost,
        isSpeaking: speakingIds.has(identity.id) && !isMuted && isInVoice,
        isMuted,
        isInVoice,
        seatIndex,
        isSelf: true,
      },
      ...Array.from(dedupedByCanonicalId.entries()).map(([canonicalId, peer]) => {
        const peerIsController = effectiveController
          ? peer.clientId === effectiveController.clientId ||
            (effectiveController.id.startsWith("acct_") &&
              peer.id === effectiveController.id)
          : peer.isHost;
        return {
          id: canonicalId,
          name: peer.name,
          initials: peer.initials,
          avatarColor: peer.avatarColor,
          avatarUrl: peer.avatarUrl || undefined,
          isHost: peerIsController,
          isSpeaking:
            (speakingIds.has(canonicalId) || speakingIds.has(peer.id)) &&
            !peer.isMuted &&
            peer.isInVoice,
          isMuted: peer.isMuted,
          isInVoice: peer.isInVoice,
          seatIndex: peer.seatIndex,
        };
      }),
    ];
  }, [
    clientId,
    runtimeTabId,
    identity.id,
    identity.name,
    identity.initials,
    identity.avatarColor,
    identity.avatarUrl,
    activeIsHost,
    effectiveController,
    speakingIds,
    isMuted,
    isInVoice,
    seatIndex,
    remotePresence,
  ]);

  // Elect a single authoritative host heartbeat sender so multiple open tabs/hosts never fight
  const activeLeaderOnline =
    activeLeaderClientId !== null &&
    (activeLeaderClientId === clientId ||
      remotePresence.some((peer) => peer.clientId === activeLeaderClientId));
  const isHeartbeatLeader =
    activeIsHost &&
    (activeLeaderOnline
      ? activeLeaderClientId === clientId
      : !remotePresence.some(
          (peer) =>
            peer.isHost &&
            peer.clientId &&
            (peer.joinedAt < selfJoinedAt ||
              (peer.joinedAt === selfJoinedAt && peer.clientId < clientId))
        ));

  return {
    syncMode,
    isHeartbeatLeader,
    isController: activeIsHost,
    controllerInfo: effectiveController,
    liveParticipants,
    claimController,
    handOffController: assignController,
    broadcastPlayback,
    broadcastMovie,
    broadcastChat,
    broadcastReaction,
    broadcastClearChat,
    broadcastRoomEnded,
  };
}
