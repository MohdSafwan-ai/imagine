package com.imagine.app.ui.screens

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.imagine.app.AppConfig
import com.imagine.app.data.ApiClient
import com.imagine.app.data.MediaUploadHelper
import com.imagine.app.model.CatalogMovies
import com.imagine.app.model.ChatMessage
import com.imagine.app.model.CinemaProvider
import com.imagine.app.model.CinemaSearchItem
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.FloatingReaction
import com.imagine.app.model.StorageVideoItem
import com.imagine.app.model.UserProfile
import com.imagine.app.model.UserSticker
import com.imagine.app.model.VideoSourceType
import com.imagine.app.model.VidSrcMovieMeta
import com.imagine.app.model.WatchRoomRecord
import com.imagine.app.model.buildCinemaEmbedUrl
import com.imagine.app.model.computeInitials
import com.imagine.app.model.extractYouTubeId
import com.imagine.app.model.formatDuration
import com.imagine.app.realtime.SupabaseRoomSyncClient
import com.imagine.app.ui.components.ActionDockBar
import com.imagine.app.ui.components.ChatMessageBoxSection
import com.imagine.app.ui.components.ImagineLogoBadge
import com.imagine.app.ui.components.ImagineObsidianBackdrop
import com.imagine.app.ui.components.LiquidGlassCard
import com.imagine.app.ui.components.LiquidGlassPill
import com.imagine.app.ui.components.UserAvatarView
import com.imagine.app.ui.components.VideoStage
import com.imagine.app.ui.components.VoiceSeatsSection
import com.imagine.app.ui.theme.ImagineColors
import com.imagine.app.voice.LiveKitVoiceController
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WatchRoomScreen(
    api: ApiClient,
    room: WatchRoomRecord,
    initialMovie: DemoMovie,
    isOriginalHost: Boolean,
    profile: UserProfile?,
    isInPipMode: Boolean,
    onOpenSignIn: () -> Unit,
    onEnterPip: () -> Unit,
    onExitRoom: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val config = LocalConfiguration.current
    val isTablet = config.screenWidthDp >= 600

    val guestId = remember(room.roomCode) { "guest-${UUID.randomUUID().toString().take(8)}" }
    val selfId = profile?.id?.takeIf { it.isNotBlank() } ?: guestId
    val selfName = profile?.displayName?.takeIf { it.isNotBlank() } ?: if (isOriginalHost) room.hostName else "Guest"
    val selfInitials = profile?.initials?.takeIf { it.isNotBlank() } ?: computeInitials(selfName)
    val selfAvatarColor = profile?.avatarColor ?: "from-[#1E293B] to-[#334155]"
    val selfAvatarUrl = profile?.avatarUrl ?: ""

    var currentMovie by remember(room.roomCode) { mutableStateOf(initialMovie) }
    var isPlaying by remember(room.roomCode) { mutableStateOf(false) }
    var currentPosSeconds by remember(room.roomCode) { mutableDoubleStateOf(0.0) }
    var seekTargetSeconds by remember(room.roomCode) { mutableDoubleStateOf(0.0) }
    var seekSequence by remember(room.roomCode) { mutableIntStateOf(0) }
    var volume by remember { mutableIntStateOf(85) }
    var isVideoMuted by remember { mutableStateOf(false) }
    var isFullscreen by remember { mutableStateOf(false) }
    var compactSeats by remember { mutableStateOf(false) }

    var isSeated by remember(room.roomCode) { mutableStateOf(false) }
    var seatIndex by remember(room.roomCode) { mutableStateOf<Int?>(null) }
    var listenerHint by remember { mutableStateOf<String?>(null) }
    var pendingSeatToClaim by remember { mutableStateOf<Int?>(null) }

    var pendingPhotoUri by remember { mutableStateOf<Uri?>(null) }
    var uploadingPhoto by remember { mutableStateOf(false) }
    var stickers by remember { mutableStateOf<List<UserSticker>>(emptyList()) }
    var stickersLoading by remember { mutableStateOf(false) }

    var sourcesOpen by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var inviteOpen by remember { mutableStateOf(false) }
    var leaveDialogOpen by remember { mutableStateOf(false) }

    val messages = remember(room.roomCode) { mutableStateListOf<ChatMessage>() }
    val reactions = remember(room.roomCode) { mutableStateListOf<FloatingReaction>() }
    var lastMessageTimestamp by remember { mutableLongStateOf(0L) }

    val voiceController = remember(room.roomCode) {
        LiveKitVoiceController(context.applicationContext, api, scope)
    }
    val voiceStatus by voiceController.status.collectAsState()
    val isMicMuted by voiceController.isMuted.collectAsState()
    val speakingIds by voiceController.speakingIds.collectAsState()
    val voiceError by voiceController.errorMessage.collectAsState()
    val noiseSuppression by voiceController.noiseSuppression.collectAsState()

    val syncClient = remember(room.roomCode) {
        SupabaseRoomSyncClient(
            roomCode = room.roomCode,
            scope = scope,
            onRemotePlayback = { payload ->
                if (payload.action == "heartbeat" && !payload.isPlaying) return@SupabaseRoomSyncClient
                val drift = kotlin.math.abs(currentPosSeconds - payload.currentTime)
                isPlaying = payload.isPlaying
                if (payload.action == "seek" || drift > 1.8) {
                    seekTargetSeconds = payload.currentTime
                    seekSequence += 1
                }
            },
            onRemoteMovie = { movie ->
                if (movie.sourceType != VideoSourceType.LOCAL) {
                    currentMovie = movie
                    isPlaying = false
                    seekTargetSeconds = 0.0
                    seekSequence += 1
                } else {
                    currentMovie = currentMovie.copy(
                        id = movie.id,
                        title = movie.title,
                        subtitle = movie.subtitle,
                        sourceType = VideoSourceType.LOCAL,
                        streamUrl = if (currentMovie.id == movie.id) currentMovie.streamUrl else ""
                    )
                }
            },
            onRemoteRoomState = { snap ->
                if (snap.movie.sourceType != VideoSourceType.LOCAL) {
                    currentMovie = snap.movie
                }
                isPlaying = snap.isPlaying
                seekTargetSeconds = snap.currentTime
                seekSequence += 1
            },
            onRemoteChat = { msg ->
                if (messages.none { it.id == msg.id }) {
                    messages.add(msg)
                }
            },
            onMessagesHydrated = { history ->
                if (history.isNotEmpty()) {
                    messages.clear()
                    messages.addAll(history)
                }
            },
            onRemoteReaction = { reaction ->
                if (reactions.none { it.id == reaction.id }) {
                    reactions.add(reaction)
                    scope.launch {
                        delay(2800)
                        reactions.removeAll { it.id == reaction.id }
                    }
                }
            },
            onRemoteClearChat = {
                messages.clear()
            },
            onRemoteRoomEnded = {
                Toast.makeText(context, "The host ended this watch room.", Toast.LENGTH_LONG).show()
                onExitRoom()
            },
            onClearChatServerApi = {
                api.clearRoomMessages(room.roomCode)
            }
        )
    }

    val isSynced by syncClient.isConnected.collectAsState()
    val remotePeers by syncClient.remotePeers.collectAsState()
    val activeController by syncClient.controller.collectAsState()
    val participants = remember(remotePeers, speakingIds, isSeated, isMicMuted, seatIndex, selfId, selfName, selfAvatarUrl) {
        syncClient.buildMergedParticipants(speakingIds)
    }
    val isController = syncClient.isSelfController() || (activeController == null && isOriginalHost)

    // Launchers
    val notifPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    val micPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val pendingSeat = pendingSeatToClaim
        pendingSeatToClaim = null
        if (granted && pendingSeat != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            scope.launch {
                val ok = voiceController.claimSeat(pendingSeat)
                if (ok) {
                    isSeated = true
                    seatIndex = pendingSeat
                    listenerHint = null
                }
            }
        } else if (!granted) {
            Toast.makeText(context, "Microphone permission is needed to take a voice seat.", Toast.LENGTH_SHORT).show()
        }
    }

    val photoPickerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            pendingPhotoUri = uri
        }
    }

    val stickerUploadLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val prepared = MediaUploadHelper.prepareImageBytes(context, uri, maxDimension = 512, roundedSticker = true)
            if (prepared == null) {
                Toast.makeText(context, "Could not prepare sticker image.", Toast.LENGTH_SHORT).show()
                return@launch
            }
            val uploaded = api.uploadSticker(prepared.bytes, prepared.mimeType, prepared.fileName.substringBeforeLast('.'))
            if (uploaded != null) {
                stickers = listOf(uploaded) + stickers
                Toast.makeText(context, "Sticker saved to your vault!", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(context, "Could not save sticker right now.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    // Lifecycle setup & teardown
    DisposableEffect(room.roomCode) {
        syncClient.start(
            identityId = selfId,
            name = selfName,
            initials = selfInitials,
            avatarColor = selfAvatarColor,
            avatarUrl = selfAvatarUrl,
            isOriginalHost = isOriginalHost,
            movie = initialMovie
        )
        voiceController.joinAsListener(
            roomCode = room.roomCode,
            roomName = room.roomName,
            participantId = selfId,
            participantName = selfName
        )
        onDispose {
            voiceController.release()
            syncClient.close()
        }
    }

    LaunchedEffect(selfId, selfName, selfAvatarUrl, isSeated, isMicMuted, seatIndex, currentMovie) {
        syncClient.updateSelf(
            identityId = selfId,
            name = selfName,
            initials = selfInitials,
            avatarColor = selfAvatarColor,
            avatarUrl = selfAvatarUrl,
            isInVoice = isSeated,
            isMuted = if (isSeated) isMicMuted else true,
            seatIndex = seatIndex,
            movie = currentMovie
        )
    }

    LaunchedEffect(profile?.id) {
        if (profile != null && profile.id.startsWith("acct_")) {
            stickersLoading = true
            stickers = api.fetchStickers()
            stickersLoading = false
        } else {
            stickers = emptyList()
        }
    }

    // Controller playback heartbeat every 4s
    LaunchedEffect(isController, isPlaying, currentMovie.id) {
        while (isController && isPlaying) {
            delay(4000)
            syncClient.broadcastPlayback("heartbeat", currentPosSeconds, true, currentMovie)
        }
    }

    BackHandler {
        if (isFullscreen) {
            isFullscreen = false
        } else {
            leaveDialogOpen = true
        }
    }

    val handleJoinSeat: (Int) -> Unit = { targetSeat ->
        if (!voiceController.hasMicPermission()) {
            pendingSeatToClaim = targetSeat
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            scope.launch {
                val ok = voiceController.claimSeat(targetSeat)
                if (ok) {
                    isSeated = true
                    seatIndex = targetSeat
                    listenerHint = null
                }
            }
        }
    }

    val handleMicAction: () -> Unit = {
        if (!isSeated) {
            listenerHint = "Tap any '+' seat above first to take the mic and speak."
        } else {
            scope.launch {
                voiceController.toggleMute()
            }
        }
    }

    val handlePlaybackChange: (Boolean) -> Unit = { nextPlay ->
        if (isController) {
            syncClient.markLocalControl()
            isPlaying = nextPlay
            syncClient.broadcastPlayback(
                action = if (nextPlay) "play" else "pause",
                currentTime = currentPosSeconds,
                isPlaying = nextPlay,
                movie = currentMovie
            )
        }
    }

    val handleSeek: (Double) -> Unit = { nextSec ->
        if (isController) {
            val safe = nextSec.coerceAtLeast(0.0)
            syncClient.markLocalControl()
            currentPosSeconds = safe
            seekTargetSeconds = safe
            seekSequence += 1
            syncClient.broadcastPlayback(
                action = "seek",
                currentTime = safe,
                isPlaying = isPlaying,
                movie = currentMovie
            )
        }
    }

    val handleMovieChange: (DemoMovie) -> Unit = { movie ->
        val isLocalSync = movie.sourceType == VideoSourceType.LOCAL
        if (isController || isLocalSync) {
            currentMovie = movie
            isPlaying = false
            currentPosSeconds = 0.0
            seekTargetSeconds = 0.0
            seekSequence += 1
            if (isController) {
                syncClient.broadcastMovie(movie)
            }
        }
    }

    val sendChat: (String, Boolean) -> Unit = { captionOrText, saveSticker ->
        val photoUri = pendingPhotoUri
        val ts = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        if (photoUri != null) {
            scope.launch {
                uploadingPhoto = true
                val prepared = MediaUploadHelper.prepareImageBytes(context, photoUri, maxDimension = 1440, roundedSticker = false)
                if (prepared == null) {
                    uploadingPhoto = false
                    Toast.makeText(context, "Could not read selected gallery photo.", Toast.LENGTH_SHORT).show()
                    return@launch
                }
                val up = api.uploadChatPhoto(room.roomCode, prepared.bytes, prepared.mimeType, prepared.fileName)
                if (up.imageUrl == null) {
                    uploadingPhoto = false
                    Toast.makeText(context, up.error ?: "Photo upload failed.", Toast.LENGTH_SHORT).show()
                    return@launch
                }
                val msg = ChatMessage(
                    id = "msg-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(5)}",
                    senderId = selfId,
                    senderName = selfName,
                    senderInitials = selfInitials,
                    avatarColor = selfAvatarColor,
                    text = captionOrText.trim().ifBlank { AppConfig.PHOTO_FALLBACK_TEXT },
                    imageUrl = up.imageUrl,
                    timestamp = ts,
                    isHost = isOriginalHost
                )
                messages.add(msg)
                syncClient.broadcastChat(msg)
                if (saveSticker && profile != null && profile.id.startsWith("acct_")) {
                    val stkPrep = MediaUploadHelper.prepareImageBytes(context, photoUri, maxDimension = 512, roundedSticker = true)
                    if (stkPrep != null) {
                        val added = api.uploadSticker(stkPrep.bytes, stkPrep.mimeType, captionOrText.take(24).ifBlank { "Memory" })
                        if (added != null) stickers = listOf(added) + stickers
                    }
                }
                pendingPhotoUri = null
                uploadingPhoto = false
            }
        } else if (captionOrText.isNotBlank()) {
            val now = System.currentTimeMillis()
            if (now - lastMessageTimestamp >= 250L) {
                lastMessageTimestamp = now
                val msg = ChatMessage(
                    id = "msg-$now-${UUID.randomUUID().toString().take(5)}",
                    senderId = selfId,
                    senderName = selfName,
                    senderInitials = selfInitials,
                    avatarColor = selfAvatarColor,
                    text = captionOrText.trim(),
                    timestamp = ts,
                    isHost = isOriginalHost
                )
                messages.add(msg)
                syncClient.broadcastChat(msg)
            }
        }
    }

    if (isInPipMode) {
        Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
            VideoStage(
                movie = currentMovie,
                isPlaying = isPlaying,
                seekTimeSeconds = seekTargetSeconds,
                seekSequence = seekSequence,
                volume = volume,
                isMuted = isVideoMuted,
                isController = isController,
                controllerName = activeController?.name,
                isSyncedRealtime = isSynced,
                isFullscreen = true,
                onPlaybackChange = handlePlaybackChange,
                onSeek = handleSeek,
                onTimeReport = { currentPosSeconds = it },
                onDurationReport = { dur ->
                    if (currentMovie.durationSeconds <= 0 && dur > 0) {
                        currentMovie = currentMovie.copy(durationSeconds = dur)
                    }
                },
                onToggleMute = { isVideoMuted = !isVideoMuted },
                onVolumeChange = { volume = it; if (it > 0) isVideoMuted = false },
                onSwitchCinemaProvider = { provider ->
                    val meta = currentMovie.vidsrcMeta ?: return@VideoStage
                    val (resolved, url) = buildCinemaEmbedUrl(
                        provider = provider,
                        mediaType = meta.mediaType,
                        id = meta.id,
                        tmdbId = meta.tmdbId,
                        season = meta.season ?: 1,
                        episode = meta.episode ?: 1
                    )
                    handleMovieChange(
                        currentMovie.copy(
                            streamUrl = url,
                            vidsrcMeta = meta.copy(provider = resolved)
                        )
                    )
                },
                onOpenSources = {},
                onOpenAdmin = {},
                onToggleFullscreen = {},
                onEnterPip = {},
                modifier = Modifier.fillMaxSize()
            )
        }
        return
    }

    if (isFullscreen) {
        Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
            VideoStage(
                movie = currentMovie,
                isPlaying = isPlaying,
                seekTimeSeconds = seekTargetSeconds,
                seekSequence = seekSequence,
                volume = volume,
                isMuted = isVideoMuted,
                isController = isController,
                controllerName = activeController?.name,
                isSyncedRealtime = isSynced,
                isFullscreen = true,
                onPlaybackChange = handlePlaybackChange,
                onSeek = handleSeek,
                onTimeReport = { currentPosSeconds = it },
                onDurationReport = { dur ->
                    if (currentMovie.durationSeconds <= 0 && dur > 0) {
                        currentMovie = currentMovie.copy(durationSeconds = dur)
                    }
                },
                onToggleMute = { isVideoMuted = !isVideoMuted },
                onVolumeChange = { volume = it; if (it > 0) isVideoMuted = false },
                onSwitchCinemaProvider = { provider ->
                    val meta = currentMovie.vidsrcMeta ?: return@VideoStage
                    val (resolved, url) = buildCinemaEmbedUrl(
                        provider = provider,
                        mediaType = meta.mediaType,
                        id = meta.id,
                        tmdbId = meta.tmdbId,
                        season = meta.season ?: 1,
                        episode = meta.episode ?: 1
                    )
                    handleMovieChange(
                        currentMovie.copy(
                            streamUrl = url,
                            vidsrcMeta = meta.copy(provider = resolved)
                        )
                    )
                },
                onOpenSources = { sourcesOpen = true },
                onOpenAdmin = { menuOpen = true },
                onToggleFullscreen = { isFullscreen = false },
                onEnterPip = onEnterPip,
                modifier = Modifier.fillMaxSize()
            )
        }
    } else {
        Box(modifier = Modifier.fillMaxSize()) {
            ImagineObsidianBackdrop()

            Column(modifier = Modifier.fillMaxSize()) {
                // Top Header Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        LiquidGlassPill(
                            onClick = { leaveDialogOpen = true },
                            contentPadding = PaddingValues(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Leave room",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        ImagineLogoBadge(size = 28.dp)
                        Column {
                            Text(
                                text = room.roomName,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Text(
                                    text = "${room.roomCode} • ${participants.size} online",
                                    fontSize = 10.sp,
                                    color = ImagineColors.TextSecondary,
                                    fontFamily = FontFamily.Monospace
                                )
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(if (isSynced) ImagineColors.LiveEmerald else ImagineColors.AmberGold)
                                )
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        LiquidGlassPill(
                            onClick = { inviteOpen = true },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.PersonAdd,
                                contentDescription = "Invite friends",
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(14.dp)
                            )
                            Text("Invite", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }

                        UserAvatarView(
                            avatarUrl = selfAvatarUrl.takeIf { it.isNotBlank() },
                            initials = selfInitials,
                            size = 32.dp,
                            fontSizeSp = 11,
                            modifier = Modifier.clickable {
                                if (profile == null || !profile.id.startsWith("acct_")) {
                                    onOpenSignIn()
                                } else {
                                    menuOpen = true
                                }
                            }
                        )

                        LiquidGlassPill(
                            onClick = { menuOpen = true },
                            contentPadding = PaddingValues(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.MoreHoriz,
                                contentDescription = "Room options",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }

                // Body Area: Tablet Side-by-Side vs Phone Vertical Stack
                if (isTablet) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1.45f)
                                .fillMaxHeight(),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            VideoStage(
                                movie = currentMovie,
                                isPlaying = isPlaying,
                                seekTimeSeconds = seekTargetSeconds,
                                seekSequence = seekSequence,
                                volume = volume,
                                isMuted = isVideoMuted,
                                isController = isController,
                                controllerName = activeController?.name,
                                isSyncedRealtime = isSynced,
                                isFullscreen = false,
                                onPlaybackChange = handlePlaybackChange,
                                onSeek = handleSeek,
                                onTimeReport = { currentPosSeconds = it },
                                onDurationReport = { dur ->
                                    if (currentMovie.durationSeconds <= 0 && dur > 0) {
                                        currentMovie = currentMovie.copy(durationSeconds = dur)
                                    }
                                },
                                onToggleMute = { isVideoMuted = !isVideoMuted },
                                onVolumeChange = { volume = it; if (it > 0) isVideoMuted = false },
                                onSwitchCinemaProvider = { provider ->
                                    val meta = currentMovie.vidsrcMeta ?: return@VideoStage
                                    val (resolved, url) = buildCinemaEmbedUrl(
                                        provider = provider,
                                        mediaType = meta.mediaType,
                                        id = meta.id,
                                        tmdbId = meta.tmdbId,
                                        season = meta.season ?: 1,
                                        episode = meta.episode ?: 1
                                    )
                                    handleMovieChange(
                                        currentMovie.copy(
                                            streamUrl = url,
                                            vidsrcMeta = meta.copy(provider = resolved)
                                        )
                                    )
                                },
                                onOpenSources = { sourcesOpen = true },
                                onOpenAdmin = { menuOpen = true },
                                onToggleFullscreen = { isFullscreen = true },
                                onEnterPip = onEnterPip
                            )

                            VoiceSeatsSection(
                                participants = participants,
                                voiceStatus = voiceStatus,
                                voiceError = voiceError,
                                isSeated = isSeated,
                                isMuted = isMicMuted,
                                listenerHint = listenerHint,
                                compact = compactSeats,
                                onToggleCompact = { compactSeats = !compactSeats },
                                onJoinSeat = handleJoinSeat,
                                onToggleMute = handleMicAction,
                                onStepDown = {
                                    voiceController.stepDownToListener()
                                    isSeated = false
                                    seatIndex = null
                                },
                                onReconnect = { voiceController.reconnect() },
                                onDismissError = { voiceController.dismissError() }
                            )
                        }

                        ChatMessageBoxSection(
                            roomName = room.roomName,
                            messages = messages,
                            reactions = reactions,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                        )
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        VideoStage(
                            movie = currentMovie,
                            isPlaying = isPlaying,
                            seekTimeSeconds = seekTargetSeconds,
                            seekSequence = seekSequence,
                            volume = volume,
                            isMuted = isVideoMuted,
                            isController = isController,
                            controllerName = activeController?.name,
                            isSyncedRealtime = isSynced,
                            isFullscreen = false,
                            onPlaybackChange = handlePlaybackChange,
                            onSeek = handleSeek,
                            onTimeReport = { currentPosSeconds = it },
                            onDurationReport = { dur ->
                                if (currentMovie.durationSeconds <= 0 && dur > 0) {
                                    currentMovie = currentMovie.copy(durationSeconds = dur)
                                }
                            },
                            onToggleMute = { isVideoMuted = !isVideoMuted },
                            onVolumeChange = { volume = it; if (it > 0) isVideoMuted = false },
                            onSwitchCinemaProvider = { provider ->
                                val meta = currentMovie.vidsrcMeta ?: return@VideoStage
                                val (resolved, url) = buildCinemaEmbedUrl(
                                    provider = provider,
                                    mediaType = meta.mediaType,
                                    id = meta.id,
                                    tmdbId = meta.tmdbId,
                                    season = meta.season ?: 1,
                                    episode = meta.episode ?: 1
                                )
                                handleMovieChange(
                                    currentMovie.copy(
                                        streamUrl = url,
                                        vidsrcMeta = meta.copy(provider = resolved)
                                    )
                                )
                            },
                            onOpenSources = { sourcesOpen = true },
                            onOpenAdmin = { menuOpen = true },
                            onToggleFullscreen = { isFullscreen = true },
                            onEnterPip = onEnterPip
                        )

                        VoiceSeatsSection(
                            participants = participants,
                            voiceStatus = voiceStatus,
                            voiceError = voiceError,
                            isSeated = isSeated,
                            isMuted = isMicMuted,
                            listenerHint = listenerHint,
                            compact = compactSeats,
                            onToggleCompact = { compactSeats = !compactSeats },
                            onJoinSeat = handleJoinSeat,
                            onToggleMute = handleMicAction,
                            onStepDown = {
                                voiceController.stepDownToListener()
                                isSeated = false
                                seatIndex = null
                            },
                            onReconnect = { voiceController.reconnect() },
                            onDismissError = { voiceController.dismissError() }
                        )

                        ChatMessageBoxSection(
                            roomName = room.roomName,
                            messages = messages,
                            reactions = reactions,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth()
                        )
                    }
                }

                ActionDockBar(
                    profile = profile,
                    isVideoMuted = isVideoMuted,
                    voiceStatus = voiceStatus,
                    isSeated = isSeated,
                    isMicMuted = isMicMuted,
                    isController = isController,
                    pendingPhotoUri = pendingPhotoUri,
                    uploadingPhoto = uploadingPhoto,
                    stickers = stickers,
                    stickersLoading = stickersLoading,
                    onPickPhoto = {
                        photoPickerLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                    },
                    onClearPendingPhoto = { pendingPhotoUri = null },
                    onSendTextOrPhoto = sendChat,
                    onSendSticker = { stickerUrl, label ->
                        val ts = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
                        val msg = ChatMessage(
                            id = "msg-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(5)}",
                            senderId = selfId,
                            senderName = selfName,
                            senderInitials = selfInitials,
                            avatarColor = selfAvatarColor,
                            text = label,
                            stickerUrl = stickerUrl,
                            timestamp = ts,
                            isHost = isOriginalHost
                        )
                        messages.add(msg)
                        syncClient.broadcastChat(msg)
                    },
                    onSendReaction = { emoji ->
                        val reaction = FloatingReaction(
                            id = "react-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(4)}",
                            emoji = emoji,
                            senderName = selfName
                        )
                        reactions.add(reaction)
                        syncClient.broadcastReaction(reaction)
                        scope.launch {
                            delay(2800)
                            reactions.removeAll { it.id == reaction.id }
                        }
                    },
                    onPickNewStickerFromGallery = {
                        stickerUploadLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                    },
                    onDeleteSticker = { stickerId ->
                        scope.launch {
                            if (api.deleteSticker(stickerId)) {
                                stickers = stickers.filterNot { it.id == stickerId }
                            }
                        }
                    },
                    onToggleVideoMute = { isVideoMuted = !isVideoMuted },
                    onMicAction = handleMicAction,
                    onOpenSourcesOrAdmin = { sourcesOpen = true },
                    onOpenRoomMenu = { menuOpen = true },
                    onOpenSignIn = onOpenSignIn
                )
            }
        }
    }

    if (sourcesOpen) {
        MediaSourcesSheet(
            api = api,
            roomCode = room.roomCode,
            currentMovie = currentMovie,
            isController = isController,
            isSignedIn = profile != null && profile.id.startsWith("acct_"),
            onDismiss = { sourcesOpen = false },
            onSelectMovie = { movie ->
                handleMovieChange(movie)
                sourcesOpen = false
            },
            onOpenSignIn = {
                sourcesOpen = false
                onOpenSignIn()
            }
        )
    }

    if (menuOpen) {
        RoomMenuSheet(
            room = room,
            currentMovie = currentMovie,
            currentPosSeconds = currentPosSeconds,
            isPlaying = isPlaying,
            isOriginalHost = isOriginalHost,
            isController = isController,
            activeControllerName = activeController?.name,
            participants = participants,
            noiseSuppression = noiseSuppression,
            onDismiss = { menuOpen = false },
            onTogglePlay = { handlePlaybackChange(!isPlaying) },
            onSeekDelta = { delta -> handleSeek((currentPosSeconds + delta).coerceAtLeast(0.0)) },
            onOpenSources = {
                menuOpen = false
                sourcesOpen = true
            },
            onEnterPip = {
                menuOpen = false
                onEnterPip()
            },
            onClaimControl = { syncClient.claimController() },
            onAssignControl = { p -> syncClient.assignController(p.id, p.name, p.clientId) },
            onToggleNoiseSuppression = { voiceController.setNoiseSuppression(it) },
            onClearChat = {
                messages.clear()
                syncClient.broadcastClearChat()
                Toast.makeText(context, "Room chat cleared.", Toast.LENGTH_SHORT).show()
            },
            onEndRoom = {
                scope.launch {
                    val ok = api.endRoom(room.roomCode)
                    if (ok) {
                        syncClient.broadcastRoomEnded()
                        menuOpen = false
                        onExitRoom()
                    } else {
                        Toast.makeText(context, "Only the signed-in host can end this room.", Toast.LENGTH_SHORT).show()
                    }
                }
            },
            onLeaveRoom = {
                menuOpen = false
                onExitRoom()
            }
        )
    }

    if (inviteOpen) {
        InviteSheet(
            room = room,
            onDismiss = { inviteOpen = false }
        )
    }

    if (leaveDialogOpen) {
        AlertDialog(
            onDismissRequest = { leaveDialogOpen = false },
            containerColor = Color(0xFF0E1525),
            titleContentColor = Color.White,
            textContentColor = ImagineColors.TextSecondary,
            title = { Text("Leave ${room.roomName}?") },
            text = { Text("Your voice seat and playback sync will disconnect cleanly. You can rejoin with code ${room.roomCode} anytime.") },
            confirmButton = {
                Button(
                    onClick = {
                        leaveDialogOpen = false
                        onExitRoom()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = ImagineColors.CoralRose, contentColor = Color.White)
                ) {
                    Text("Leave Room")
                }
            },
            dismissButton = {
                TextButton(onClick = { leaveDialogOpen = false }) {
                    Text("Stay", color = ImagineColors.CyanAccent)
                }
            }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MediaSourcesSheet(
    api: ApiClient,
    roomCode: String,
    currentMovie: DemoMovie,
    isController: Boolean,
    isSignedIn: Boolean,
    onDismiss: () -> Unit,
    onSelectMovie: (DemoMovie) -> Unit,
    onOpenSignIn: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var tab by remember { mutableIntStateOf(0) } // 0: Catalog, 1: Phone & Cloud, 2: URL/YT, 3: Cinema
    var urlInput by remember { mutableStateOf("") }
    var urlTitle by remember { mutableStateOf("") }

    var cinemaQuery by remember { mutableStateOf("") }
    var cinemaProvider by remember { mutableStateOf(CinemaProvider.CINESRC) }
    var cinemaSeason by remember { mutableStateOf("1") }
    var cinemaEpisode by remember { mutableStateOf("1") }
    var cinemaSearching by remember { mutableStateOf(false) }
    var cinemaResults by remember { mutableStateOf<List<CinemaSearchItem>>(emptyList()) }

    var cloudLoading by remember { mutableStateOf(false) }
    var cloudProviderLabel by remember { mutableStateOf<String?>(null) }
    var cloudVideos by remember { mutableStateOf<List<StorageVideoItem>>(emptyList()) }
    var uploadProgress by remember { mutableStateOf<Int?>(null) }
    var uploadError by remember { mutableStateOf<String?>(null) }

    val localVideoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val meta = MediaUploadHelper.resolveFileMeta(context, uri)
        val title = meta.fileName.substringBeforeLast('.').ifBlank { "Phone Video" }
        onSelectMovie(
            DemoMovie(
                id = "local-${title.lowercase().replace(Regex("[^a-z0-9]+"), "-").take(28)}-${meta.sizeBytes}",
                title = title,
                subtitle = "Local Phone Video • Sync Same File",
                genre = "Local Media",
                year = 2026,
                durationSeconds = 0,
                posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                accentColor = "#38BDF8",
                synopsis = "Playing directly from device storage.",
                sourceType = VideoSourceType.LOCAL,
                streamUrl = uri.toString()
            )
        )
    }

    val cloudUploadPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val meta = MediaUploadHelper.resolveFileMeta(context, uri)
        scope.launch {
            uploadError = null
            uploadProgress = 0
            val res = api.uploadCloudVideo(
                context = context,
                roomCode = roomCode,
                uri = uri,
                fileName = meta.fileName.ifBlank { "video.mp4" },
                fileSize = meta.sizeBytes,
                mimeType = meta.mimeType.ifBlank { "video/mp4" },
                onProgress = { pct -> uploadProgress = pct }
            )
            uploadProgress = null
            if (res.movieUrl != null) {
                val cleanTitle = meta.fileName.substringBeforeLast('.').ifBlank { "Cloud Video" }
                onSelectMovie(
                    DemoMovie(
                        id = "cloud-${System.currentTimeMillis()}",
                        title = cleanTitle,
                        subtitle = "7-Day Ephemeral Cloud Stream",
                        genre = "Cloud Upload",
                        year = 2026,
                        durationSeconds = 0,
                        posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                        accentColor = "#22C55E",
                        synopsis = "Uploaded for synced watching (auto-deletes after 7 days).",
                        sourceType = VideoSourceType.UPLOAD,
                        streamUrl = res.movieUrl
                    )
                )
            } else {
                uploadError = res.error ?: "Cloud upload failed."
            }
        }
    }

    LaunchedEffect(tab) {
        if (tab == 1) {
            cloudLoading = true
            val (list, prov) = api.fetchCloudVideos()
            cloudVideos = list
            cloudProviderLabel = prov
            cloudLoading = false
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0C111E),
        contentColor = Color.White
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Video Sources", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            if (!isController) {
                LiquidGlassPill(
                    backgroundColor = Color(0x28FBBF24),
                    borderColor = Color(0x55FBBF24),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Follower mode: pick a local phone file to match host, or claim control in Menu.",
                        fontSize = 11.sp,
                        color = ImagineColors.AmberGold
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf("Catalog", "Cloud/File", "Link/YT", "Cinema").forEachIndexed { idx, label ->
                    val selected = tab == idx
                    LiquidGlassPill(
                        backgroundColor = if (selected) Color.White else Color(0x77161F34),
                        onClick = { tab = idx },
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp)
                    ) {
                        Text(
                            text = label,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (selected) ImagineColors.VoidObsidian else Color.White,
                            maxLines = 1
                        )
                    }
                }
            }

            when (tab) {
                0 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        CatalogMovies.ALL.forEach { item ->
                            val active = item.id == currentMovie.id
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(if (active) Color(0x3338BDF8) else Color(0x66161F34))
                                    .border(1.dp, if (active) ImagineColors.CyanAccent else ImagineColors.GlassBorder, RoundedCornerShape(16.dp))
                                    .clickable(enabled = isController) { onSelectMovie(item) }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(Icons.Rounded.Movie, contentDescription = null, tint = ImagineColors.CyanAccent)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(item.title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                    Text("${item.genre} • ${formatDuration(item.durationSeconds)}", fontSize = 11.sp, color = ImagineColors.TextSecondary)
                                }
                                if (active) {
                                    Icon(Icons.Rounded.CheckCircle, contentDescription = "Active", tint = ImagineColors.LiveEmerald)
                                }
                            }
                        }
                    }
                }

                1 -> {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                onClick = { localVideoPicker.launch("video/*") },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Icon(Icons.Rounded.Smartphone, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Local File", color = Color.White, fontSize = 12.sp)
                            }
                            Button(
                                onClick = {
                                    if (!isSignedIn) {
                                        onOpenSignIn()
                                    } else {
                                        cloudUploadPicker.launch("video/*")
                                    }
                                },
                                enabled = isController && uploadProgress == null,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian)
                            ) {
                                Icon(Icons.Rounded.CloudUpload, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(if (isSignedIn) "Upload 7d" else "Sign In Upload", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }

                        if (uploadProgress != null) {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("Uploading to cloud storage: ${uploadProgress}%", fontSize = 12.sp, color = ImagineColors.CyanAccent)
                                LinearProgressIndicator(
                                    progress = { (uploadProgress ?: 0) / 100f },
                                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(999.dp)),
                                    color = ImagineColors.CyanAccent
                                )
                            }
                        }

                        if (!uploadError.isNullOrBlank()) {
                            Text(uploadError.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
                        }

                        Text(
                            text = "Cloud Library (${cloudProviderLabel ?: "7-Day Auto-Delete"})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = ImagineColors.TextSecondary
                        )

                        if (cloudLoading) {
                            Box(modifier = Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = ImagineColors.CyanAccent, modifier = Modifier.size(22.dp))
                            }
                        } else if (cloudVideos.isEmpty()) {
                            Text("No active cloud uploads right now.", fontSize = 12.sp, color = ImagineColors.TextMuted)
                        } else {
                            cloudVideos.forEach { vid ->
                                val mb = String.format(Locale.US, "%.1f MB", vid.sizeBytes / (1024.0 * 1024.0))
                                val exp = String.format(Locale.US, "%.1fd left", vid.expiresInDays)
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(Color(0x66161F34))
                                        .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                        .clickable(enabled = isController) {
                                            onSelectMovie(
                                                DemoMovie(
                                                    id = "cloud-${vid.pathname.hashCode()}",
                                                    title = vid.title,
                                                    subtitle = "Cloud Stream • $mb ($exp)",
                                                    genre = "7-Day Cloud",
                                                    year = 2026,
                                                    durationSeconds = 0,
                                                    posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                                                    accentColor = "#22C55E",
                                                    synopsis = "",
                                                    sourceType = VideoSourceType.UPLOAD,
                                                    streamUrl = vid.url
                                                )
                                            )
                                        }
                                        .padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(vid.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("$mb • $exp", fontSize = 11.sp, color = ImagineColors.TextSecondary)
                                    }
                                    if (isSignedIn) {
                                        IconButton(onClick = {
                                            scope.launch {
                                                if (api.deleteCloudVideo(vid.pathname, vid.url)) {
                                                    cloudVideos = cloudVideos.filterNot { it.pathname == vid.pathname }
                                                }
                                            }
                                        }) {
                                            Icon(Icons.Rounded.Delete, contentDescription = "Delete video", tint = ImagineColors.CoralRose, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                2 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = urlTitle,
                            onValueChange = { urlTitle = it },
                            label = { Text("Title (optional)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = ImagineColors.CyanAccent,
                                unfocusedBorderColor = ImagineColors.GlassBorder,
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White
                            )
                        )
                        OutlinedTextField(
                            value = urlInput,
                            onValueChange = { urlInput = it },
                            label = { Text("YouTube Link or Direct MP4 / HLS (.m3u8)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = ImagineColors.CyanAccent,
                                unfocusedBorderColor = ImagineColors.GlassBorder,
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White
                            )
                        )
                        Button(
                            onClick = {
                                val raw = urlInput.trim()
                                val ytId = extractYouTubeId(raw)
                                if (ytId != null) {
                                    onSelectMovie(
                                        DemoMovie(
                                            id = "yt-$ytId",
                                            title = urlTitle.trim().ifBlank { "YouTube ($ytId)" },
                                            subtitle = "YouTube Synced Stream",
                                            genre = "YouTube",
                                            year = 2026,
                                            durationSeconds = 0,
                                            posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                                            accentColor = "#FB7185",
                                            synopsis = "",
                                            sourceType = VideoSourceType.YOUTUBE,
                                            streamUrl = raw,
                                            youtubeId = ytId
                                        )
                                    )
                                } else if (raw.startsWith("https://") || raw.startsWith("http://")) {
                                    onSelectMovie(
                                        DemoMovie(
                                            id = "url-${raw.hashCode()}",
                                            title = urlTitle.trim().ifBlank { raw.substringAfterLast('/').substringBefore('?').ifBlank { "Direct Video" } },
                                            subtitle = "Direct Stream • Media3 ExoPlayer",
                                            genre = "Direct URL",
                                            year = 2026,
                                            durationSeconds = 0,
                                            posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                                            accentColor = "#38BDF8",
                                            synopsis = "",
                                            sourceType = VideoSourceType.URL,
                                            streamUrl = raw
                                        )
                                    )
                                } else {
                                    Toast.makeText(context, "Enter a valid YouTube or HTTPS video link.", Toast.LENGTH_SHORT).show()
                                }
                            },
                            enabled = isController && urlInput.isNotBlank(),
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian)
                        ) {
                            Icon(Icons.Rounded.Link, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Load Video for Room", fontWeight = FontWeight.Bold)
                        }
                    }
                }

                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                            CinemaProvider.entries.forEach { p ->
                                val selected = cinemaProvider == p
                                LiquidGlassPill(
                                    backgroundColor = if (selected) Color.White else Color(0x66161F34),
                                    onClick = { cinemaProvider = p },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text(p.label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = if (selected) ImagineColors.VoidObsidian else Color.White)
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = cinemaQuery,
                                onValueChange = { cinemaQuery = it },
                                placeholder = { Text("Search movie, series, or tt12345") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = ImagineColors.CyanAccent,
                                    unfocusedBorderColor = ImagineColors.GlassBorder,
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White
                                )
                            )
                            Button(
                                onClick = {
                                    scope.launch {
                                        cinemaSearching = true
                                        cinemaResults = api.searchCinema(cinemaQuery)
                                        cinemaSearching = false
                                    }
                                },
                                enabled = !cinemaSearching && cinemaQuery.isNotBlank(),
                                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian)
                            ) {
                                Icon(Icons.Rounded.Search, contentDescription = "Search")
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = cinemaSeason,
                                onValueChange = { cinemaSeason = it.filter(Char::isDigit).take(3) },
                                label = { Text("TV Season") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = ImagineColors.CyanAccent,
                                    unfocusedBorderColor = ImagineColors.GlassBorder,
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White
                                )
                            )
                            OutlinedTextField(
                                value = cinemaEpisode,
                                onValueChange = { cinemaEpisode = it.filter(Char::isDigit).take(4) },
                                label = { Text("TV Episode") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = ImagineColors.CyanAccent,
                                    unfocusedBorderColor = ImagineColors.GlassBorder,
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White
                                )
                            )
                        }

                        if (cinemaSearching) {
                            Box(modifier = Modifier.fillMaxWidth().padding(14.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = ImagineColors.CyanAccent, modifier = Modifier.size(22.dp))
                            }
                        } else {
                            LazyColumn(
                                modifier = Modifier.height(210.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(cinemaResults, key = { "${it.mediaType}-${it.id}" }) { item ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(Color(0x66161F34))
                                            .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                            .clickable(enabled = isController) {
                                                scope.launch {
                                                    val s = cinemaSeason.toIntOrNull()?.coerceAtLeast(1) ?: 1
                                                    val e = cinemaEpisode.toIntOrNull()?.coerceAtLeast(1) ?: 1
                                                    val tmdb = item.tmdbId ?: api.enrichCinemaTmdbId(item.mediaType, item.id)
                                                    val (resolvedProv, url) = buildCinemaEmbedUrl(
                                                        provider = cinemaProvider,
                                                        mediaType = item.mediaType,
                                                        id = item.id,
                                                        tmdbId = tmdb,
                                                        season = s,
                                                        episode = e
                                                    )
                                                    onSelectMovie(
                                                        DemoMovie(
                                                            id = "vidsrc-${item.mediaType}-${item.id}-s$s-e$e",
                                                            title = if (item.mediaType == "tv") "${item.title} S${s}E${e}" else item.title,
                                                            subtitle = "${resolvedProv.label} • ${item.year}".trimEnd(' ', '•'),
                                                            genre = if (item.mediaType == "tv") "Series" else "Cinema",
                                                            year = item.year.toIntOrNull() ?: 2026,
                                                            durationSeconds = 0,
                                                            posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                                                            accentColor = "#A855F7",
                                                            synopsis = "",
                                                            sourceType = VideoSourceType.VIDSRC,
                                                            streamUrl = url,
                                                            vidsrcMeta = VidSrcMovieMeta(
                                                                mediaType = item.mediaType,
                                                                id = item.id,
                                                                tmdbId = tmdb,
                                                                imdbId = item.imdbId,
                                                                provider = resolvedProv,
                                                                season = if (item.mediaType == "tv") s else null,
                                                                episode = if (item.mediaType == "tv") e else null
                                                            )
                                                        )
                                                    )
                                                }
                                            }
                                            .padding(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                    ) {
                                        if (!item.poster.isNullOrBlank()) {
                                            AsyncImage(
                                                model = item.poster,
                                                contentDescription = item.title,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.size(width = 40.dp, height = 56.dp).clip(RoundedCornerShape(8.dp))
                                            )
                                        }
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(item.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${item.mediaType.uppercase()} ${item.year}".trim(), fontSize = 11.sp, color = ImagineColors.TextSecondary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RoomMenuSheet(
    room: WatchRoomRecord,
    currentMovie: DemoMovie,
    currentPosSeconds: Double,
    isPlaying: Boolean,
    isOriginalHost: Boolean,
    isController: Boolean,
    activeControllerName: String?,
    participants: List<com.imagine.app.model.Participant>,
    noiseSuppression: Boolean,
    onDismiss: () -> Unit,
    onTogglePlay: () -> Unit,
    onSeekDelta: (Double) -> Unit,
    onOpenSources: () -> Unit,
    onEnterPip: () -> Unit,
    onClaimControl: () -> Unit,
    onAssignControl: (com.imagine.app.model.Participant) -> Unit,
    onToggleNoiseSuppression: (Boolean) -> Unit,
    onClearChat: () -> Unit,
    onEndRoom: () -> Unit,
    onLeaveRoom: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var confirmEnd by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0C111E),
        contentColor = Color.White
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(room.roomName, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    Text("Code: ${room.roomCode} • Controller: ${activeControllerName ?: room.hostName}", fontSize = 11.sp, color = ImagineColors.TextSecondary)
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            // Playback Admin Controls
            LiquidGlassCard(cornerRadius = 18.dp) {
                Text("Playback Control (${currentMovie.title})", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = ImagineColors.CyanAccent)
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { onSeekDelta(-10.0) },
                        enabled = isController,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Rounded.Replay10, contentDescription = "Back 10s", tint = Color.White)
                    }
                    Button(
                        onClick = onTogglePlay,
                        enabled = isController,
                        modifier = Modifier.weight(1.4f),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian)
                    ) {
                        Icon(if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (isPlaying) "Pause" else "Play", fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { onSeekDelta(10.0) },
                        enabled = isController,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Rounded.Forward10, contentDescription = "Forward 10s", tint = Color.White)
                    }
                }
                Text(
                    text = "Position: ${formatDuration(currentPosSeconds.toInt())}",
                    fontSize = 11.sp,
                    color = ImagineColors.TextMuted,
                    modifier = Modifier.padding(top = 6.dp)
                )
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(onClick = onOpenSources, modifier = Modifier.weight(1f), shape = RoundedCornerShape(12.dp)) {
                        Icon(Icons.Rounded.VideoLibrary, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Change Video", color = Color.White, fontSize = 12.sp)
                    }
                    OutlinedButton(onClick = onEnterPip, modifier = Modifier.weight(1f), shape = RoundedCornerShape(12.dp)) {
                        Text("Mini Player (PiP)", color = Color.White, fontSize = 12.sp)
                    }
                }
                if (isOriginalHost && !isController) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Button(
                        onClick = onClaimControl,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0x3338BDF8), contentColor = ImagineColors.CyanAccent)
                    ) {
                        Icon(Icons.Rounded.Star, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Reclaim Host Playback Control", fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Voice & Audio Preference
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0x66161F34))
                    .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(16.dp))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Voice Noise Suppression", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Text("Reduces background noise on LiveKit seats", fontSize = 11.sp, color = ImagineColors.TextSecondary)
                }
                Switch(checked = noiseSuppression, onCheckedChange = onToggleNoiseSuppression)
            }

            // Participants List
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Rounded.Group, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                Text("In Room (${participants.size})", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
            participants.forEach { p ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0x55141B2D))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    UserAvatarView(avatarUrl = p.avatarUrl, initials = p.initials, size = 32.dp, fontSizeSp = 11)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(p.name + if (p.isSelf) " (You)" else "", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Color.White)
                        Text(
                            text = when {
                                p.isHost -> "Playback Controller"
                                p.isInVoice && !p.isMuted -> "On voice seat (Unmuted)"
                                p.isInVoice -> "On voice seat (Muted)"
                                else -> "Listening"
                            },
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                    }
                    if ((isOriginalHost || isController) && !p.isSelf && !p.isHost) {
                        TextButton(onClick = { onAssignControl(p) }) {
                            Text("Make Controller", fontSize = 11.sp, color = ImagineColors.CyanAccent)
                        }
                    }
                }
            }

            if (isOriginalHost) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(onClick = onClearChat, modifier = Modifier.weight(1f), shape = RoundedCornerShape(14.dp)) {
                        Text("Clear Chat", color = Color.White, fontSize = 12.sp)
                    }
                    Button(
                        onClick = {
                            if (!confirmEnd) confirmEnd = true else onEndRoom()
                        },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = ImagineColors.CoralRose, contentColor = Color.White)
                    ) {
                        Text(if (confirmEnd) "Tap Again to End" else "End Room", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            OutlinedButton(
                onClick = onLeaveRoom,
                modifier = Modifier.fillMaxWidth().height(46.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text("Leave Watch Room", color = ImagineColors.CoralRose, fontWeight = FontWeight.SemiBold)
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun InviteSheet(
    room: WatchRoomRecord,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val inviteUrl = "${AppConfig.BASE_WEB_URL}/room/${room.roomCode}"

    fun copyText(label: String, value: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(label, value))
        Toast.makeText(context, "$label copied!", Toast.LENGTH_SHORT).show()
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0C111E),
        contentColor = Color.White
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("Invite to ${room.roomName}", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
            Text(
                text = "Share this code or link so friends on Android, iPhone, or desktop join your room in one tap.",
                fontSize = 13.sp,
                color = ImagineColors.TextSecondary
            )

            LiquidGlassCard(cornerRadius = 16.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("ROOM CODE", fontSize = 10.sp, color = ImagineColors.TextMuted)
                        Text(room.roomCode, fontSize = 22.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = Color.White)
                    }
                    LiquidGlassPill(
                        onClick = { copyText("Room code", room.roomCode) },
                        backgroundColor = Color(0x3338BDF8),
                        borderColor = Color(0x6638BDF8)
                    ) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                        Text("Copy Code", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { copyText("Invite link", inviteUrl) },
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Rounded.Link, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Copy Link", color = Color.White)
                }
                Button(
                    onClick = {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, "Join my Imaginé watch room (${room.roomCode}): $inviteUrl")
                        }
                        context.startActivity(Intent.createChooser(sendIntent, "Share Imaginé Room"))
                    },
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian)
                ) {
                    Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Share", fontWeight = FontWeight.Bold)
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
