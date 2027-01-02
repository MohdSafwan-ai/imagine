package com.imagine.app.data

import android.content.Context
import android.net.Uri
import com.imagine.app.AppConfig
import com.imagine.app.model.CinemaSearchItem
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.FriendContact
import com.imagine.app.model.StorageVideoItem
import com.imagine.app.model.UserProfile
import com.imagine.app.model.UserSticker
import com.imagine.app.model.WatchRoomRecord
import com.imagine.app.model.computeInitials
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import okio.source
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.roundToInt

data class AuthResult(
    val profile: UserProfile? = null,
    val error: String? = null
)

data class RoomResult(
    val room: WatchRoomRecord? = null,
    val error: String? = null,
    val statusCode: Int = 200
)

data class LiveKitTokenResult(
    val token: String? = null,
    val url: String? = null,
    val error: String? = null
)

data class LiveKitSeatResult(
    val updated: Boolean = false,
    val token: String? = null,
    val url: String? = null,
    val error: String? = null
)

data class PhotoUploadResult(
    val imageUrl: String? = null,
    val error: String? = null
)

data class CloudUploadResult(
    val movieUrl: String? = null,
    val error: String? = null
)

data class FriendLookupResult(
    val friend: FriendContact? = null,
    val error: String? = null
)

class ApiClient(context: Context) {
    private val appContext = context.applicationContext
    private val cookieJar = PersistentCookieJar(appContext)
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private val http = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    // Separate client without session cookies for direct third-party CDN/Blob/S3 video PUTs
    private val storageHttp = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(300, TimeUnit.SECONDS)
        .build()

    private fun extractError(bodyText: String, fallback: String): String {
        return try {
            JSONObject(bodyText).optString("error").takeIf { it.isNotBlank() } ?: fallback
        } catch (_: Exception) {
            fallback
        }
    }

    private fun urlEncode(value: String): String {
        return URLEncoder.encode(value, "UTF-8").replace("+", "%20")
    }

    private fun optCleanString(obj: JSONObject, vararg keys: String): String {
        for (key in keys) {
            val value = obj.optString(key, "").trim()
            if (value.isNotEmpty() && value != "null") return value
        }
        return ""
    }

    suspend fun fetchSession(): AuthResult = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/auth/session")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Could not load session."))
                }
                val json = JSONObject(raw)
                val profile = UserProfile.fromJson(json.optJSONObject("profile"))
                AuthResult(profile = profile)
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Network unavailable.")
        }
    }

    suspend fun login(email: String, password: String): AuthResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("email", email.trim())
                put("password", password)
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/auth/login")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Sign in failed."))
                }
                val profile = UserProfile.fromJson(JSONObject(raw).optJSONObject("profile"))
                if (profile != null) {
                    AuthResult(profile = profile)
                } else {
                    AuthResult(error = "Unexpected login response.")
                }
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Network error while signing in.")
        }
    }

    suspend fun signup(email: String, password: String, displayName: String): AuthResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("email", email.trim())
                put("password", password)
                put("confirmPassword", password)
                put("displayName", displayName.trim())
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/auth/signup")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Account creation failed."))
                }
                val profile = UserProfile.fromJson(JSONObject(raw).optJSONObject("profile"))
                if (profile != null) {
                    AuthResult(profile = profile)
                } else {
                    AuthResult(error = "Unexpected signup response.")
                }
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Network error creating account.")
        }
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/auth/logout")
                .post("{}".toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().close()
        } catch (_: Exception) {
        } finally {
            cookieJar.clearAll()
        }
    }

    suspend fun saveProfileDetails(
        displayName: String,
        bio: String,
        favoritePlace: String
    ): AuthResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("displayName", displayName.trim())
                put("bio", bio.trim())
                put("favoritePlace", favoritePlace.trim())
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/profiles")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Could not save profile."))
                }
                val profile = UserProfile.fromJson(JSONObject(raw).optJSONObject("profile"))
                AuthResult(profile = profile, error = if (profile == null) "Invalid profile response." else null)
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Network error saving profile.")
        }
    }

    suspend fun uploadAvatar(
        bytes: ByteArray,
        mimeType: String,
        fileName: String
    ): AuthResult = withContext(Dispatchers.IO) {
        try {
            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart(
                    "file",
                    fileName,
                    bytes.toRequestBody(mimeType.toMediaType())
                )
                .build()
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/profiles/avatar")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Could not upload profile photo."))
                }
                val profile = UserProfile.fromJson(JSONObject(raw).optJSONObject("profile"))
                AuthResult(profile = profile, error = if (profile == null) "Profile photo saved without data." else null)
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Avatar upload failed.")
        }
    }

    suspend fun rotateFriendCode(): AuthResult = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/profiles/rotate-code")
                .post("{}".toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(error = extractError(raw, "Could not rotate friend code."))
                }
                val profile = UserProfile.fromJson(JSONObject(raw).optJSONObject("profile"))
                AuthResult(
                    profile = profile,
                    error = if (profile == null) "Invalid profile response." else null
                )
            }
        } catch (ex: Exception) {
            AuthResult(error = ex.localizedMessage ?: "Network error rotating friend code.")
        }
    }

    suspend fun lookupFriendByCode(code: String): FriendLookupResult = withContext(Dispatchers.IO) {
        val clean = code.trim().uppercase()
        if (clean.isEmpty()) {
            return@withContext FriendLookupResult(error = "Please enter a friend code.")
        }
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/profiles/lookup?code=${urlEncode(clean)}")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val fallback = when (resp.code) {
                        401 -> "Please sign in to look up friend codes."
                        404 -> "No member found with that friend code."
                        else -> "Could not look up friend code."
                    }
                    return@withContext FriendLookupResult(error = extractError(raw, fallback))
                }
                val friendObj = JSONObject(raw).optJSONObject("friend")
                    ?: return@withContext FriendLookupResult(error = "No member found with that friend code.")
                val id = optCleanString(friendObj, "id")
                if (id.isEmpty()) {
                    return@withContext FriendLookupResult(error = "Invalid member profile returned.")
                }
                val displayName = optCleanString(friendObj, "displayName", "display_name").ifBlank { "Member" }
                val friend = FriendContact(
                    id = id,
                    friendCode = optCleanString(friendObj, "friendCode", "friend_code").ifBlank { clean },
                    displayName = displayName,
                    initials = optCleanString(friendObj, "initials").ifBlank { computeInitials(displayName) },
                    avatarColor = optCleanString(friendObj, "avatarColor", "avatar_color")
                        .ifBlank { "from-[#1E293B] to-[#334155]" },
                    avatarUrl = optCleanString(friendObj, "avatarUrl", "avatar_url"),
                    bio = optCleanString(friendObj, "bio"),
                    roleBadge = optCleanString(friendObj, "roleBadge", "role_badge").ifBlank { "Member" }
                )
                FriendLookupResult(friend = friend)
            }
        } catch (ex: Exception) {
            FriendLookupResult(error = ex.localizedMessage ?: "Network error looking up friend code.")
        }
    }

    suspend fun createRoom(roomName: String, initialMovie: DemoMovie): RoomResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("roomName", roomName.trim())
                put("movieId", initialMovie.id)
                put("initialMovie", initialMovie.toJson())
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/rooms")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext RoomResult(
                        error = extractError(raw, "Could not create watch room."),
                        statusCode = resp.code
                    )
                }
                val room = WatchRoomRecord.fromJson(JSONObject(raw).optJSONObject("room"))
                RoomResult(
                    room = room,
                    error = if (room == null) "Invalid room response." else null,
                    statusCode = resp.code
                )
            }
        } catch (ex: Exception) {
            RoomResult(error = ex.localizedMessage ?: "Network error creating room.", statusCode = 500)
        }
    }

    suspend fun lookupRoom(roomCode: String): RoomResult = withContext(Dispatchers.IO) {
        val clean = roomCode.trim().uppercase()
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/rooms/${urlEncode(clean)}")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext RoomResult(
                        error = extractError(raw, "Watch room not found."),
                        statusCode = resp.code
                    )
                }
                val json = JSONObject(raw)
                val exists = json.optBoolean("exists", false)
                val room = WatchRoomRecord.fromJson(json.optJSONObject("room"))
                if (!exists || room == null) {
                    RoomResult(error = "Room not found or already ended.", statusCode = 404)
                } else {
                    RoomResult(room = room, statusCode = resp.code)
                }
            }
        } catch (ex: Exception) {
            RoomResult(error = ex.localizedMessage ?: "Network error checking room.", statusCode = 500)
        }
    }

    suspend fun endRoom(roomCode: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/rooms/${urlEncode(roomCode.trim().uppercase())}")
                .delete()
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun clearRoomMessages(roomCode: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/rooms/${urlEncode(roomCode.trim().uppercase())}/messages")
                .delete()
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun fetchLiveKitToken(
        roomCode: String,
        participantId: String,
        participantName: String,
        mode: String,
        seatIndex: Int?
    ): LiveKitTokenResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("roomCode", roomCode)
                put("participantId", participantId)
                put("participantName", participantName)
                put("mode", mode)
                if (seatIndex != null) put("seatIndex", seatIndex)
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/livekit/token")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext LiveKitTokenResult(
                        error = extractError(raw, "Voice server unavailable.")
                    )
                }
                val json = JSONObject(raw)
                LiveKitTokenResult(
                    token = json.optString("token", "").takeIf { it.isNotBlank() },
                    url = json.optString("url", "").takeIf { it.isNotBlank() },
                    error = json.optString("error", "").takeIf { it.isNotBlank() }
                )
            }
        } catch (ex: Exception) {
            LiveKitTokenResult(error = ex.localizedMessage ?: "Could not connect to voice server.")
        }
    }

    suspend fun updateLiveKitSeat(
        roomCode: String,
        participantId: String,
        participantName: String,
        mode: String,
        seatIndex: Int?
    ): LiveKitSeatResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("roomCode", roomCode)
                put("participantId", participantId)
                put("participantName", participantName)
                put("mode", mode)
                if (seatIndex != null) put("seatIndex", seatIndex)
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/livekit/seat")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext LiveKitSeatResult(
                        error = extractError(raw, "Could not update voice seat.")
                    )
                }
                val json = JSONObject(raw)
                LiveKitSeatResult(
                    updated = json.optBoolean("updated", false),
                    token = json.optString("token", "").takeIf { it.isNotBlank() },
                    url = json.optString("url", "").takeIf { it.isNotBlank() },
                    error = json.optString("error", "").takeIf { it.isNotBlank() }
                )
            }
        } catch (ex: Exception) {
            LiveKitSeatResult(error = ex.localizedMessage ?: "Seat update failed.")
        }
    }

    suspend fun fetchStickers(): List<UserSticker> = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/stickers")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) return@withContext emptyList()
                val arr = JSONObject(raw).optJSONArray("stickers") ?: return@withContext emptyList()
                val out = mutableListOf<UserSticker>()
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id", "").trim()
                    val imageUrl = obj.optString("imageUrl", "").trim()
                    if (id.isNotEmpty() && imageUrl.isNotEmpty()) {
                        out.add(
                            UserSticker(
                                id = id,
                                ownerId = obj.optString("ownerId", ""),
                                label = obj.optString("label", "Sticker"),
                                imageUrl = imageUrl
                            )
                        )
                    }
                }
                out
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun uploadSticker(
        bytes: ByteArray,
        mimeType: String,
        label: String
    ): UserSticker? = withContext(Dispatchers.IO) {
        try {
            val cleanName = label.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "sticker" }
            val ext = when {
                mimeType.contains("png") -> "png"
                mimeType.contains("webp") -> "webp"
                mimeType.contains("gif") -> "gif"
                else -> "jpg"
            }
            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("label", label.take(48).ifBlank { "Sticker" })
                .addFormDataPart(
                    "file",
                    "$cleanName.$ext",
                    bytes.toRequestBody(mimeType.toMediaType())
                )
                .build()
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/stickers/upload")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext null
                val stk = JSONObject(resp.body?.string().orEmpty()).optJSONObject("sticker") ?: return@withContext null
                UserSticker(
                    id = stk.optString("id", ""),
                    ownerId = stk.optString("ownerId", ""),
                    label = stk.optString("label", "Sticker"),
                    imageUrl = stk.optString("imageUrl", "")
                ).takeIf { it.id.isNotBlank() && it.imageUrl.isNotBlank() }
            }
        } catch (_: Exception) {
            null
        }
    }

    suspend fun deleteSticker(id: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply { put("id", id) }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/stickers")
                .delete(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun uploadChatPhoto(
        roomCode: String,
        bytes: ByteArray,
        mimeType: String,
        fileName: String
    ): PhotoUploadResult = withContext(Dispatchers.IO) {
        try {
            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("roomCode", roomCode)
                .addFormDataPart(
                    "file",
                    fileName,
                    bytes.toRequestBody(mimeType.toMediaType())
                )
                .build()
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/chat/upload-image")
                .post(body)
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext PhotoUploadResult(error = extractError(raw, "Photo upload failed."))
                }
                val url = JSONObject(raw).optString("imageUrl", "").takeIf { it.isNotBlank() }
                if (url != null) {
                    PhotoUploadResult(imageUrl = url)
                } else {
                    PhotoUploadResult(error = "Upload completed without an image URL.")
                }
            }
        } catch (ex: Exception) {
            PhotoUploadResult(error = ex.localizedMessage ?: "Photo upload error.")
        }
    }

    suspend fun fetchCloudVideos(): Pair<List<StorageVideoItem>, String?> = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/storage/list")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext emptyList<StorageVideoItem>() to extractError(raw, "Could not load cloud library.")
                }
                val json = JSONObject(raw)
                val provider = json.optString("provider", "").takeIf { it.isNotBlank() }
                val ttlDays = json.optDouble("ttlDays", 7.0)
                val arr = json.optJSONArray("items") ?: return@withContext emptyList<StorageVideoItem>() to provider
                val nowMs = System.currentTimeMillis()
                val out = mutableListOf<StorageVideoItem>()
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val key = obj.optString("key", "").trim()
                    val url = obj.optString("streamUrl", "").trim()
                    if (key.isEmpty() || url.isEmpty()) continue
                    val lastModMs = parseIsoMs(obj.optString("lastModified", ""))
                    val expiresMs = parseIsoMs(obj.optString("expiresAt", ""))
                    val ageDays = if (lastModMs > 0L) {
                        max(0.0, (nowMs - lastModMs) / 86_400_000.0)
                    } else 0.0
                    val expiresInDays = if (expiresMs > 0L) {
                        max(0.0, (expiresMs - nowMs) / 86_400_000.0)
                    } else ttlDays
                    out.add(
                        StorageVideoItem(
                            pathname = key,
                            title = obj.optString("title", key.substringAfterLast('/')),
                            url = url,
                            sizeBytes = obj.optLong("sizeBytes", 0L),
                            ageDays = ageDays,
                            expiresInDays = expiresInDays
                        )
                    )
                }
                out to provider
            }
        } catch (ex: Exception) {
            emptyList<StorageVideoItem>() to (ex.localizedMessage ?: "Network error")
        }
    }

    suspend fun deleteCloudVideo(pathname: String, streamUrl: String = ""): Boolean = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("key", pathname)
                if (streamUrl.isNotBlank()) put("streamUrl", streamUrl)
            }
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/storage/delete")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            http.newCall(req).execute().use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun uploadCloudVideo(
        context: Context,
        roomCode: String,
        uri: Uri,
        fileName: String,
        fileSize: Long,
        mimeType: String,
        onProgress: (Int) -> Unit
    ): CloudUploadResult = withContext(Dispatchers.IO) {
        try {
            val presignPayload = JSONObject().apply {
                put("roomCode", roomCode)
                put("fileName", fileName)
                put("contentType", mimeType)
                if (fileSize > 0L) put("fileSize", fileSize)
            }
            val presignReq = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/storage/presign-upload")
                .post(presignPayload.toString().toRequestBody(jsonMediaType))
                .build()

            val presignJson = http.newCall(presignReq).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext CloudUploadResult(
                        error = extractError(raw, "Could not start cloud upload.")
                    )
                }
                JSONObject(raw)
            }

            val uploadMode = presignJson.optString("uploadMode", "")
            val resolvedMime = presignJson.optString("contentType", mimeType)
                .takeIf { it.isNotBlank() } ?: "video/mp4"
            val totalBytes = if (fileSize > 0L) fileSize else -1L
            val progressBody = StreamingUriRequestBody(
                context = context.applicationContext,
                uri = uri,
                contentType = resolvedMime.toMediaType(),
                knownLength = totalBytes,
                onProgress = onProgress
            )

            when (uploadMode) {
                "vercel-blob" -> {
                    val key = presignJson.optString("key", "").trim()
                    val handleUploadPath = presignJson.optString("handleUploadUrl", "/api/storage/blob-upload")
                    val handleUrl = if (handleUploadPath.startsWith("http")) {
                        handleUploadPath
                    } else {
                        "${AppConfig.BASE_WEB_URL}$handleUploadPath"
                    }
                    val tokenReqJson = JSONObject().apply {
                        put("type", "blob.generate-client-token")
                        put(
                            "payload",
                            JSONObject().apply {
                                put("pathname", key)
                                put("clientPayload", JSONObject.NULL)
                                put("multipart", false)
                            }
                        )
                    }
                    val tokenReq = Request.Builder()
                        .url(handleUrl)
                        .post(tokenReqJson.toString().toRequestBody(jsonMediaType))
                        .build()
                    val clientToken = http.newCall(tokenReq).execute().use { resp ->
                        val raw = resp.body?.string().orEmpty()
                        if (!resp.isSuccessful) {
                            return@withContext CloudUploadResult(
                                error = extractError(raw, "Could not obtain cloud upload token.")
                            )
                        }
                        JSONObject(raw).optString("clientToken", "")
                    }
                    if (!clientToken.startsWith("vercel_blob_client_")) {
                        return@withContext CloudUploadResult(error = "Invalid cloud upload client token.")
                    }
                    val parts = clientToken.split("_")
                    val storeId = parts.getOrNull(3).orEmpty()
                    val blobReqId = "$storeId:${System.currentTimeMillis()}:${UUID.randomUUID().toString().take(8)}"

                    val putReq = Request.Builder()
                        .url("https://vercel.com/api/blob/?pathname=${urlEncode(key)}")
                        .put(progressBody)
                        .header("Authorization", "Bearer $clientToken")
                        .header("x-api-version", "13")
                        .header("x-vercel-blob-store-id", storeId)
                        .header("x-api-blob-request-id", blobReqId)
                        .header("x-api-blob-request-attempt", "0")
                        .header("x-vercel-blob-access", "public")
                        .header("x-content-type", resolvedMime)
                        .apply {
                            if (totalBytes > 0L) header("x-content-length", totalBytes.toString())
                        }
                        .build()

                    storageHttp.newCall(putReq).execute().use { resp ->
                        val raw = resp.body?.string().orEmpty()
                        if (!resp.isSuccessful) {
                            return@withContext CloudUploadResult(
                                error = extractError(raw, "Video upload failed (HTTP ${resp.code}).")
                            )
                        }
                        val streamUrl = JSONObject(raw).optString("url", "").trim()
                        if (streamUrl.isNotEmpty()) {
                            onProgress(100)
                            CloudUploadResult(movieUrl = streamUrl)
                        } else {
                            CloudUploadResult(error = "Upload finished without stream URL.")
                        }
                    }
                }

                "s3-presign" -> {
                    val uploadUrl = presignJson.optString("uploadUrl", "").trim()
                    val streamUrl = presignJson.optString("streamUrl", "").trim()
                    if (uploadUrl.isEmpty() || streamUrl.isEmpty()) {
                        return@withContext CloudUploadResult(error = "Missing bucket presigned URL.")
                    }
                    val putReq = Request.Builder()
                        .url(uploadUrl)
                        .put(progressBody)
                        .header("Content-Type", resolvedMime)
                        .build()
                    storageHttp.newCall(putReq).execute().use { resp ->
                        if (!resp.isSuccessful) {
                            return@withContext CloudUploadResult(
                                error = "Bucket upload failed (HTTP ${resp.code})."
                            )
                        }
                        onProgress(100)
                        CloudUploadResult(movieUrl = streamUrl)
                    }
                }

                else -> {
                    val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "video.mp4" }
                    val cleanRoom = roomCode.uppercase().replace(Regex("[^A-Z0-9_-]"), "")
                    val path = "rooms/$cleanRoom/${System.currentTimeMillis()}-$safeName"
                    val uploadUrl = "${AppConfig.SUPABASE_URL}/storage/v1/object/room-videos/$path"
                    val req = Request.Builder()
                        .url(uploadUrl)
                        .post(progressBody)
                        .header("apikey", AppConfig.SUPABASE_ANON_KEY)
                        .header("Authorization", "Bearer ${AppConfig.SUPABASE_ANON_KEY}")
                        .header("Content-Type", resolvedMime)
                        .header("x-upsert", "true")
                        .build()
                    storageHttp.newCall(req).execute().use { resp ->
                        val raw = resp.body?.string().orEmpty()
                        if (!resp.isSuccessful) {
                            return@withContext CloudUploadResult(
                                error = extractError(raw, "Video upload failed (HTTP ${resp.code}). Note: built-in storage limit is 50 MB.")
                            )
                        }
                        onProgress(100)
                        CloudUploadResult(
                            movieUrl = "${AppConfig.SUPABASE_URL}/storage/v1/object/public/room-videos/$path"
                        )
                    }
                }
            }
        } catch (ex: Exception) {
            CloudUploadResult(error = ex.localizedMessage ?: "Cloud upload interrupted.")
        }
    }

    private fun parseCinemaItems(rawJson: String): List<CinemaSearchItem> {
        val arr = JSONObject(rawJson).optJSONArray("items") ?: return emptyList()
        val out = mutableListOf<CinemaSearchItem>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val id = obj.optString("id", "").trim()
            val title = obj.optString("title", "").trim()
            val embedUrl = obj.optString("embedUrl", "").trim()
            if (id.isEmpty() || title.isEmpty()) continue
            out.add(
                CinemaSearchItem(
                    id = id,
                    tmdbId = obj.optString("tmdbId", "").takeIf { it.isNotBlank() && it != "null" },
                    imdbId = obj.optString("imdbId", "").takeIf { it.isNotBlank() && it != "null" },
                    title = title,
                    year = obj.opt("year")?.toString()?.takeIf { it.isNotBlank() && it != "null" } ?: "",
                    mediaType = obj.optString("mediaType", "movie"),
                    quality = obj.optString("quality", "").takeIf { it.isNotBlank() && it != "null" } ?: "",
                    poster = obj.optString("poster", "").takeIf { it.isNotBlank() && it != "null" },
                    embedUrl = embedUrl
                )
            )
        }
        return out
    }

    suspend fun searchCinema(query: String): List<CinemaSearchItem> = withContext(Dispatchers.IO) {
        val clean = query.trim()
        if (clean.isEmpty()) return@withContext emptyList()
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/vidsrc?mode=search&q=${urlEncode(clean)}")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext emptyList()
                parseCinemaItems(resp.body?.string().orEmpty())
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchTrendingCinema(): List<CinemaSearchItem> = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/vidsrc?mode=trending")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext emptyList()
                parseCinemaItems(resp.body?.string().orEmpty())
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun enrichCinemaTmdbId(mediaType: String, id: String): String? = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder()
                .url("${AppConfig.BASE_WEB_URL}/api/vidsrc?mode=info&type=${urlEncode(mediaType)}&id=${urlEncode(id)}")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext null
                JSONObject(resp.body?.string().orEmpty())
                    .optString("tmdbId", "")
                    .takeIf { it.isNotBlank() && it != "null" }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun parseIsoMs(iso: String): Long {
        if (iso.isBlank() || iso == "null") return 0L
        return try {
            Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            0L
        }
    }
}

private class StreamingUriRequestBody(
    private val context: Context,
    private val uri: Uri,
    private val contentType: MediaType,
    private val knownLength: Long,
    private val onProgress: (Int) -> Unit
) : RequestBody() {
    override fun contentType(): MediaType = contentType
    override fun contentLength(): Long = if (knownLength > 0L) knownLength else -1L

    override fun writeTo(sink: BufferedSink) {
        val stream = context.contentResolver.openInputStream(uri)
            ?: throw IOException("Cannot read selected video file.")
        stream.use { input ->
            input.source().use { source ->
                var totalRead = 0L
                val buffer = okio.Buffer()
                var lastPct = -1
                while (true) {
                    val read = source.read(buffer, 64L * 1024L)
                    if (read == -1L) break
                    sink.write(buffer, read)
                    totalRead += read
                    if (knownLength > 0L) {
                        val pct = ((totalRead.toDouble() / knownLength.toDouble()) * 100.0)
                            .roundToInt()
                            .coerceIn(0, 99)
                        if (pct != lastPct) {
                            lastPct = pct
                            onProgress(pct)
                        }
                    }
                }
            }
        }
    }
}
