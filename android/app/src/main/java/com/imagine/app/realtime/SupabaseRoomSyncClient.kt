package com.imagine.app.realtime

import com.imagine.app.AppConfig
import com.imagine.app.model.ChatMessage
import com.imagine.app.model.ControllerInfo
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.FloatingReaction
import com.imagine.app.model.Participant
import com.imagine.app.model.PlaybackSyncPayload
import com.imagine.app.model.RoomStateSnapshot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

data class RemotePeerPresence(
    val clientId: String,
    val id: String,
    val name: String,
    val initials: String,
    val avatarColor: String,
    val avatarUrl: String? = null,
    val isHost: Boolean = false,
    val isInVoice: Boolean = false,
    val isMuted: Boolean = true,
    val seatIndex: Int? = null,
    val joinedAt: Long = 0L,
    val controllerClientId: String? = null,
    val controllerId: String? = null,
    val controllerName: String? = null,
    val controllerAssignedAt: Long = 0L
)

class SupabaseRoomSyncClient(
    private val roomCode: String,
    private val scope: CoroutineScope,
    private val onRemotePlayback: (PlaybackSyncPayload) -> Unit,
    private val onRemoteMovie: (DemoMovie) -> Unit,
    private val onRemoteRoomState: (RoomStateSnapshot) -> Unit,
    private val onRemoteChat: (ChatMessage) -> Unit,
    private val onMessagesHydrated: (List<ChatMessage>) -> Unit,
    private val onRemoteReaction: (FloatingReaction) -> Unit,
    private val onRemoteClearChat: () -> Unit,
    private val onRemoteRoomEnded: () -> Unit,
    private val onClearChatServerApi: suspend () -> Unit
) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private val runtimeTabId = "android-${UUID.randomUUID().toString().take(8)}"
    private val selfJoinedAt = System.currentTimeMillis()
    private val topic = "realtime:watchtogether:room:$roomCode"
    private val msgRef = AtomicInteger(1)
    private var joinRef: String = "1"

    private var webSocket: WebSocket? = null
    private var heartbeatJob: Job? = null
    private var reconnectJob: Job? = null
    private var closed = false
    private var hasHydratedState = false
    @Volatile
    private var lastLocalControlAtMs: Long = 0L

    private val presenceMap = mutableMapOf<String, RemotePeerPresence>()

    private val _isConnected = MutableStateFlow(false)
    val isConnected: StateFlow<Boolean> = _isConnected.asStateFlow()

    private val _remotePeers = MutableStateFlow<List<RemotePeerPresence>>(emptyList())
    val remotePeers: StateFlow<List<RemotePeerPresence>> = _remotePeers.asStateFlow()

    private val _controller = MutableStateFlow<ControllerInfo?>(null)
    val controller: StateFlow<ControllerInfo?> = _controller.asStateFlow()

    private val _activeLeaderClientId = MutableStateFlow<String?>(null)
    val activeLeaderClientId: StateFlow<String?> = _activeLeaderClientId.asStateFlow()

    private var selfId: String = "user-pending"
    private var selfName: String = "Member"
    private var selfInitials: String = "ME"
    private var selfAvatarColor: String = "from-[#1E293B] to-[#334155]"
    private var selfAvatarUrl: String = ""
    private var selfIsOriginalHost: Boolean = false
    private var selfIsInVoice: Boolean = false
    private var selfIsMuted: Boolean = true
    private var selfSeatIndex: Int? = null
    private var selfClientId: String = "$selfId:$runtimeTabId"
    private var currentMovie: DemoMovie? = null

    fun currentClientId(): String = selfClientId
    fun markLocalControl() {
        lastLocalControlAtMs = System.currentTimeMillis()
    }

    fun start(
        identityId: String,
        name: String,
        initials: String,
        avatarColor: String,
        avatarUrl: String,
        isOriginalHost: Boolean,
        movie: DemoMovie
    ) {
        selfId = identityId
        selfName = name
        selfInitials = initials
        selfAvatarColor = avatarColor
        selfAvatarUrl = avatarUrl
        selfIsOriginalHost = isOriginalHost
        selfClientId = "$identityId:$runtimeTabId"
        currentMovie = movie
        if (isOriginalHost && _controller.value == null) {
            _controller.value = ControllerInfo(
                clientId = selfClientId,
                id = selfId,
                name = selfName,
                assignedAt = selfJoinedAt
            )
        }
        closed = false
        connectSocket()
        refreshHistoryAndState()
    }

    fun updateSelf(
        identityId: String,
        name: String,
        initials: String,
        avatarColor: String,
        avatarUrl: String,
        isInVoice: Boolean,
        isMuted: Boolean,
        seatIndex: Int?,
        movie: DemoMovie
    ) {
        val prevId = selfId
        selfId = identityId
        selfName = name
        selfInitials = initials
        selfAvatarColor = avatarColor
        selfAvatarUrl = avatarUrl
        selfIsInVoice = isInVoice
        selfIsMuted = isMuted
        selfSeatIndex = seatIndex
        selfClientId = "$identityId:$runtimeTabId"
        currentMovie = movie

        if (prevId != identityId) {
            val ctrl = _controller.value
            if (ctrl != null && ctrl.clientId.endsWith(":$runtimeTabId")) {
                _controller.value = ctrl.copy(
                    clientId = selfClientId,
                    id = selfId,
                    name = selfName
                )
            }
            if (_isConnected.value) {
                reconnectSocket()
                return
            }
        }
        trackPresence()
    }

    fun refreshHistoryAndState() {
        scope.launch(Dispatchers.IO) {
            fetchMessageHistory()
            fetchRoomState()
        }
    }

    private fun connectSocket() {
        if (closed) return
        webSocket?.close(1000, "Reconnecting")
        heartbeatJob?.cancel()
        val wsUrl = AppConfig.SUPABASE_URL
            .replace("https://", "wss://")
            .trimEnd('/') +
            "/realtime/v1/websocket?apikey=${URLEncoder.encode(AppConfig.SUPABASE_ANON_KEY, "UTF-8")}&vsn=1.0.0"

        val request = Request.Builder().url(wsUrl).build()
        webSocket = http.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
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
                                            put("key", selfClientId)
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
                startHeartbeat()
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                handleSocketMessage(text)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                _isConnected.value = false
                scheduleReconnect()
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                _isConnected.value = false
                if (!closed && code != 1000) {
                    scheduleReconnect()
                }
            }
        })
    }

    private fun reconnectSocket() {
        connectSocket()
    }

    private fun startHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = scope.launch(Dispatchers.IO) {
            while (!closed) {
                delay(25_000)
                val hb = JSONObject().apply {
                    put("topic", "phoenix")
                    put("event", "heartbeat")
                    put("payload", JSONObject())
                    put("ref", nextRef())
                }
                webSocket?.send(hb.toString())
            }
        }
    }

    private fun scheduleReconnect() {
        if (closed || reconnectJob?.isActive == true) return
        reconnectJob = scope.launch(Dispatchers.IO) {
            delay(2_500)
            if (!closed) {
                connectSocket()
            }
        }
    }

    private fun handleSocketMessage(raw: String) {
        val frame = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }
        val frameTopic = frame.optString("topic", "")
        if (frameTopic != topic) return
        val event = frame.optString("event", "")
        val payload = frame.optJSONObject("payload") ?: return

        when (event) {
            "phx_reply" -> {
                if (frame.optString("ref") == joinRef && payload.optString("status") == "ok") {
                    _isConnected.value = true
                    trackPresence()
                    refreshHistoryAndState()
                }
            }
            "presence_state" -> {
                synchronized(presenceMap) {
                    presenceMap.clear()
                    applyPresenceJoins(payload)
                    publishPresenceSnapshot()
                }
            }
            "presence_diff" -> {
                synchronized(presenceMap) {
                    val leaves = payload.optJSONObject("leaves")
                    if (leaves != null) {
                        val keys = leaves.keys()
                        while (keys.hasNext()) {
                            presenceMap.remove(keys.next())
                        }
                    }
                    val joins = payload.optJSONObject("joins")
                    if (joins != null) {
                        applyPresenceJoins(joins)
                    }
                    publishPresenceSnapshot()
                }
            }
            "broadcast" -> {
                val innerEvent = payload.optString("event", "")
                val innerPayload = payload.optJSONObject("payload") ?: return
                handleBroadcastEvent(innerEvent, innerPayload)
            }
        }
    }

    private fun applyPresenceJoins(container: JSONObject) {
        val keys = container.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            val entry = container.optJSONObject(key) ?: continue
            val metas = entry.optJSONArray("metas") ?: continue
            val meta = metas.optJSONObject(metas.length() - 1) ?: continue
            val peerClientId = meta.optString("clientId", key)
            if (peerClientId == selfClientId || peerClientId.endsWith(":$runtimeTabId")) continue

            val peer = RemotePeerPresence(
                clientId = peerClientId,
                id = meta.optString("id", peerClientId),
                name = meta.optString("name", "Guest"),
                initials = meta.optString("initials", "GU"),
                avatarColor = meta.optString("avatarColor", "from-[#1E293B] to-[#334155]"),
                avatarUrl = meta.optString("avatarUrl", "").takeIf { it.isNotBlank() },
                isHost = meta.optBoolean("isHost", false),
                isInVoice = meta.optBoolean("isInVoice", false),
                isMuted = meta.optBoolean("isMuted", true),
                seatIndex = if (meta.has("seatIndex") && !meta.isNull("seatIndex")) meta.optInt("seatIndex") else null,
                joinedAt = meta.optLong("joinedAt", 0L),
                controllerClientId = meta.optString("controllerClientId", "").takeIf { it.isNotBlank() },
                controllerId = meta.optString("controllerId", "").takeIf { it.isNotBlank() },
                controllerName = meta.optString("controllerName", "").takeIf { it.isNotBlank() },
                controllerAssignedAt = meta.optLong("controllerAssignedAt", 0L)
            )
            presenceMap[peerClientId] = peer
        }
    }

    private fun publishPresenceSnapshot() {
        val list = presenceMap.values.toList()
        _remotePeers.value = list
        var bestRemote: ControllerInfo? = null
        for (peer in list) {
            val cid = peer.controllerClientId ?: continue
            val uid = peer.controllerId ?: continue
            val uname = peer.controllerName ?: continue
            if (peer.controllerAssignedAt > 0L && (bestRemote == null || peer.controllerAssignedAt > bestRemote.assignedAt)) {
                bestRemote = ControllerInfo(cid, uid, uname, peer.controllerAssignedAt)
            }
        }
        if (bestRemote != null) {
            val current = _controller.value
            if (current == null || bestRemote.assignedAt > current.assignedAt) {
                _controller.value = bestRemote
            }
        }
    }

    private fun handleBroadcastEvent(eventName: String, body: JSONObject) {
        when (eventName) {
            "playback_sync" -> {
                val action = body.optString("action", "seek")
                val senderClientId = body.optString("senderClientId", "")
                if (action != "heartbeat" && senderClientId.isNotBlank()) {
                    _activeLeaderClientId.value = senderClientId
                }
                if (senderClientId == selfClientId) return
                onRemotePlayback(
                    PlaybackSyncPayload(
                        senderId = body.optString("senderId", ""),
                        senderClientId = senderClientId,
                        action = action,
                        currentTime = body.optDouble("currentTime", 0.0),
                        isPlaying = body.optBoolean("isPlaying", false),
                        movieId = body.optString("movieId", ""),
                        sentAt = body.optLong("sentAt", System.currentTimeMillis())
                    )
                )
            }
            "movie_change" -> {
                val senderClientId = body.optString("senderClientId", "")
                if (senderClientId.isNotBlank()) _activeLeaderClientId.value = senderClientId
                if (senderClientId == selfClientId) return
                val movie = DemoMovie.fromJson(body.optJSONObject("movie")) ?: return
                onRemoteMovie(movie)
            }
            "chat_message" -> {
                val msg = ChatMessage(
                    id = body.optString("id", ""),
                    senderId = body.optString("senderId", ""),
                    senderName = body.optString("senderName", "Guest"),
                    senderInitials = body.optString("senderInitials", "GU"),
                    avatarColor = body.optString("avatarColor", "from-[#1E293B] to-[#334155]"),
                    text = body.optString("text", ""),
                    stickerUrl = body.optString("stickerUrl", "").takeIf { it.isNotBlank() },
                    imageUrl = body.optString("imageUrl", "").takeIf { it.isNotBlank() },
                    timestamp = body.optString("timestamp", "Now"),
                    isHost = body.optBoolean("isHost", false),
                    isSystem = body.optBoolean("isSystem", false)
                )
                if (msg.id.isNotBlank()) onRemoteChat(msg)
            }
            "reaction" -> {
                val id = body.optString("id", "")
                val emoji = body.optString("emoji", "")
                val senderName = body.optString("senderName", "Guest")
                if (id.isNotBlank() && emoji.isNotBlank()) {
                    onRemoteReaction(FloatingReaction(id, emoji, senderName))
                }
            }
            "clear_chat" -> onRemoteClearChat()
            "room_ended" -> {
                val senderClientId = body.optString("senderClientId", "")
                if (senderClientId != selfClientId) {
                    onRemoteRoomEnded()
                }
            }
            "controller_change" -> {
                val cid = body.optString("controllerClientId", "")
                val uid = body.optString("controllerId", "")
                val uname = body.optString("controllerName", "")
                val assignedAt = body.optLong("assignedAt", 0L)
                if (cid.isNotBlank() && uid.isNotBlank()) {
                    val prev = _controller.value
                    if (prev == null || assignedAt >= prev.assignedAt) {
                        _controller.value = ControllerInfo(cid, uid, uname, assignedAt)
                    }
                    _activeLeaderClientId.value = cid
                }
            }
        }
    }

    private fun trackPresence() {
        val ctrl = _controller.value
        val presencePayload = JSONObject().apply {
            put("clientId", selfClientId)
            put("id", selfId)
            put("name", selfName)
            put("initials", selfInitials)
            put("avatarColor", selfAvatarColor)
            if (selfAvatarUrl.isNotBlank()) put("avatarUrl", selfAvatarUrl)
            put("isHost", isSelfController())
            put("isInVoice", selfIsInVoice)
            put("isMuted", selfIsMuted)
            if (selfSeatIndex != null) put("seatIndex", selfSeatIndex)
            put("joinedAt", selfJoinedAt)
            if (ctrl != null) {
                put("controllerClientId", ctrl.clientId)
                put("controllerId", ctrl.id)
                put("controllerName", ctrl.name)
                put("controllerAssignedAt", ctrl.assignedAt)
            }
        }
        sendSocketFrame(
            event = "presence",
            payload = JSONObject().apply {
                put("type", "presence")
                put("event", "track")
                put("payload", presencePayload)
            }
        )
    }

    fun isSelfController(): Boolean {
        val ctrl = _controller.value ?: return selfIsOriginalHost
        return ctrl.clientId == selfClientId ||
            ctrl.clientId.endsWith(":$runtimeTabId") ||
            (selfId.startsWith("acct_") && ctrl.id == selfId)
    }

    fun assignController(targetId: String, targetName: String, targetClientId: String? = null) {
        val matched = _remotePeers.value.firstOrNull {
            (targetClientId != null && it.clientId == targetClientId) || it.id == targetId
        }
        val next = ControllerInfo(
            clientId = matched?.clientId ?: targetClientId ?: targetId,
            id = matched?.id ?: targetId,
            name = matched?.name ?: targetName,
            assignedAt = System.currentTimeMillis()
        )
        _controller.value = next
        _activeLeaderClientId.value = next.clientId
        trackPresence()
        sendBroadcast(
            "controller_change",
            JSONObject().apply {
                put("controllerClientId", next.clientId)
                put("controllerId", next.id)
                put("controllerName", next.name)
                put("assignedAt", next.assignedAt)
            }
        )
    }

    fun claimController() {
        assignController(selfId, selfName, selfClientId)
    }

    fun broadcastPlayback(action: String, currentTime: Double, isPlaying: Boolean, movie: DemoMovie) {
        if (action != "heartbeat") {
            _activeLeaderClientId.value = selfClientId
        }
        val body = JSONObject().apply {
            put("senderId", selfId)
            put("senderClientId", selfClientId)
            put("action", action)
            put("currentTime", currentTime)
            put("isPlaying", isPlaying)
            put("movieId", movie.id)
            put("sentAt", System.currentTimeMillis())
        }
        sendBroadcast("playback_sync", body)
        if (action != "heartbeat" && movie.sourceType.wire != "local") {
            lastLocalControlAtMs = System.currentTimeMillis()
            scope.launch(Dispatchers.IO) {
                persistRoomState(movie, isPlaying, currentTime)
            }
        }
    }

    fun broadcastMovie(movie: DemoMovie) {
        currentMovie = movie
        _activeLeaderClientId.value = selfClientId
        val wireMovie = if (movie.sourceType.wire == "local") movie.copy(streamUrl = "") else movie
        sendBroadcast(
            "movie_change",
            JSONObject().apply {
                put("senderId", selfId)
                put("senderClientId", selfClientId)
                put("movie", wireMovie.toJson())
            }
        )
        if (movie.sourceType.wire != "local") {
            lastLocalControlAtMs = System.currentTimeMillis()
            scope.launch(Dispatchers.IO) {
                persistRoomState(movie, false, 0.0)
            }
        }
    }

    fun broadcastChat(message: ChatMessage) {
        val body = JSONObject().apply {
            put("id", message.id)
            put("senderId", message.senderId)
            put("senderName", message.senderName)
            put("senderInitials", message.senderInitials)
            put("avatarColor", message.avatarColor)
            put("text", message.text.ifBlank { AppConfig.PHOTO_FALLBACK_TEXT })
            if (!message.stickerUrl.isNullOrBlank()) put("stickerUrl", message.stickerUrl)
            if (!message.imageUrl.isNullOrBlank()) put("imageUrl", message.imageUrl)
            put("timestamp", message.timestamp)
            put("isHost", message.isHost)
            put("isSystem", message.isSystem)
        }
        sendBroadcast("chat_message", body)
        scope.launch(Dispatchers.IO) {
            persistRoomMessage(message)
        }
    }

    fun broadcastReaction(reaction: FloatingReaction) {
        sendBroadcast(
            "reaction",
            JSONObject().apply {
                put("id", reaction.id)
                put("emoji", reaction.emoji)
                put("senderName", reaction.senderName)
            }
        )
    }

    fun broadcastClearChat() {
        sendBroadcast(
            "clear_chat",
            JSONObject().apply { put("senderId", selfId) }
        )
        scope.launch(Dispatchers.IO) {
            onClearChatServerApi()
        }
    }

    fun broadcastRoomEnded() {
        sendBroadcast(
            "room_ended",
            JSONObject().apply {
                put("senderId", selfId)
                put("senderClientId", selfClientId)
            }
        )
    }

    fun buildMergedParticipants(speakingIds: Set<String>): List<Participant> {
        val byCanonical = LinkedHashMap<String, Participant>()
        val ctrl = _controller.value
        val selfParticipant = Participant(
            id = selfId,
            clientId = selfClientId,
            name = selfName,
            initials = selfInitials,
            avatarColor = selfAvatarColor,
            avatarUrl = selfAvatarUrl.takeIf { it.isNotBlank() },
            isHost = isSelfController(),
            isSpeaking = speakingIds.contains(selfId) && !selfIsMuted && selfIsInVoice,
            isMuted = selfIsMuted,
            isInVoice = selfIsInVoice,
            seatIndex = selfSeatIndex,
            isSelf = true
        )
        byCanonical[selfId] = selfParticipant

        for (peer in _remotePeers.value) {
            if (peer.id.startsWith("acct_") && peer.id == selfId) continue
            val canonical = if (peer.id.startsWith("acct_")) peer.id else peer.clientId
            val peerCtrl = if (ctrl != null) {
                peer.clientId == ctrl.clientId || (ctrl.id.startsWith("acct_") && peer.id == ctrl.id)
            } else {
                peer.isHost
            }
            byCanonical[canonical] = Participant(
                id = canonical,
                clientId = peer.clientId,
                name = peer.name,
                initials = peer.initials,
                avatarColor = peer.avatarColor,
                avatarUrl = peer.avatarUrl,
                isHost = peerCtrl,
                isSpeaking = (speakingIds.contains(canonical) || speakingIds.contains(peer.id)) && !peer.isMuted && peer.isInVoice,
                isMuted = peer.isMuted,
                isInVoice = peer.isInVoice,
                seatIndex = peer.seatIndex,
                isSelf = false
            )
        }
        return byCanonical.values.toList()
    }

    private fun sendBroadcast(event: String, payload: JSONObject) {
        sendSocketFrame(
            event = "broadcast",
            payload = JSONObject().apply {
                put("type", "broadcast")
                put("event", event)
                put("payload", payload)
            }
        )
    }

    private fun sendSocketFrame(event: String, payload: JSONObject) {
        val frame = JSONObject().apply {
            put("topic", topic)
            put("event", event)
            put("payload", payload)
            put("ref", nextRef())
            put("join_ref", joinRef)
        }
        webSocket?.send(frame.toString())
    }

    private fun fetchMessageHistory() {
        val url = "${AppConfig.SUPABASE_URL.trimEnd('/')}/rest/v1/room_messages" +
            "?room_code=eq.${URLEncoder.encode(roomCode, "UTF-8")}" +
            "&select=id,room_code,sender_id,sender_name,sender_initials,avatar_color,text,sticker_url,image_url,display_time,is_host,is_system,created_at" +
            "&order=created_at.asc&limit=100"
        val req = Request.Builder()
            .url(url)
            .addHeader("apikey", AppConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer ${AppConfig.SUPABASE_ANON_KEY}")
            .build()
        try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return
                val arr = JSONArray(resp.body?.string() ?: "[]")
                val list = mutableListOf<ChatMessage>()
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    list.add(
                        ChatMessage(
                            id = o.optString("id"),
                            senderId = o.optString("sender_id"),
                            senderName = o.optString("sender_name"),
                            senderInitials = o.optString("sender_initials"),
                            avatarColor = o.optString("avatar_color"),
                            text = o.optString("text"),
                            stickerUrl = o.optString("sticker_url", "").takeIf { it.isNotBlank() && it != "null" },
                            imageUrl = o.optString("image_url", "").takeIf { it.isNotBlank() && it != "null" },
                            timestamp = o.optString("display_time", "Now"),
                            isHost = o.optBoolean("is_host", false),
                            isSystem = o.optBoolean("is_system", false)
                        )
                    )
                }
                onMessagesHydrated(list)
            }
        } catch (_: Exception) {
        }
    }

    private fun fetchRoomState() {
        val url = "${AppConfig.SUPABASE_URL.trimEnd('/')}/rest/v1/room_state" +
            "?room_code=eq.${URLEncoder.encode(roomCode, "UTF-8")}" +
            "&select=room_code,movie_json,is_playing,playback_time,updated_by,updated_at&limit=1"
        val req = Request.Builder()
            .url(url)
            .addHeader("apikey", AppConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer ${AppConfig.SUPABASE_ANON_KEY}")
            .build()
        try {
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return
                val arr = JSONArray(resp.body?.string() ?: "[]")
                val row = arr.optJSONObject(0) ?: return
                val movie = DemoMovie.fromJson(row.optJSONObject("movie_json")) ?: return
                val initialHydration = !hasHydratedState
                hasHydratedState = true
                val updatedBy = row.optString("updated_by", "")
                val updatedAtStr = row.optString("updated_at", "")
                val parsedMs = try {
                    Instant.parse(updatedAtStr).toEpochMilli()
                } catch (_: Exception) {
                    System.currentTimeMillis()
                }
                if (!initialHydration && (updatedBy == selfClientId || parsedMs <= lastLocalControlAtMs)) {
                    return
                }
                onRemoteRoomState(
                    RoomStateSnapshot(
                        movie = movie,
                        isPlaying = row.optBoolean("is_playing", false),
                        currentTime = row.optDouble("playback_time", 0.0),
                        updatedBy = updatedBy,
                        updatedAtMs = parsedMs,
                        fromHydration = initialHydration
                    )
                )
            }
        } catch (_: Exception) {
        }
    }

    private fun persistRoomState(movie: DemoMovie, isPlaying: Boolean, playbackTime: Double) {
        val payload = JSONObject().apply {
            put("room_code", roomCode)
            put("movie_json", movie.toJson())
            put("is_playing", isPlaying)
            put("playback_time", playbackTime)
            put("updated_by", selfClientId)
            put("updated_at", Instant.now().toString())
        }
        val url = "${AppConfig.SUPABASE_URL.trimEnd('/')}/rest/v1/room_state?on_conflict=room_code"
        val req = Request.Builder()
            .url(url)
            .addHeader("apikey", AppConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer ${AppConfig.SUPABASE_ANON_KEY}")
            .addHeader("Prefer", "resolution=merge-duplicates,return=minimal")
            .post(payload.toString().toRequestBody("application/json".toMediaType()))
            .build()
        try {
            http.newCall(req).execute().close()
        } catch (_: Exception) {
        }
    }

    private fun persistRoomMessage(message: ChatMessage) {
        val payload = JSONObject().apply {
            put("id", message.id)
            put("room_code", roomCode)
            put("sender_id", message.senderId)
            put("sender_name", message.senderName.take(40).ifBlank { "Member" })
            put("sender_initials", message.senderInitials.take(8).ifBlank { "WT" })
            put("avatar_color", message.avatarColor)
            put("text", message.text.take(240).ifBlank { AppConfig.PHOTO_FALLBACK_TEXT })
            put("sticker_url", message.stickerUrl ?: JSONObject.NULL)
            put("image_url", message.imageUrl ?: JSONObject.NULL)
            put("display_time", message.timestamp)
            put("is_host", message.isHost)
            put("is_system", message.isSystem)
        }
        val url = "${AppConfig.SUPABASE_URL.trimEnd('/')}/rest/v1/room_messages?on_conflict=id"
        val req = Request.Builder()
            .url(url)
            .addHeader("apikey", AppConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer ${AppConfig.SUPABASE_ANON_KEY}")
            .addHeader("Prefer", "resolution=ignore-duplicates,return=minimal")
            .post(payload.toString().toRequestBody("application/json".toMediaType()))
            .build()
        try {
            http.newCall(req).execute().close()
        } catch (_: Exception) {
        }
    }

    private fun nextRef(): String = msgRef.getAndIncrement().toString()

    fun close() {
        closed = true
        heartbeatJob?.cancel()
        reconnectJob?.cancel()
        webSocket?.close(1000, "Left room")
        webSocket = null
    }
}
