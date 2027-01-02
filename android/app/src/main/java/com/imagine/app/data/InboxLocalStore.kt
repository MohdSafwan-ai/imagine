package com.imagine.app.data

import android.content.Context
import android.content.SharedPreferences
import com.imagine.app.model.DirectMessageItem
import com.imagine.app.model.FriendContact
import com.imagine.app.model.InboxThreadSummary
import com.imagine.app.model.MomentPost
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject

class InboxLocalStore(context: Context) {
    private val appContext = context.applicationContext ?: context
    private val prefs: SharedPreferences =
        appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val lock = Any()

    private var activeAccountId: String = ""
    private val friendsMap = LinkedHashMap<String, FriendContact>()
    private val messagesByPeer = LinkedHashMap<String, MutableList<DirectMessageItem>>()
    private val unreadByPeer = LinkedHashMap<String, Int>()
    private val momentsList = mutableListOf<MomentPost>()

    private val _friends = MutableStateFlow<List<FriendContact>>(emptyList())
    val friends: StateFlow<List<FriendContact>> = _friends.asStateFlow()

    private val _threads = MutableStateFlow<List<InboxThreadSummary>>(emptyList())
    val threads: StateFlow<List<InboxThreadSummary>> = _threads.asStateFlow()

    private val _totalUnreadCount = MutableStateFlow(0)
    val totalUnreadCount: StateFlow<Int> = _totalUnreadCount.asStateFlow()

    private val _moments = MutableStateFlow<List<MomentPost>>(emptyList())
    val moments: StateFlow<List<MomentPost>> = _moments.asStateFlow()

    private val _messagesRevision = MutableStateFlow(0)
    val messagesRevision: StateFlow<Int> = _messagesRevision.asStateFlow()

    fun setActiveAccount(accountId: String) {
        val cleanId = accountId.trim()
        synchronized(lock) {
            if (cleanId == activeAccountId) return
            activeAccountId = cleanId
            friendsMap.clear()
            messagesByPeer.clear()
            unreadByPeer.clear()
            momentsList.clear()

            if (cleanId.isNotEmpty()) {
                loadFriendsLocked(cleanId)
                loadMessagesLocked(cleanId)
                loadUnreadLocked(cleanId)
                loadMomentsLocked(cleanId)
            }

            _messagesRevision.value += 1
            rebuildStateLocked()
        }
    }

    fun addOrUpdateFriend(friend: FriendContact) {
        val cleanId = friend.id.trim()
        if (cleanId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty() || cleanId == activeAccountId) return
            val existing = friendsMap[cleanId]
            val now = System.currentTimeMillis()
            val merged = if (existing == null) {
                friend.copy(
                    id = cleanId,
                    friendCode = friend.friendCode.trim(),
                    displayName = friend.displayName.trim().ifBlank { "Friend" },
                    initials = friend.initials.trim().ifBlank { "FR" },
                    avatarColor = friend.avatarColor.trim().ifBlank { DEFAULT_AVATAR_COLOR },
                    avatarUrl = friend.avatarUrl.trim(),
                    bio = friend.bio.trim(),
                    roleBadge = friend.roleBadge.trim().ifBlank { "Member" },
                    addedAtMs = if (friend.addedAtMs > 0L) friend.addedAtMs else now
                )
            } else {
                existing.copy(
                    friendCode = friend.friendCode.trim().ifBlank { existing.friendCode },
                    displayName = friend.displayName.trim().ifBlank { existing.displayName },
                    initials = friend.initials.trim().ifBlank { existing.initials },
                    avatarColor = friend.avatarColor.trim().ifBlank { existing.avatarColor },
                    avatarUrl = friend.avatarUrl.trim().ifBlank { existing.avatarUrl },
                    bio = friend.bio.trim().ifBlank { existing.bio },
                    roleBadge = friend.roleBadge.trim().ifBlank { existing.roleBadge },
                    addedAtMs = when {
                        existing.addedAtMs > 0L -> existing.addedAtMs
                        friend.addedAtMs > 0L -> friend.addedAtMs
                        else -> now
                    }
                )
            }

            if (existing == merged) return
            friendsMap[cleanId] = merged
            persistFriendsLocked(activeAccountId)
            rebuildStateLocked()
        }
    }

    fun removeFriend(friendId: String) {
        val cleanId = friendId.trim()
        if (cleanId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            val removedFriend = friendsMap.remove(cleanId) != null
            val removedMessages = messagesByPeer.remove(cleanId) != null
            val removedUnread = unreadByPeer.remove(cleanId) != null
            if (!removedFriend && !removedMessages && !removedUnread) return

            val editor = prefs.edit()
            if (removedFriend) editor.putString(friendsKey(activeAccountId), serializeFriendsLocked())
            if (removedMessages) editor.putString(messagesKey(activeAccountId), serializeMessagesLocked())
            if (removedUnread) editor.putString(unreadKey(activeAccountId), serializeUnreadLocked())
            editor.apply()

            if (removedMessages) {
                _messagesRevision.value += 1
            }
            rebuildStateLocked()
        }
    }

    fun getMessages(peerId: String): List<DirectMessageItem> {
        val cleanPeerId = peerId.trim()
        if (cleanPeerId.isEmpty()) return emptyList()

        synchronized(lock) {
            return messagesByPeer[cleanPeerId]?.toList().orEmpty()
        }
    }

    fun appendMessage(msg: DirectMessageItem, markUnread: Boolean) {
        val cleanMsgId = msg.id.trim()
        val cleanPeerId = msg.peerId.trim()
        if (cleanMsgId.isEmpty() || cleanPeerId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            val normalized = msg.copy(
                id = cleanMsgId,
                peerId = cleanPeerId,
                senderId = msg.senderId.trim(),
                senderName = msg.senderName.trim(),
                text = msg.text,
                roomInviteCode = msg.roomInviteCode?.trim()?.takeIf { it.isNotEmpty() },
                roomInviteName = msg.roomInviteName?.trim()?.takeIf { it.isNotEmpty() },
                stickerUrl = msg.stickerUrl?.trim()?.takeIf { it.isNotEmpty() },
                sentAtMs = if (msg.sentAtMs > 0L) msg.sentAtMs else System.currentTimeMillis()
            )

            val list = messagesByPeer.getOrPut(cleanPeerId) { mutableListOf() }
            val existingIndex = list.indexOfFirst { it.id == cleanMsgId }
            if (existingIndex >= 0) {
                val existing = list[existingIndex]
                if (!existing.delivered && normalized.delivered) {
                    list[existingIndex] = existing.copy(delivered = true)
                    persistMessagesLocked(activeAccountId)
                    _messagesRevision.value += 1
                    rebuildStateLocked()
                }
                return
            }

            list.add(normalized)
            list.sortWith(compareBy<DirectMessageItem>({ it.sentAtMs }, { it.id }))
            if (list.size > MAX_MESSAGES_PER_PEER) {
                val dropCount = list.size - MAX_MESSAGES_PER_PEER
                repeat(dropCount) { list.removeAt(0) }
            }

            val editor = prefs.edit()
            editor.putString(messagesKey(activeAccountId), serializeMessagesLocked())
            if (markUnread) {
                unreadByPeer[cleanPeerId] = (unreadByPeer[cleanPeerId] ?: 0) + 1
                editor.putString(unreadKey(activeAccountId), serializeUnreadLocked())
            }
            editor.apply()

            _messagesRevision.value += 1
            rebuildStateLocked()
        }
    }

    fun markThreadRead(peerId: String) {
        val cleanPeerId = peerId.trim()
        if (cleanPeerId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            val prev = unreadByPeer.remove(cleanPeerId) ?: 0
            if (prev <= 0) return
            persistUnreadLocked(activeAccountId)
            rebuildStateLocked()
        }
    }

    fun markMessageDelivered(msgId: String) {
        val cleanMsgId = msgId.trim()
        if (cleanMsgId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            var updated = false
            for (list in messagesByPeer.values) {
                val idx = list.indexOfFirst { it.id == cleanMsgId }
                if (idx >= 0) {
                    if (!list[idx].delivered) {
                        list[idx] = list[idx].copy(delivered = true)
                        updated = true
                    }
                    break
                }
            }
            if (!updated) return
            persistMessagesLocked(activeAccountId)
            _messagesRevision.value += 1
            rebuildStateLocked()
        }
    }

    fun pendingOutgoingMessages(): List<DirectMessageItem> {
        synchronized(lock) {
            if (activeAccountId.isEmpty()) return emptyList()
            val pending = mutableListOf<DirectMessageItem>()
            for (list in messagesByPeer.values) {
                for (msg in list) {
                    if (!msg.delivered && msg.senderId == activeAccountId && msg.senderId != msg.peerId) {
                        pending.add(msg)
                    }
                }
            }
            pending.sortWith(compareBy<DirectMessageItem>({ it.sentAtMs }, { it.id }))
            return pending
        }
    }

    fun addMoment(moment: MomentPost) {
        val cleanId = moment.id.trim()
        if (cleanId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            val normalized = moment.copy(
                id = cleanId,
                authorId = moment.authorId.trim(),
                authorName = moment.authorName.trim(),
                authorAvatarUrl = moment.authorAvatarUrl.trim(),
                caption = moment.caption.trim(),
                movieTitle = moment.movieTitle?.trim()?.takeIf { it.isNotEmpty() },
                posterUrl = moment.posterUrl?.trim()?.takeIf { it.isNotEmpty() },
                imdbId = moment.imdbId?.trim()?.takeIf { it.isNotEmpty() },
                roomCode = moment.roomCode?.trim()?.takeIf { it.isNotEmpty() },
                createdAtMs = if (moment.createdAtMs > 0L) moment.createdAtMs else System.currentTimeMillis()
            )
            val existingIdx = momentsList.indexOfFirst { it.id == cleanId }
            if (existingIdx >= 0) {
                momentsList[existingIdx] = normalized
            } else {
                momentsList.add(normalized)
            }
            momentsList.sortWith(compareByDescending<MomentPost> { it.createdAtMs }.thenByDescending { it.id })
            if (momentsList.size > MAX_MOMENTS) {
                momentsList.subList(MAX_MOMENTS, momentsList.size).clear()
            }
            persistMomentsLocked(activeAccountId)
            _moments.value = momentsList.toList()
        }
    }

    fun deleteMoment(momentId: String) {
        val cleanId = momentId.trim()
        if (cleanId.isEmpty()) return

        synchronized(lock) {
            if (activeAccountId.isEmpty()) return
            val removed = momentsList.removeAll { it.id == cleanId }
            if (!removed) return
            persistMomentsLocked(activeAccountId)
            _moments.value = momentsList.toList()
        }
    }

    private fun rebuildStateLocked() {
        val sortedFriends = friendsMap.values.sortedWith(
            compareByDescending<FriendContact> { it.addedAtMs }
                .thenBy { it.displayName.lowercase() }
        )
        _friends.value = sortedFriends

        val threadList = sortedFriends.map { friend ->
            val lastMessage = messagesByPeer[friend.id]?.lastOrNull()
            val unread = (unreadByPeer[friend.id] ?: 0).coerceAtLeast(0)
            InboxThreadSummary(
                friend = friend,
                lastMessage = lastMessage,
                unreadCount = unread
            )
        }.sortedWith(
            compareByDescending<InboxThreadSummary> { maxOf(it.lastMessage?.sentAtMs ?: 0L, it.friend.addedAtMs) }
                .thenBy { it.friend.displayName.lowercase() }
        )
        _threads.value = threadList
        _totalUnreadCount.value = threadList.sumOf { it.unreadCount }
        _moments.value = momentsList.toList()
    }

    private fun loadFriendsLocked(accountId: String) {
        val raw = prefs.getString(friendsKey(accountId), null) ?: return
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optCleanString("id")
                if (id.isEmpty() || id == accountId) continue
                friendsMap[id] = FriendContact(
                    id = id,
                    friendCode = obj.optCleanString("friendCode"),
                    displayName = obj.optCleanString("displayName", "Friend"),
                    initials = obj.optCleanString("initials", "FR"),
                    avatarColor = obj.optCleanString("avatarColor", DEFAULT_AVATAR_COLOR),
                    avatarUrl = obj.optCleanString("avatarUrl"),
                    bio = obj.optCleanString("bio"),
                    roleBadge = obj.optCleanString("roleBadge", "Member"),
                    addedAtMs = obj.optLong("addedAtMs", 0L)
                )
            }
        } catch (_: Exception) {
        }
    }

    private fun loadMessagesLocked(accountId: String) {
        val raw = prefs.getString(messagesKey(accountId), null) ?: return
        try {
            val root = JSONObject(raw)
            val keys = root.keys()
            while (keys.hasNext()) {
                val peerKey = keys.next().trim()
                if (peerKey.isEmpty()) continue
                val arr = root.optJSONArray(peerKey) ?: continue
                val seen = HashSet<String>()
                val list = mutableListOf<DirectMessageItem>()
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optCleanString("id")
                    if (id.isEmpty() || !seen.add(id)) continue
                    val peerId = obj.optCleanString("peerId", peerKey).ifBlank { peerKey }
                    list.add(
                        DirectMessageItem(
                            id = id,
                            peerId = peerId,
                            senderId = obj.optCleanString("senderId"),
                            senderName = obj.optCleanString("senderName"),
                            text = obj.optRawString("text"),
                            roomInviteCode = obj.optNullableString("roomInviteCode"),
                            roomInviteName = obj.optNullableString("roomInviteName"),
                            stickerUrl = obj.optNullableString("stickerUrl"),
                            sentAtMs = obj.optLong("sentAtMs", 0L),
                            delivered = obj.optBoolean("delivered", false)
                        )
                    )
                }
                if (list.isNotEmpty()) {
                    list.sortWith(compareBy<DirectMessageItem>({ it.sentAtMs }, { it.id }))
                    if (list.size > MAX_MESSAGES_PER_PEER) {
                        val dropCount = list.size - MAX_MESSAGES_PER_PEER
                        repeat(dropCount) { list.removeAt(0) }
                    }
                    messagesByPeer[peerKey] = list
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun loadUnreadLocked(accountId: String) {
        val raw = prefs.getString(unreadKey(accountId), null) ?: return
        try {
            val root = JSONObject(raw)
            val keys = root.keys()
            while (keys.hasNext()) {
                val peerId = keys.next().trim()
                val count = root.optInt(peerId, 0)
                if (peerId.isNotEmpty() && count > 0) {
                    unreadByPeer[peerId] = count
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun loadMomentsLocked(accountId: String) {
        val raw = prefs.getString(momentsKey(accountId), null) ?: return
        try {
            val arr = JSONArray(raw)
            val seen = HashSet<String>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optCleanString("id")
                if (id.isEmpty() || !seen.add(id)) continue
                momentsList.add(
                    MomentPost(
                        id = id,
                        authorId = obj.optCleanString("authorId"),
                        authorName = obj.optCleanString("authorName"),
                        authorAvatarUrl = obj.optCleanString("authorAvatarUrl"),
                        caption = obj.optRawString("caption"),
                        movieTitle = obj.optNullableString("movieTitle"),
                        posterUrl = obj.optNullableString("posterUrl"),
                        imdbId = obj.optNullableString("imdbId"),
                        roomCode = obj.optNullableString("roomCode"),
                        createdAtMs = obj.optLong("createdAtMs", 0L)
                    )
                )
            }
            momentsList.sortWith(compareByDescending<MomentPost> { it.createdAtMs }.thenByDescending { it.id })
            if (momentsList.size > MAX_MOMENTS) {
                momentsList.subList(MAX_MOMENTS, momentsList.size).clear()
            }
        } catch (_: Exception) {
        }
    }

    private fun persistFriendsLocked(accountId: String) {
        prefs.edit().putString(friendsKey(accountId), serializeFriendsLocked()).apply()
    }

    private fun persistMessagesLocked(accountId: String) {
        prefs.edit().putString(messagesKey(accountId), serializeMessagesLocked()).apply()
    }

    private fun persistUnreadLocked(accountId: String) {
        prefs.edit().putString(unreadKey(accountId), serializeUnreadLocked()).apply()
    }

    private fun persistMomentsLocked(accountId: String) {
        val arr = JSONArray()
        for (moment in momentsList) {
            arr.put(
                JSONObject().apply {
                    put("id", moment.id)
                    put("authorId", moment.authorId)
                    put("authorName", moment.authorName)
                    put("authorAvatarUrl", moment.authorAvatarUrl)
                    put("caption", moment.caption)
                    if (!moment.movieTitle.isNullOrBlank()) put("movieTitle", moment.movieTitle)
                    if (!moment.posterUrl.isNullOrBlank()) put("posterUrl", moment.posterUrl)
                    if (!moment.imdbId.isNullOrBlank()) put("imdbId", moment.imdbId)
                    if (!moment.roomCode.isNullOrBlank()) put("roomCode", moment.roomCode)
                    put("createdAtMs", moment.createdAtMs)
                }
            )
        }
        prefs.edit().putString(momentsKey(accountId), arr.toString()).apply()
    }

    private fun serializeFriendsLocked(): String {
        val arr = JSONArray()
        for (friend in friendsMap.values) {
            arr.put(
                JSONObject().apply {
                    put("id", friend.id)
                    put("friendCode", friend.friendCode)
                    put("displayName", friend.displayName)
                    put("initials", friend.initials)
                    put("avatarColor", friend.avatarColor)
                    put("avatarUrl", friend.avatarUrl)
                    put("bio", friend.bio)
                    put("roleBadge", friend.roleBadge)
                    put("addedAtMs", friend.addedAtMs)
                }
            )
        }
        return arr.toString()
    }

    private fun serializeMessagesLocked(): String {
        val root = JSONObject()
        for ((peerId, list) in messagesByPeer) {
            val arr = JSONArray()
            for (msg in list) {
                arr.put(
                    JSONObject().apply {
                        put("id", msg.id)
                        put("peerId", msg.peerId)
                        put("senderId", msg.senderId)
                        put("senderName", msg.senderName)
                        put("text", msg.text)
                        if (!msg.roomInviteCode.isNullOrBlank()) put("roomInviteCode", msg.roomInviteCode)
                        if (!msg.roomInviteName.isNullOrBlank()) put("roomInviteName", msg.roomInviteName)
                        if (!msg.stickerUrl.isNullOrBlank()) put("stickerUrl", msg.stickerUrl)
                        put("sentAtMs", msg.sentAtMs)
                        put("delivered", msg.delivered)
                    }
                )
            }
            root.put(peerId, arr)
        }
        return root.toString()
    }

    private fun serializeUnreadLocked(): String {
        val root = JSONObject()
        for ((peerId, count) in unreadByPeer) {
            if (count > 0) root.put(peerId, count)
        }
        return root.toString()
    }

    private fun friendsKey(accountId: String) = "friends_$accountId"
    private fun messagesKey(accountId: String) = "msgs_$accountId"
    private fun unreadKey(accountId: String) = "unread_$accountId"
    private fun momentsKey(accountId: String) = "moments_$accountId"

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
        private const val PREFS_NAME = "imagine_local_inbox_v1"
        private const val DEFAULT_AVATAR_COLOR = "from-[#1E293B] to-[#334155]"
        private const val MAX_MESSAGES_PER_PEER = 500
        private const val MAX_MOMENTS = 200
    }
}
