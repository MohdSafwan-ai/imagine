package com.imagine.app.model

import org.json.JSONObject

enum class VideoSourceType(val wire: String) {
    CATALOG("catalog"),
    URL("url"),
    UPLOAD("upload"),
    LOCAL("local"),
    YOUTUBE("youtube"),
    VIDSRC("vidsrc");

    companion object {
        fun fromWire(value: String?): VideoSourceType {
            return entries.firstOrNull { it.wire.equals(value, ignoreCase = true) } ?: CATALOG
        }
    }
}

enum class CinemaProvider(val wire: String, val label: String) {
    CINESRC("cinesrc", "CineSrc"),
    EMBEDWAVE("embedwave", "Wave"),
    VIDSRC("vidsrc", "VidSrc");

    companion object {
        fun fromWire(value: String?): CinemaProvider {
            return entries.firstOrNull { it.wire.equals(value, ignoreCase = true) } ?: CINESRC
        }
    }
}

data class VidSrcMovieMeta(
    val mediaType: String = "movie",
    val id: String = "",
    val tmdbId: String? = null,
    val imdbId: String? = null,
    val provider: CinemaProvider? = null,
    val season: Int? = null,
    val episode: Int? = null
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("mediaType", mediaType)
        put("id", id)
        if (!tmdbId.isNullOrBlank()) put("tmdbId", tmdbId)
        if (!imdbId.isNullOrBlank()) put("imdbId", imdbId)
        if (provider != null) put("provider", provider.wire)
        if (season != null && season > 0) put("season", season)
        if (episode != null && episode > 0) put("episode", episode)
    }

    companion object {
        fun fromJson(obj: JSONObject?): VidSrcMovieMeta? {
            if (obj == null) return null
            val id = obj.optString("id", "").trim()
            if (id.isEmpty()) return null
            return VidSrcMovieMeta(
                mediaType = if (obj.optString("mediaType") == "tv") "tv" else "movie",
                id = id,
                tmdbId = obj.optString("tmdbId", "").takeIf { it.isNotBlank() },
                imdbId = obj.optString("imdbId", "").takeIf { it.isNotBlank() },
                provider = obj.optString("provider", "").takeIf { it.isNotBlank() }?.let { CinemaProvider.fromWire(it) },
                season = obj.optInt("season", 0).takeIf { it > 0 },
                episode = obj.optInt("episode", 0).takeIf { it > 0 }
            )
        }
    }
}

data class DemoMovie(
    val id: String,
    val title: String,
    val subtitle: String,
    val genre: String,
    val year: Int,
    val durationSeconds: Int,
    val posterGradient: String,
    val accentColor: String,
    val synopsis: String,
    val sourceType: VideoSourceType,
    val streamUrl: String,
    val youtubeId: String? = null,
    val vidsrcMeta: VidSrcMovieMeta? = null,
    val license: String? = null
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("title", title)
        put("subtitle", subtitle)
        put("genre", genre)
        put("year", year)
        put("durationSeconds", durationSeconds)
        put("posterGradient", posterGradient)
        put("accentColor", accentColor)
        put("synopsis", synopsis)
        put("sourceType", sourceType.wire)
        put("streamUrl", streamUrl)
        if (!youtubeId.isNullOrBlank()) put("youtubeId", youtubeId)
        if (vidsrcMeta != null) put("vidsrcMeta", vidsrcMeta.toJson())
        if (!license.isNullOrBlank()) put("license", license)
    }

    companion object {
        fun fromJson(obj: JSONObject?): DemoMovie? {
            if (obj == null) return null
            val id = obj.optString("id", "").trim()
            val title = obj.optString("title", "").trim()
            if (id.isEmpty() || title.isEmpty()) return null
            return DemoMovie(
                id = id,
                title = title,
                subtitle = obj.optString("subtitle", "WatchTogether Stream"),
                genre = obj.optString("genre", "Stream"),
                year = obj.optInt("year", 2026),
                durationSeconds = obj.optInt("durationSeconds", 0),
                posterGradient = obj.optString("posterGradient", "from-[#1E293B] via-[#0F172A] to-[#090B10]"),
                accentColor = obj.optString("accentColor", "#38BDF8"),
                synopsis = obj.optString("synopsis", ""),
                sourceType = VideoSourceType.fromWire(obj.optString("sourceType")),
                streamUrl = obj.optString("streamUrl", ""),
                youtubeId = obj.optString("youtubeId", "").takeIf { it.isNotBlank() },
                vidsrcMeta = VidSrcMovieMeta.fromJson(obj.optJSONObject("vidsrcMeta")),
                license = obj.optString("license", "").takeIf { it.isNotBlank() }
            )
        }
    }
}

object CatalogMovies {
    val ALL: List<DemoMovie> = listOf(
        DemoMovie(
            id = "big-buck-bunny",
            title = "Big Buck Bunny",
            subtitle = "Blender Open Movie • 720p MP4",
            genre = "Animation • CC BY 3.0",
            year = 2008,
            durationSeconds = 596,
            posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
            accentColor = "#38BDF8",
            synopsis = "A giant peaceful rabbit takes creative revenge on three bullying woodland rodents.",
            sourceType = VideoSourceType.CATALOG,
            streamUrl = "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4",
            license = "Creative Commons Attribution 3.0"
        ),
        DemoMovie(
            id = "sintel",
            title = "Sintel",
            subtitle = "Blender Open Movie • Stereo MP4",
            genre = "Fantasy • CC BY 3.0",
            year = 2010,
            durationSeconds = 888,
            posterGradient = "from-[#0F172A] via-[#111827] to-[#090B10]",
            accentColor = "#E2E8F0",
            synopsis = "A young wanderer searches across unforgiving lands to reunite with the baby dragon she raised.",
            sourceType = VideoSourceType.CATALOG,
            streamUrl = "https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4",
            license = "Creative Commons Attribution 3.0"
        ),
        DemoMovie(
            id = "tears-of-steel",
            title = "Tears of Steel",
            subtitle = "Blender Open Movie • 720p MP4",
            genre = "Sci-Fi • CC BY 3.0",
            year = 2012,
            durationSeconds = 734,
            posterGradient = "from-[#172554] via-[#0F172A] to-[#090B10]",
            accentColor = "#22C55E",
            synopsis = "In a future Amsterdam, a group of warriors and scientists stage a desperate stand to save the world.",
            sourceType = VideoSourceType.CATALOG,
            streamUrl = "https://archive.org/download/Tears-of-Steel/tears_of_steel_720p.mp4",
            license = "Creative Commons Attribution 3.0"
        )
    )
}

data class UserProfile(
    val id: String,
    val email: String = "",
    val username: String = "",
    val displayName: String,
    val initials: String,
    val avatarColor: String = "from-[#1E293B] to-[#334155]",
    val avatarUrl: String = "",
    val roleBadge: String = "Member",
    val bio: String = "",
    val favoritePlace: String = "",
    val friendCode: String = ""
) {
    companion object {
        fun fromJson(obj: JSONObject?): UserProfile? {
            if (obj == null) return null
            val id = obj.optString("id", "").trim()
            val displayName = obj.optString("displayName", obj.optString("display_name", "")).trim()
            if (id.isEmpty() || displayName.isEmpty()) return null
            val friendCode = obj.optString("friendCode", "").takeIf { it.isNotBlank() && it != "null" }
                ?: obj.optString("friend_code", "").takeIf { it.isNotBlank() && it != "null" }
                ?: ""
            return UserProfile(
                id = id,
                email = obj.optString("email", ""),
                username = obj.optString("username", ""),
                displayName = displayName,
                initials = obj.optString("initials", computeInitials(displayName)),
                avatarColor = obj.optString("avatarColor", obj.optString("avatar_color", "from-[#1E293B] to-[#334155]")),
                avatarUrl = obj.optString("avatarUrl", obj.optString("avatar_url", "")),
                roleBadge = obj.optString("roleBadge", obj.optString("role_badge", "Member")),
                bio = obj.optString("bio", ""),
                favoritePlace = obj.optString("favoritePlace", obj.optString("favorite_place", "")),
                friendCode = friendCode.trim()
            )
        }
    }
}

data class WatchRoomRecord(
    val roomCode: String,
    val roomName: String,
    val movieId: String,
    val hostId: String,
    val hostName: String,
    val isActive: Boolean
) {
    companion object {
        fun fromJson(obj: JSONObject?): WatchRoomRecord? {
            if (obj == null) return null
            val code = obj.optString("roomCode", obj.optString("room_code", "")).trim()
            if (code.isEmpty()) return null
            return WatchRoomRecord(
                roomCode = code,
                roomName = obj.optString("roomName", obj.optString("room_name", "Watch Room")),
                movieId = obj.optString("movieId", obj.optString("movie_id", "big-buck-bunny")),
                hostId = obj.optString("hostId", obj.optString("host_id", "")),
                hostName = obj.optString("hostName", obj.optString("host_name", "Host")),
                isActive = obj.optBoolean("isActive", obj.optBoolean("is_active", true))
            )
        }
    }
}

data class Participant(
    val id: String,
    val clientId: String = "",
    val name: String,
    val initials: String,
    val avatarColor: String,
    val avatarUrl: String? = null,
    val isHost: Boolean = false,
    val isSpeaking: Boolean = false,
    val isMuted: Boolean = true,
    val isInVoice: Boolean = false,
    val seatIndex: Int? = null,
    val isSelf: Boolean = false
)

data class ChatMessage(
    val id: String,
    val senderId: String,
    val senderName: String,
    val senderInitials: String,
    val avatarColor: String,
    val text: String,
    val stickerUrl: String? = null,
    val imageUrl: String? = null,
    val timestamp: String,
    val isHost: Boolean = false,
    val isSystem: Boolean = false
)

data class UserSticker(
    val id: String,
    val ownerId: String,
    val label: String,
    val imageUrl: String
)

data class BuiltInSticker(
    val id: String,
    val label: String,
    val emoji: String,
    val caption: String
) {
    val encodedSvgDataUri: String
        get() {
            val svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect x="8" y="8" width="164" height="164" rx="40" fill="#182436" stroke="#475569" stroke-width="4"/><text x="90" y="96" font-size="68" text-anchor="middle" dominant-baseline="central">$emoji</text><text x="90" y="148" font-family="sans-serif" font-size="16" font-weight="700" fill="#F8FAFC" text-anchor="middle">$caption</text></svg>"""
            return "data:image/svg+xml;utf8," + android.net.Uri.encode(svg)
        }
}

object BuiltInStickers {
    val LIST = listOf(
        BuiltInSticker("cinema-action", "Action", "🎬", "ACTION"),
        BuiltInSticker("voice-chill", "Chill Voice", "🎧", "CHILL"),
        BuiltInSticker("fire-scene", "Fire Scene", "🔥", "EPIC"),
        BuiltInSticker("cozy-theater", "Cozy Theater", "🌙", "OUR SKY"),
        BuiltInSticker("pure-love", "Kalpana", "🤍", "ALWAYS"),
        BuiltInSticker("cinema-popcorn", "Movie Time", "🍿", "PLAY"),
        BuiltInSticker("happy-hug", "Warm Hug", "🫂", "CLOSE"),
        BuiltInSticker("night-stars", "Quiet Night", "✨", "IMAGINÉ")
    )
}

data class FloatingReaction(
    val id: String,
    val emoji: String,
    val senderName: String
)

data class StorageVideoItem(
    val pathname: String,
    val title: String,
    val url: String,
    val sizeBytes: Long,
    val ageDays: Double,
    val expiresInDays: Double
)

data class CinemaSearchItem(
    val id: String,
    val tmdbId: String? = null,
    val imdbId: String? = null,
    val title: String,
    val year: String = "",
    val mediaType: String = "movie",
    val quality: String = "",
    val poster: String? = null,
    val embedUrl: String
)

data class ControllerInfo(
    val clientId: String,
    val id: String,
    val name: String,
    val assignedAt: Long
)

data class PlaybackSyncPayload(
    val senderId: String,
    val senderClientId: String,
    val action: String,
    val currentTime: Double,
    val isPlaying: Boolean,
    val movieId: String,
    val sentAt: Long
)

data class RoomStateSnapshot(
    val movie: DemoMovie,
    val isPlaying: Boolean,
    val currentTime: Double,
    val updatedBy: String,
    val updatedAtMs: Long,
    val fromHydration: Boolean
)

enum class VoiceConnectionStatus {
    IDLE, CONNECTING, CONNECTED, RECONNECTING, ERROR
}

fun computeInitials(name: String): String {
    val parts = name.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "WT"
    if (parts.size == 1) return parts[0].take(2).uppercase()
    return (parts.first().take(1) + parts.last().take(1)).uppercase()
}

fun extractYouTubeId(input: String): String? {
    val trimmed = input.trim()
    if (trimmed.matches(Regex("^[a-zA-Z0-9_-]{11}$"))) return trimmed
    return try {
        val uri = android.net.Uri.parse(trimmed)
        val host = (uri.host ?: "").lowercase()
        when {
            host.contains("youtu.be") -> uri.pathSegments.firstOrNull()?.take(11)
            host.contains("youtube.com") -> {
                uri.getQueryParameter("v")?.take(11)
                    ?: uri.pathSegments.let { segs ->
                        val idx = segs.indexOfFirst { it == "embed" || it == "shorts" || it == "live" }
                        if (idx >= 0 && idx + 1 < segs.size) segs[idx + 1].take(11) else null
                    }
            }
            else -> null
        }?.takeIf { it.matches(Regex("^[a-zA-Z0-9_-]{6,20}$")) }
    } catch (_: Exception) {
        null
    }
}

fun formatDuration(seconds: Int): String {
    val safe = seconds.coerceAtLeast(0)
    val hrs = safe / 3600
    val mins = (safe % 3600) / 60
    val secs = safe % 60
    return if (hrs > 0) {
        "%d:%02d:%02d".format(hrs, mins, secs)
    } else {
        "%d:%02d".format(mins, secs)
    }
}

fun buildCinemaEmbedUrl(
    provider: CinemaProvider,
    mediaType: String,
    id: String,
    tmdbId: String? = null,
    season: Int = 1,
    episode: Int = 1,
    startAt: Int = 0
): Pair<CinemaProvider, String> {
    val cleanId = id.trim()
    val numericTmdb = listOfNotNull(tmdbId, cleanId).firstOrNull { it.matches(Regex("^\\d{1,10}$")) }
    val resolvedProvider = if (provider == CinemaProvider.CINESRC && numericTmdb == null) CinemaProvider.VIDSRC else provider
    return when (resolvedProvider) {
        CinemaProvider.CINESRC -> {
            val path = if (mediaType == "tv") "tv/$numericTmdb?s=$season&e=$episode" else "movie/$numericTmdb"
            val sep = if (path.contains("?")) "&" else "?"
            val tParam = if (startAt >= 3) "&t=$startAt" else ""
            CinemaProvider.CINESRC to "https://cinesrc.st/embed/$path${sep}autoplay=true&continueprompt=false$tParam"
        }
        CinemaProvider.EMBEDWAVE -> {
            val targetId = numericTmdb ?: cleanId
            val path = if (mediaType == "tv") "tv/$targetId/$season/$episode" else "movie/$targetId"
            CinemaProvider.EMBEDWAVE to "https://embedwave.com/embed/$path"
        }
        CinemaProvider.VIDSRC -> {
            val path = if (mediaType == "tv") "tv/$cleanId/$season/$episode" else "movie/$cleanId"
            val tParam = if (startAt >= 3) "?startAt=$startAt" else ""
            CinemaProvider.VIDSRC to "https://vidsrc.sh/embed/$path$tParam"
        }
    }
}

fun CinemaSearchItem.toDemoMovie(
    preferredProvider: CinemaProvider = CinemaProvider.CINESRC,
    season: Int = 1,
    episode: Int = 1
): DemoMovie {
    val safeSeason = season.coerceAtLeast(1)
    val safeEpisode = episode.coerceAtLeast(1)
    val (resolvedProvider, url) = buildCinemaEmbedUrl(
        provider = preferredProvider,
        mediaType = mediaType,
        id = id,
        tmdbId = tmdbId,
        season = safeSeason,
        episode = safeEpisode
    )
    return DemoMovie(
        id = "vidsrc-$mediaType-$id-s$safeSeason-e$safeEpisode",
        title = if (mediaType == "tv") "$title S${safeSeason}E${safeEpisode}" else title,
        subtitle = listOfNotNull(
            resolvedProvider.label,
            year.takeIf { it.isNotBlank() },
            quality.takeIf { it.isNotBlank() }
        ).joinToString(" • "),
        genre = if (mediaType == "tv") "Series" else "Cinema",
        year = year.toIntOrNull() ?: 2026,
        durationSeconds = 0,
        posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
        accentColor = "#38BDF8",
        synopsis = "",
        sourceType = VideoSourceType.VIDSRC,
        streamUrl = url,
        vidsrcMeta = VidSrcMovieMeta(
            mediaType = mediaType,
            id = id,
            tmdbId = tmdbId,
            imdbId = imdbId,
            provider = resolvedProvider,
            season = if (mediaType == "tv") safeSeason else null,
            episode = if (mediaType == "tv") safeEpisode else null
        )
    )
}

data class FriendContact(
    val id: String,
    val friendCode: String,
    val displayName: String,
    val initials: String,
    val avatarColor: String = "from-[#1E293B] to-[#334155]",
    val avatarUrl: String = "",
    val bio: String = "",
    val roleBadge: String = "Member",
    val addedAtMs: Long = System.currentTimeMillis()
)

data class DirectMessageItem(
    val id: String,
    val peerId: String,
    val senderId: String,
    val senderName: String,
    val text: String,
    val roomInviteCode: String? = null,
    val roomInviteName: String? = null,
    val stickerUrl: String? = null,
    val sentAtMs: Long,
    val delivered: Boolean = true
)

data class InboxThreadSummary(
    val friend: FriendContact,
    val lastMessage: DirectMessageItem?,
    val unreadCount: Int
)

data class MomentPost(
    val id: String,
    val authorId: String,
    val authorName: String,
    val authorAvatarUrl: String,
    val caption: String,
    val movieTitle: String? = null,
    val posterUrl: String? = null,
    val imdbId: String? = null,
    val roomCode: String? = null,
    val createdAtMs: Long
)
