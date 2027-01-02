package com.imagine.app.realtime

import com.imagine.app.AppConfig
import com.imagine.app.data.InboxLocalStore
import com.imagine.app.model.DirectMessageItem
import com.imagine.app.model.FriendContact
import com.imagine.app.model.UserProfile
import com.imagine.app.model.computeInitials
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class AppInboxRealtimeClient(
    private val store: InboxLocalStore,
    private val scope: CoroutineScope
) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private val socketLock = Any()
    private val msgRef = AtomicInteger(1)
    private val flushingMessageIds = HashSet<String>()

    @Volatile
    private var joinRef: String = "1"
    @Volatile
    private var activeAccountId: String? = null
    @Volatile
    private var activeTopic: String? = null
    @Volatile
    private var selfProfile: UserProfile? = null
    @Volatile
    private var webSocket: WebSocket? = null
    @Volatile
    private var closed: Boolean = true
    @Volatile
    private var lastOnlinePingAtMs: Long = 0L

    private var heartbeatJob: Job? = null
    private var reconnectJob: Job? = null
    private var onlinePingJob: Job? = null
    private var reconnectAttempts: Int = 0

    private val _isConnected = MutableStateFlow(false)
    val isConnected: StateFlow<Boolean> = _isConnected.asStateFlow()

    fun start(selfProfile: UserProfile) {
        val cleanId = selfProfile.id.trim()
        if (cleanId.isEmpty()) return

        this.selfProfile = selfProfile
        store.setActiveAccount(cleanId)

        synchronized(socketLock) {
            val sameAccountActive = !closed && activeAccountId == cleanId && webSocket != null
            if (sameAccountActive) {
                if (_isConnected.value) {
                    trackPresenceLocked(webSocket)
                }
                return
            }
            closed = false
            activeAccountId = cleanId
            activeTopic = "$INBOX_TOPIC_PREFIX$cleanId"
            reconnectAttempts = 0
            lastOnlinePingAtMs = 0L
            connectSocketLocked()
        }
    }

    fun updateSelfProfile(selfProfile: UserProfile) {
        val cleanId = selfProfile.id.trim()
        if (cleanId.isEmpty()) return

        val previousId = this.selfProfile?.id?.trim()
        this.selfProfile = selfProfile
        store.setActiveAccount(cleanId)

        synchronized(socketLock) {
            if (closed) {
                activeAccountId = cleanId
                activeTopic = "$INBOX_TOPIC_PREFIX$cleanId"
                return
            }
            if (previousId != cleanId || activeAccountId != cleanId) {
                activeAccountId = cleanId
                activeTopic = "$INBOX_TOPIC_PREFIX$cleanId"
                reconnectAttempts = 0
                lastOnlinePingAtMs = 0L
                connectSocketLocked()
            } else if (_isConnected.value) {
                trackPresenceLocked(webSocket)
            }
        }
    }

    fun stop() {
        synchronized(socketLock) {
            closed = true
            heartbeatJob?.cancel()
            heartbeatJob = null
            reconnectJob?.cancel()
            reconnectJob = null
            onlinePingJob?.cancel()
            onlinePingJob = null
            webSocket?.close(1000, "Inbox stopped")
            webSocket = null
            activeAccountId = null
            activeTopic = null
            reconnectAttempts = 0
            lastOnlinePingAtMs = 0L
            _isConnected.value = false
        }
    }

    suspend fun sendFriendHello(targetFriend: FriendContact): Boolean {
        val targetId = targetFriend.id.trim()
        if (targetId.isEmpty()) return false
        store.addOrUpdateFriend(targetFriend)

        val me = selfProfile ?: return false
        if (targetId == me.id.trim()) return false

        val payload = buildProfileCardPayload(me)
        return publishEphemeralToUserTopic(targetId, EVENT_FRIEND_HELLO, payload)
    }

    suspend fun sendDirectMessage(
        targetFriend: FriendContact,
        text: String,
        roomInviteCode: String? = null,
        roomInviteName: String? = null,
        stickerUrl: String? = null
    ): DirectMessageItem {
        val me = selfProfile
        val now = System.currentTimeMillis()
        val msgId = "dm-${UUID.randomUUID()}"
        val cleanTargetId = targetFriend.id.trim()
        val cleanRoomCode = roomInviteCode?.trim()?.takeIf { it.isNotEmpty() }
        val cleanRoomName = roomInviteName?.trim()?.takeIf { it.isNotEmpty() }
        val cleanStickerUrl = stickerUrl?.trim()?.takeIf { it.isNotEmpty() }

        val draft = DirectMessageItem(
            id = msgId,
            peerId = cleanTargetId,
            senderId = me?.id.orEmpty(),
            senderName = me?.displayName.orEmpty(),
            text = text.trim(),
            roomInviteCode = cleanRoomCode,
            roomInviteName = cleanRoomName,
            stickerUrl = cleanStickerUrl,
            sentAtMs = now,
            delivered = false
        )

        if (cleanTargetId.isEmpty() || me == null || cleanTargetId == me.id.trim()) {
            return draft
        }

        store.addOrUpdateFriend(targetFriend)
        store.appendMessage(draft, markUnread = false)

        val payload = buildDirectMessagePayload(me, draft)
        val sent = publishEphemeralToUserTopic(cleanTargetId, EVENT_DM_MESSAGE, payload)
        if (sent) {
            store.markMessageDelivered(msgId)
            return draft.copy(delivered = true)
        }
        return draft
    }

    private suspend fun publishEphemeralToUserTopic(
        targetUserId: String,
        eventName: String,
        payload: JSONObject
    ): Boolean = withContext(Dispatchers.IO) {
        val cleanTarget = targetUserId.trim()
        if (cleanTarget.isEmpty()) return@withContext false

        val targetTopic = "$INBOX_TOPIC_PREFIX$cleanTarget"
        val ephemeralJoinRef = "1"
        val broadcastRef = "2"
        val sentDeferred = CompletableDeferred<Boolean>()
        var tempSocket: WebSocket? = null
        var sentSuccessfully = false

        try {
            val request = Request.Builder().url(buildRealtimeWsUrl()).build()
            tempSocket = http.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    val joinMsg = JSONObject().apply {
                        put("topic", targetTopic)
                        put("event", "phx_join")
                        put("ref", ephemeralJoinRef)
                        put("join_ref", ephemeralJoinRef)
                        put(
                            "payload",
                            JSONObject().apply {
                                put(
                                    "config",
                                    JSONObject().apply {
                                        put(
                                            "broadcast",
                                            JSONObject().apply {
                                                put("ack", false)
                                                put("self", false)
                                            }
                                        )
                                        put(
                                            "presence",
                                            JSONObject().apply {
                                                put("key", "")
                                                put("enabled", false)
                                            }
                                        )
                                    }
                                )
                                put("access_token", AppConfig.SUPABASE_ANON_KEY)
                            }
                        )
                    }
                    if (!webSocket.send(joinMsg.toString())) {
                        sentDeferred.complete(false)
                    }
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val frame = try {
                        JSONObject(text)
                    } catch (_: Exception) {
                        return
                    }
                    if (frame.optString("topic") != targetTopic) return
                    if (frame.optString("event") != "phx_reply") return
                    if (frame.optString("ref") != ephemeralJoinRef) return

                    val status = frame.optJSONObject("payload")?.optString("status", "")
                    if (status == "ok") {
                        val broadcastFrame = JSONObject().apply {
                            put("topic", targetTopic)
                            put("event", "broadcast")
                            put("ref", broadcastRef)
                            put("join_ref", ephemeralJoinRef)
                            put(
                                "payload",
                                JSONObject().apply {
                                    put("type", "broadcast")
                                    put("event", eventName)
                                    put("payload", payload)
                                }
                            )
                        }
                        val queued = webSocket.send(broadcastFrame.toString())
                        sentDeferred.complete(queued)
                    } else {
                        sentDeferred.complete(false)
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    sentDeferred.complete(false)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    sentDeferred.complete(false)
                }
            })

            sentSuccessfully = withTimeoutOrNull(EPHEMERAL_TIMEOUT_MS) {
                sentDeferred.await()
            } ?: false

            if (sentSuccessfully) {
                delay(EPHEMERAL_CLOSE_DELAY_MS)
            }
            sentSuccessfully
        } catch (_: Exception) {
            false
        } finally {
            if (sentSuccessfully) {
                tempSocket?.close(1000, "Ephemeral broadcast done")
            } else {
                tempSocket?.cancel()
            }
        }
    }

    private fun connectSocketLocked() {
        val accountId = activeAccountId ?: return
        val topic = activeTopic ?: return
        if (closed) return

        heartbeatJob?.cancel()
        heartbeatJob = null
        reconnectJob?.cancel()
        reconnectJob = null

        val previousSocket = webSocket
        webSocket = null
        previousSocket?.close(1000, "Reconnecting")

        val request = Request.Builder().url(buildRealtimeWsUrl()).build()
        val socket = http.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                synchronized(socketLock) {
                    if (closed || this@AppInboxRealtimeClient.webSocket !== webSocket) return
                    val ref = nextRef()
                    joinRef = ref
                    val joinMsg = JSONObject().apply {
                        put("topic", topic)
                        put("event", "phx_join")
                        put("ref", ref)
                        put("join_ref", ref)
                        put(
                            "payload",
                            JSONObject().apply {
                                put(
                                    "config",
                                    JSONObject().apply {
                                        put(
                                            "broadcast",
                                            JSONObject().apply {
                                                put("ack", false)
                                                put("self", false)
                                            }
                                        )
                                        put(
                                            "presence",
                                            JSONObject().apply {
                                                put("key", accountId)
                                                put("enabled", true)
                                            }
                                        )
                                    }
                                )
                                put("access_token", AppConfig.SUPABASE_ANON_KEY)
                            }
                        )
                    }
                    webSocket.send(joinMsg.toString())
                    startHeartbeatLocked(webSocket)
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (closed || this@AppInboxRealtimeClient.webSocket !== webSocket) return
                handleSocketMessage(webSocket, topic, text)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                synchronized(socketLock) {
                    if (this@AppInboxRealtimeClient.webSocket !== webSocket) return
                    heartbeatJob?.cancel()
                    heartbeatJob = null
                    _isConnected.value = false
                    if (!closed) {
                        scheduleReconnectLocked()
                    }
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                synchronized(socketLock) {
                    if (this@AppInboxRealtimeClient.webSocket !== webSocket) return
                    heartbeatJob?.cancel()
                    heartbeatJob = null
                    _isConnected.value = false
                    if (!closed && code != 1000) {
                        scheduleReconnectLocked()
                    }
                }
            }
        })
        webSocket = socket
    }

    private fun startHeartbeatLocked(socket: WebSocket) {
        heartbeatJob?.cancel()
        heartbeatJob = scope.launch(Dispatchers.IO) {
            while (!closed) {
                delay(HEARTBEAT_INTERVAL_MS)
                val current = synchronized(socketLock) { webSocket }
                if (closed || current !== socket) break
                val hb = JSONObject().apply {
                    put("topic", "phoenix")
                    put("event", "heartbeat")
                    put("payload", JSONObject())
                    put("ref", nextRef())
                }
                socket.send(hb.toString())
            }
        }
    }

    private fun scheduleReconnectLocked() {
        if (closed || reconnectJob?.isActive == true) return
        val backoffMs = (RECONNECT_BASE_DELAY_MS * (1L shl reconnectAttempts.coerceAtMost(2)))
            .coerceAtMost(RECONNECT_MAX_DELAY_MS)
        reconnectAttempts = (reconnectAttempts + 1).coerceAtMost(6)
        reconnectJob = scope.launch(Dispatchers.IO) {
            delay(backoffMs)
            synchronized(socketLock) {
                reconnectJob = null
                if (!closed) {
                    connectSocketLocked()
                }
            }
        }
    }

    private fun handleSocketMessage(socket: WebSocket, expectedTopic: String, raw: String) {
        val frame = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }
        if (frame.optString("topic", "") != expectedTopic) return
        val event = frame.optString("event", "")
        val payload = frame.optJSONObject("payload") ?: return

        when (event) {
            "phx_reply" -> {
                if (frame.optString("ref") != joinRef) return
                val status = payload.optString("status", "")
                if (status == "ok") {
                    synchronized(socketLock) {
                        if (closed || webSocket !== socket) return
                        reconnectAttempts = 0
                        _isConnected.value = true
                        trackPresenceLocked(socket)
                    }
                    announceOnlineToRecentFriends()
                } else {
                    synchronized(socketLock) {
                        if (webSocket !== socket) return
                        _isConnected.value = false
                        if (!closed) scheduleReconnectLocked()
                    }
                }
            }

            "broadcast" -> {
                val innerEvent = payload.optString("event", "")
                val innerPayload = payload.optJSONObject("payload") ?: return
                handleBroadcastEvent(innerEvent, innerPayload)
            }
        }
    }

    private fun handleBroadcastEvent(eventName: String, body: JSONObject) {
        val me = selfProfile ?: return
        val selfId = me.id.trim()
        if (selfId.isEmpty()) return

        when (eventName) {
            EVENT_FRIEND_HELLO -> {
                val senderFriend = parseSenderFriend(body, selfId) ?: return
                store.addOrUpdateFriend(senderFriend)
                scope.launch(Dispatchers.IO) {
                    flushPendingMessagesForPeer(senderFriend.id)
                }
            }

            EVENT_DM_MESSAGE -> {
                val msgId = body.optCleanString("id")
                val senderFriend = parseSenderFriend(body, selfId) ?: return
                if (msgId.isEmpty()) return

                store.addOrUpdateFriend(senderFriend)
                val item = DirectMessageItem(
                    id = msgId,
                    peerId = senderFriend.id,
                    senderId = senderFriend.id,
                    senderName = senderFriend.displayName,
                    text = body.optRawString("text"),
                    roomInviteCode = body.optNullableString("roomInviteCode"),
                    roomInviteName = body.optNullableString("roomInviteName"),
                    stickerUrl = body.optNullableString("stickerUrl"),
                    sentAtMs = body.optLong("sentAtMs", System.currentTimeMillis())
                        .takeIf { it > 0L } ?: System.currentTimeMillis(),
                    delivered = true
                )
                store.appendMessage(item, markUnread = true)

                scope.launch(Dispatchers.IO) {
                    val ackPayload = JSONObject().apply {
                        put("msgId", msgId)
                        put("messageId", msgId)
                        put("senderId", selfId)
                        put("ackAtMs", System.currentTimeMillis())
                    }
                    publishEphemeralToUserTopic(senderFriend.id, EVENT_DM_ACK, ackPayload)
                }
            }

            EVENT_DM_ACK -> {
                val ackMsgId = body.optCleanString("msgId").ifBlank { body.optCleanString("messageId") }
                if (ackMsgId.isNotEmpty()) {
                    store.markMessageDelivered(ackMsgId)
                }
            }

            EVENT_DM_ONLINE_PING -> {
                val senderId = body.optCleanString("senderId")
                if (senderId.isEmpty() || senderId == selfId) return
                val isKnownFriend = store.friends.value.any { it.id == senderId }
                if (isKnownFriend) {
                    parseSenderFriend(body, selfId)?.let { store.addOrUpdateFriend(it) }
                }
                scope.launch(Dispatchers.IO) {
                    flushPendingMessagesForPeer(senderId)
                }
            }
        }
    }

    private suspend fun flushPendingMessagesForPeer(peerId: String) {
        val cleanPeerId = peerId.trim()
        val me = selfProfile ?: return
        if (cleanPeerId.isEmpty() || cleanPeerId == me.id.trim()) return

        val pending = store.pendingOutgoingMessages().filter { it.peerId == cleanPeerId }
        for (msg in pending) {
            val acquired = synchronized(flushingMessageIds) {
                flushingMessageIds.add(msg.id)
            }
            if (!acquired) continue
            try {
                val payload = buildDirectMessagePayload(me, msg)
                val sent = publishEphemeralToUserTopic(cleanPeerId, EVENT_DM_MESSAGE, payload)
                if (sent) {
                    store.markMessageDelivered(msg.id)
                }
            } finally {
                synchronized(flushingMessageIds) {
                    flushingMessageIds.remove(msg.id)
                }
            }
        }
    }

    private fun announceOnlineToRecentFriends() {
        val now = System.currentTimeMillis()
        if (now - lastOnlinePingAtMs < ONLINE_PING_COOLDOWN_MS) return
        val me = selfProfile ?: return
        val recentPeerIds = store.threads.value
            .map { it.friend.id.trim() }
            .filter { it.isNotEmpty() && it != me.id.trim() }
            .take(MAX_ONLINE_PING_TARGETS)
        if (recentPeerIds.isEmpty()) return

        lastOnlinePingAtMs = now
        val payload = buildProfileCardPayload(me)

        synchronized(socketLock) {
            onlinePingJob?.cancel()
            onlinePingJob = scope.launch(Dispatchers.IO) {
                for (peerId in recentPeerIds) {
                    if (closed) break
                    publishEphemeralToUserTopic(peerId, EVENT_DM_ONLINE_PING, payload)
                }
            }
        }
    }

    private fun trackPresenceLocked(socket: WebSocket?) {
        val me = selfProfile ?: return
        val topic = activeTopic ?: return
        if (socket == null || closed) return

        val presencePayload = JSONObject().apply {
            put("id", me.id)
            put("friendCode", me.friendCode)
            put("name", me.displayName)
            put("initials", me.initials.ifBlank { computeInitials(me.displayName) })
            put("avatarColor", me.avatarColor)
            if (me.avatarUrl.isNotBlank()) put("avatarUrl", me.avatarUrl)
            put("onlineAtMs", System.currentTimeMillis())
        }

        val frame = JSONObject().apply {
            put("topic", topic)
            put("event", "presence")
            put("ref", nextRef())
            put("join_ref", joinRef)
            put(
                "payload",
                JSONObject().apply {
                    put("type", "presence")
                    put("event", "track")
                    put("payload", presencePayload)
                }
            )
        }
        socket.send(frame.toString())
    }

    private fun parseSenderFriend(body: JSONObject, selfId: String): FriendContact? {
        val senderId = body.optCleanString("senderId")
        if (senderId.isEmpty() || senderId == selfId) return null
        val displayName = body.optCleanString("senderName", "Friend")
        val initials = body.optCleanString("senderInitials").ifBlank { computeInitials(displayName) }
        return FriendContact(
            id = senderId,
            friendCode = body.optCleanString("senderFriendCode"),
            displayName = displayName,
            initials = initials,
            avatarColor = body.optCleanString("senderAvatarColor", DEFAULT_AVATAR_COLOR),
            avatarUrl = body.optCleanString("senderAvatarUrl"),
            bio = body.optCleanString("senderBio"),
            roleBadge = body.optCleanString("senderRoleBadge", "Member"),
            addedAtMs = System.currentTimeMillis()
        )
    }

    private fun buildProfileCardPayload(me: UserProfile): JSONObject = JSONObject().apply {
        put("senderId", me.id)
        put("senderFriendCode", me.friendCode)
        put("senderName", me.displayName)
        put("senderInitials", me.initials.ifBlank { computeInitials(me.displayName) })
        put("senderAvatarUrl", me.avatarUrl)
        put("senderAvatarColor", me.avatarColor)
        put("senderBio", me.bio)
        put("senderRoleBadge", me.roleBadge)
        put("sentAtMs", System.currentTimeMillis())
    }

    private fun buildDirectMessagePayload(me: UserProfile, item: DirectMessageItem): JSONObject =
        JSONObject().apply {
            put("id", item.id)
            put("senderId", me.id)
            put("senderFriendCode", me.friendCode)
            put("senderName", me.displayName)
            put("senderInitials", me.initials.ifBlank { computeInitials(me.displayName) })
            put("senderAvatarUrl", me.avatarUrl)
            put("senderAvatarColor", me.avatarColor)
            if (me.bio.isNotBlank()) put("senderBio", me.bio)
            if (me.roleBadge.isNotBlank()) put("senderRoleBadge", me.roleBadge)
            put("text", item.text)
            if (!item.roomInviteCode.isNullOrBlank()) put("roomInviteCode", item.roomInviteCode)
            if (!item.roomInviteName.isNullOrBlank()) put("roomInviteName", item.roomInviteName)
            if (!item.stickerUrl.isNullOrBlank()) put("stickerUrl", item.stickerUrl)
            put("sentAtMs", item.sentAtMs)
        }

    private fun buildRealtimeWsUrl(): String =
        AppConfig.SUPABASE_URL
            .replace("https://", "wss://")
            .replace("http://", "ws://")
            .trimEnd('/') +
            "/realtime/v1/websocket?apikey=${URLEncoder.encode(AppConfig.SUPABASE_ANON_KEY, "UTF-8")}&vsn=1.0.0"

    private fun nextRef(): String = msgRef.getAndIncrement().toString()

    private fun JSONObject.optCleanString(key: String, fallback: String = ""): String {
        if (!has(key) || isNull(key)) return fallback
        val value = optString(key, "").trim()
        return if (value.isEmpty() || value.equals("null", ignoreCase = true)) fallback else value
    }

    private fun JSONObject.optRawString(key: String): String {
        if (!has(key) || isNull(key)) return ""
        val value = optString(key, "")
        return if (value.equals("null", ignoreCase = true)) "" else value
    }

    private fun JSONObject.optNullableString(key: String): String? {
        if (!has(key) || isNull(key)) return null
        val value = optString(key, "").trim()
        return value.takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
    }

    companion object {
        private const val INBOX_TOPIC_PREFIX = "realtime:imagine:inbox:"
        private const val EVENT_FRIEND_HELLO = "friend_hello"
        private const val EVENT_DM_MESSAGE = "dm_message"
        private const val EVENT_DM_ACK = "dm_ack"
        private const val EVENT_DM_ONLINE_PING = "dm_online_ping"
        private const val DEFAULT_AVATAR_COLOR = "from-[#1E293B] to-[#334155]"
        private const val HEARTBEAT_INTERVAL_MS = 25_000L
        private const val RECONNECT_BASE_DELAY_MS = 2_500L
        private const val RECONNECT_MAX_DELAY_MS = 10_000L
        private const val EPHEMERAL_TIMEOUT_MS = 8_000L
        private const val EPHEMERAL_CLOSE_DELAY_MS = 300L
        private const val ONLINE_PING_COOLDOWN_MS = 60_000L
        private const val MAX_ONLINE_PING_TARGETS = 15
    }
}
