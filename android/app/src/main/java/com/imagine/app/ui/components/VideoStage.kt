package com.imagine.app.ui.components

import android.annotation.SuppressLint
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PictureInPictureAlt
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.imagine.app.model.CinemaProvider
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.VideoSourceType
import com.imagine.app.model.extractYouTubeId
import com.imagine.app.model.formatDuration
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun VideoStage(
    movie: DemoMovie,
    isPlaying: Boolean,
    seekTimeSeconds: Double,
    seekSequence: Int,
    volume: Int,
    isMuted: Boolean,
    isController: Boolean,
    controllerName: String?,
    isSyncedRealtime: Boolean,
    isFullscreen: Boolean,
    onPlaybackChange: (Boolean) -> Unit,
    onSeek: (Double) -> Unit,
    onTimeReport: (Double) -> Unit,
    onDurationReport: (Int) -> Unit,
    onToggleMute: () -> Unit,
    onVolumeChange: (Int) -> Unit,
    onSwitchCinemaProvider: (CinemaProvider) -> Unit,
    onOpenSources: () -> Unit,
    onOpenAdmin: () -> Unit,
    onToggleFullscreen: () -> Unit,
    onEnterPip: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val config = LocalConfiguration.current

    val isYouTube = movie.sourceType == VideoSourceType.YOUTUBE
    val isCinema = movie.sourceType == VideoSourceType.VIDSRC
    val usesExoPlayer = !isYouTube && !isCinema

    var durationSec by remember(movie.id) { mutableStateOf(movie.durationSeconds.coerceAtLeast(0)) }
    var currentPosSec by remember(movie.id) { mutableFloatStateOf(0f) }
    var isScrubbing by remember { mutableStateOf(false) }
    var scrubValue by remember { mutableFloatStateOf(0f) }
    var isBuffering by remember(movie.id) { mutableStateOf(false) }
    var mediaError by remember(movie.id) { mutableStateOf<String?>(null) }
    var hudVisible by remember(movie.id) { mutableStateOf(true) }
    var volumeMenuOpen by remember { mutableStateOf(false) }
    var seekRippleText by remember { mutableStateOf<String?>(null) }
    var seekRippleAt by remember { mutableLongStateOf(0L) }
    var retryTick by remember(movie.id) { mutableStateOf(0) }

    val exoPlayer = remember(context) {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_OFF
        }
    }

    var embedWebView by remember { mutableStateOf<WebView?>(null) }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    mediaError = null
                    val durMs = exoPlayer.duration
                    if (durMs > 0 && durMs != Long.MAX_VALUE) {
                        val dur = (durMs / 1000L).toInt()
                        durationSec = dur
                        onDurationReport(dur)
                    }
                } else if (playbackState == Player.STATE_ENDED && isController) {
                    onPlaybackChange(false)
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                isBuffering = false
                mediaError = when (movie.sourceType) {
                    VideoSourceType.URL -> "Could not play URL. Ensure it is a direct MP4, WebM, or HLS link."
                    VideoSourceType.UPLOAD -> "This uploaded video expired (7-day auto-delete) or cannot decode."
                    VideoSourceType.LOCAL -> "Could not open local phone video."
                    else -> error.localizedMessage ?: "Unable to stream this source."
                }
                if (isController) onPlaybackChange(false)
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            exoPlayer.removeListener(listener)
            exoPlayer.release()
        }
    }

    // Load new media source into ExoPlayer
    LaunchedEffect(movie.id, movie.streamUrl, retryTick, usesExoPlayer) {
        if (!usesExoPlayer) {
            exoPlayer.pause()
            exoPlayer.clearMediaItems()
            return@LaunchedEffect
        }
        mediaError = null
        if (movie.streamUrl.isBlank()) {
            if (movie.sourceType == VideoSourceType.LOCAL) {
                mediaError = "Host loaded a local video. Select the same file in Sources on your device to sync."
            }
            return@LaunchedEffect
        }
        val mediaItem = MediaItem.fromUri(Uri.parse(movie.streamUrl))
        exoPlayer.setMediaItem(mediaItem)
        exoPlayer.prepare()
        if (seekTimeSeconds > 0.5) {
            exoPlayer.seekTo((seekTimeSeconds * 1000.0).toLong())
        }
        exoPlayer.playWhenReady = isPlaying
    }

    // Sync play/pause & volume cleanly
    LaunchedEffect(isPlaying, usesExoPlayer) {
        if (usesExoPlayer && movie.streamUrl.isNotBlank()) {
            exoPlayer.playWhenReady = isPlaying
        } else if (isYouTube) {
            val js = if (isPlaying) "window.__wtPlay && window.__wtPlay();" else "window.__wtPause && window.__wtPause();"
            embedWebView?.evaluateJavascript(js, null)
        }
    }

    LaunchedEffect(volume, isMuted, usesExoPlayer) {
        val targetVol = if (isMuted) 0f else (volume.coerceIn(0, 100) / 100f)
        if (usesExoPlayer) {
            exoPlayer.volume = targetVol
        } else if (isYouTube) {
            val ytVol = if (isMuted) 0 else volume.coerceIn(0, 100)
            embedWebView?.evaluateJavascript("window.__wtVolume && window.__wtVolume($ytVol);", null)
        }
    }

    // Apply external remote seeks
    LaunchedEffect(seekSequence) {
        if (seekSequence <= 0) return@LaunchedEffect
        val targetMs = (seekTimeSeconds.coerceAtLeast(0.0) * 1000.0).toLong()
        if (usesExoPlayer) {
            if (kotlin.math.abs(exoPlayer.currentPosition - targetMs) > 1200L) {
                exoPlayer.seekTo(targetMs)
            }
            currentPosSec = seekTimeSeconds.toFloat()
        } else if (isYouTube) {
            embedWebView?.evaluateJavascript("window.__wtSeek && window.__wtSeek(${seekTimeSeconds.toInt()});", null)
            currentPosSec = seekTimeSeconds.toFloat()
        }
    }

    // Smooth playback time ticker
    LaunchedEffect(movie.id, isPlaying, usesExoPlayer) {
        while (true) {
            delay(400)
            if (usesExoPlayer && exoPlayer.playbackState == Player.STATE_READY) {
                val sec = (exoPlayer.currentPosition / 1000.0)
                if (!isScrubbing) currentPosSec = sec.toFloat()
                onTimeReport(sec)
            } else if (isYouTube && isPlaying) {
                embedWebView?.evaluateJavascript(
                    "(function(){return window.__wtTime ? window.__wtTime() : -1;})()"
                ) { raw ->
                    val parsed = raw?.toDoubleOrNull()
                    if (parsed != null && parsed >= 0) {
                        if (!isScrubbing) currentPosSec = parsed.toFloat()
                        onTimeReport(parsed)
                    }
                }
            }
        }
    }

    LaunchedEffect(hudVisible, isPlaying) {
        if (hudVisible && isPlaying) {
            delay(2600)
            hudVisible = false
        }
    }

    val stageMaxHeight = if (isFullscreen) {
        config.screenHeightDp.dp
    } else if (config.screenWidthDp >= 600) {
        minOf((config.screenHeightDp * 0.48f).dp, (config.screenHeightDp - 440).coerceAtLeast(200).dp)
    } else {
        (config.screenHeightDp * 0.29f).coerceAtLeast(180f).dp
    }

    val outerShape = if (isFullscreen) RoundedCornerShape(0.dp) else RoundedCornerShape(22.dp)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(outerShape)
            .background(Color(0xFF0A0E18))
            .border(if (isFullscreen) 0.dp else 1.dp, ImagineColors.GlassBorder, outerShape)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .then(
                    if (isFullscreen) Modifier.weight(1f)
                    else Modifier
                        .heightIn(max = stageMaxHeight)
                        .aspectRatio(16f / 9f)
                )
                .background(Color.Black)
                .pointerInput(isController, movie.id) {
                    detectTapGestures(
                        onTap = {
                            if (!isCinema) {
                                hudVisible = !hudVisible
                            }
                        },
                        onDoubleTap = { offset ->
                            if (!isCinema && isController) {
                                val jump = if (offset.x < size.width / 2f) -10.0 else 10.0
                                val target = (currentPosSec.toDouble() + jump).coerceIn(
                                    0.0,
                                    if (durationSec > 0) durationSec.toDouble() else currentPosSec.toDouble() + 10.0
                                )
                                seekRippleText = if (jump < 0) "-10s" else "+10s"
                                seekRippleAt = System.currentTimeMillis()
                                onSeek(target)
                                scope.launch {
                                    val stamp = seekRippleAt
                                    delay(650)
                                    if (seekRippleAt == stamp) seekRippleText = null
                                }
                            }
                        }
                    )
                }
        ) {
            if (usesExoPlayer) {
                AndroidView(
                    factory = { ctx ->
                        PlayerView(ctx).apply {
                            useController = false
                            player = exoPlayer
                        }
                    },
                    update = { view ->
                        if (view.player !== exoPlayer) {
                            view.player = exoPlayer
                        }
                    },
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                val embedUrl = remember(movie.id, movie.streamUrl) {
                    movie.streamUrl
                }
                val ytId = remember(movie.id, movie.youtubeId, movie.streamUrl) {
                    movie.youtubeId ?: extractYouTubeId(movie.streamUrl)
                }
                EmbedStageWebView(
                    isYouTube = isYouTube,
                    youtubeId = ytId,
                    embedUrl = embedUrl,
                    initialStartSec = seekTimeSeconds.toInt(),
                    initialAutoPlay = isPlaying,
                    onWebViewReady = { embedWebView = it },
                    onDuration = { dur ->
                        if (dur > 0) {
                            durationSec = dur
                            onDurationReport(dur)
                        }
                    },
                    onPlayStateFromJs = { playing ->
                        if (isController) onPlaybackChange(playing)
                    },
                    modifier = Modifier.fillMaxSize()
                )
            }

            if (isBuffering && mediaError == null) {
                CircularProgressIndicator(
                    color = ImagineColors.CyanAccent,
                    modifier = Modifier.align(Alignment.Center)
                )
            }

            val ripple = seekRippleText
            if (ripple != null) {
                LiquidGlassPill(
                    backgroundColor = Color(0xCC0D1322),
                    borderColor = Color(0x6638BDF8),
                    modifier = Modifier.align(Alignment.Center)
                ) {
                    Text(text = ripple, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Color.White)
                }
            }

            if (mediaError != null && !isCinema) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color(0xEA07090F))
                        .padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Text(
                        text = mediaError.orEmpty(),
                        fontSize = 13.sp,
                        color = Color.White
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiquidGlassPill(onClick = { retryTick += 1 }) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Text("Retry", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                        if (isController) {
                            LiquidGlassPill(
                                backgroundColor = Color.White,
                                onClick = onOpenSources
                            ) {
                                Text("Change Source", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = ImagineColors.VoidObsidian)
                            }
                        }
                    }
                }
            } else if (!isCinema) {
                androidx.compose.animation.AnimatedVisibility(
                    visible = hudVisible || !isPlaying,
                    enter = fadeIn(),
                    exit = fadeOut(),
                    modifier = Modifier.fillMaxSize()
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        if (!isController) {
                            LiquidGlassPill(
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                            ) {
                                Icon(Icons.Rounded.Lock, contentDescription = null, tint = ImagineColors.AmberGold, modifier = Modifier.size(12.dp))
                                Text("Host: ${controllerName ?: "Host"}", fontSize = 11.sp, color = Color.White)
                            }
                        }

                        Box(
                            modifier = Modifier
                                .align(Alignment.Center)
                                .size(56.dp)
                                .clip(CircleShape)
                                .background(Color(0x990F172A))
                                .border(1.dp, Color(0x55FFFFFF), CircleShape)
                                .clickable(enabled = isController) {
                                    onPlaybackChange(!isPlaying)
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = Color.White,
                                modifier = Modifier.size(30.dp)
                            )
                        }
                    }
                }
            }
        }

        // Obsidian bottom control bar
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color(0xE00A0E18), Color(0xF507090F))))
                .padding(horizontal = 10.dp, vertical = 6.dp)
        ) {
            if (isCinema && isController) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (isSyncedRealtime) "Cinema Live Sync" else "Cinema Player",
                        fontSize = 11.sp,
                        color = ImagineColors.TextSecondary
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        val activeProvider = movie.vidsrcMeta?.provider ?: CinemaProvider.CINESRC
                        CinemaProvider.entries.forEach { srv ->
                            val selected = activeProvider == srv
                            LiquidGlassPill(
                                backgroundColor = if (selected) Color.White else Color(0x55182236),
                                onClick = { onSwitchCinemaProvider(srv) },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Text(
                                    text = srv.label,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (selected) ImagineColors.VoidObsidian else Color.White
                                )
                            }
                        }
                    }
                }
            }

            if (!isCinema) {
                val maxDur = durationSec.coerceAtLeast(1).toFloat()
                val shownPos = if (isScrubbing) scrubValue else currentPosSec.coerceIn(0f, maxDur)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = formatDuration(shownPos.toInt()),
                        fontSize = 11.sp,
                        color = Color(0xFFE4E4E7)
                    )
                    Slider(
                        value = shownPos,
                        onValueChange = { next ->
                            if (isController) {
                                isScrubbing = true
                                scrubValue = next
                            }
                        },
                        onValueChangeFinished = {
                            if (isController) {
                                isScrubbing = false
                                currentPosSec = scrubValue
                                onSeek(scrubValue.toDouble())
                            }
                        },
                        enabled = isController,
                        valueRange = 0f..maxDur,
                        colors = SliderDefaults.colors(
                            thumbColor = Color.White,
                            activeTrackColor = Color.White,
                            inactiveTrackColor = Color(0x38FFFFFF)
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .height(24.dp)
                    )
                    Text(
                        text = if (durationSec > 0) formatDuration(durationSec) else "--:--",
                        fontSize = 11.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    if (!isCinema) {
                        IconButton(
                            onClick = { if (isController) onPlaybackChange(!isPlaying) },
                            enabled = isController,
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = if (isController) Color.White else ImagineColors.TextMuted,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                        if (isController) {
                            IconButton(
                                onClick = { onSeek((currentPosSec.toDouble() - 10.0).coerceAtLeast(0.0)) },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(Icons.Rounded.Replay10, contentDescription = "-10s", tint = Color(0xFFD4D4D8), modifier = Modifier.size(18.dp))
                            }
                            IconButton(
                                onClick = {
                                    val maxT = if (durationSec > 0) durationSec.toDouble() else currentPosSec + 10.0
                                    onSeek((currentPosSec.toDouble() + 10.0).coerceAtMost(maxT))
                                },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(Icons.Rounded.Forward10, contentDescription = "+10s", tint = Color(0xFFD4D4D8), modifier = Modifier.size(18.dp))
                            }
                        }
                    }

                    Box(
                        modifier = Modifier
                            .padding(horizontal = 4.dp)
                            .size(6.dp)
                            .clip(CircleShape)
                            .background(if (isSyncedRealtime) ImagineColors.LiveEmerald else ImagineColors.CyanAccent)
                    )
                    Text(
                        text = movie.title,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    LiquidGlassPill(
                        onClick = if (isController) onOpenSources else onOpenAdmin,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                    ) {
                        Text(
                            text = if (isController) "Sources" else "Admin",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White
                        )
                    }

                    Box {
                        IconButton(
                            onClick = { volumeMenuOpen = !volumeMenuOpen },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                imageVector = if (isMuted || volume == 0) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                                contentDescription = "Volume",
                                tint = if (isMuted || volume == 0) ImagineColors.CoralRose else Color(0xFFD4D4D8),
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        DropdownMenu(
                            expanded = volumeMenuOpen,
                            onDismissRequest = { volumeMenuOpen = false },
                            containerColor = Color(0xF5111827)
                        ) {
                            Column(
                                modifier = Modifier
                                    .width(180.dp)
                                    .padding(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("Volume", fontSize = 12.sp, color = Color.White)
                                    LiquidGlassPill(onClick = onToggleMute, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 3.dp)) {
                                        Text(if (isMuted) "Unmute" else "Mute", fontSize = 11.sp, color = ImagineColors.CyanAccent)
                                    }
                                }
                                Slider(
                                    value = if (isMuted) 0f else volume.toFloat(),
                                    onValueChange = { onVolumeChange(it.toInt()) },
                                    valueRange = 0f..100f
                                )
                            }
                        }
                    }

                    if (usesExoPlayer && !isFullscreen) {
                        IconButton(onClick = onEnterPip, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = Icons.Rounded.PictureInPictureAlt,
                                contentDescription = "Picture in Picture",
                                tint = Color(0xFFD4D4D8),
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    IconButton(onClick = onToggleFullscreen, modifier = Modifier.size(34.dp)) {
                        Icon(
                            imageVector = if (isFullscreen) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                            contentDescription = if (isFullscreen) "Exit Fullscreen" else "Fullscreen",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun EmbedStageWebView(
    isYouTube: Boolean,
    youtubeId: String?,
    embedUrl: String,
    initialStartSec: Int,
    initialAutoPlay: Boolean,
    onWebViewReady: (WebView) -> Unit,
    onDuration: (Int) -> Unit,
    onPlayStateFromJs: (Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    val scope = rememberCoroutineScope()
    val bridge = remember(scope) {
        object {
            @JavascriptInterface
            fun onJsDuration(seconds: Int) {
                scope.launch { onDuration(seconds) }
            }

            @JavascriptInterface
            fun onJsPlayState(playing: Boolean) {
                scope.launch { onPlayStateFromJs(playing) }
            }
        }
    }

    AndroidView(
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.mediaPlaybackRequiresUserGesture = false
                settings.setSupportMultipleWindows(false)
                settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setBackgroundColor(android.graphics.Color.BLACK)
                addJavascriptInterface(bridge, "WatchAndroid")
                webChromeClient = WebChromeClient()
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                        val urlStr = request?.url?.toString() ?: return true
                        val allowed = urlStr.startsWith("https://www.youtube.com") ||
                            urlStr.startsWith("https://youtube.com") ||
                            urlStr.startsWith("https://cinesrc.st") ||
                            urlStr.startsWith("https://vidsrc.") ||
                            urlStr.startsWith("https://embedwave.")
                        return !allowed
                    }
                }
                onWebViewReady(this)
            }
        },
        update = { webView ->
            if (isYouTube && !youtubeId.isNullOrBlank()) {
                val safeId = youtubeId.replace(Regex("[^a-zA-Z0-9_-]"), "")
                val tagKey = "yt:$safeId"
                if (webView.tag != tagKey) {
                    webView.tag = tagKey
                    val html = """
                        <!doctype html><html><body style="margin:0;background:#000;overflow:hidden;">
                        <div id="p" style="width:100vw;height:100vh;"></div>
                        <script src="https://www.youtube.com/iframe_api"></script>
                        <script>
                        var player;
                        function onYouTubeIframeAPIReady(){
                          player = new YT.Player('p', {
                            videoId: '$safeId',
                            playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, start: $initialStartSec, autoplay: ${if (initialAutoPlay) 1 else 0} },
                            events: {
                              onReady: function(e){
                                var d = Math.floor(e.target.getDuration() || 0);
                                if(d > 0) WatchAndroid.onJsDuration(d);
                              },
                              onStateChange: function(e){
                                if(e.data === 1) WatchAndroid.onJsPlayState(true);
                                else if(e.data === 2 || e.data === 0) WatchAndroid.onJsPlayState(false);
                              }
                            }
                          });
                        }
                        window.__wtPlay = function(){ if(player && player.playVideo) player.playVideo(); };
                        window.__wtPause = function(){ if(player && player.pauseVideo) player.pauseVideo(); };
                        window.__wtSeek = function(s){ if(player && player.seekTo) player.seekTo(s, true); };
                        window.__wtVolume = function(v){ if(player && player.setVolume) { if(v<=0) player.mute(); else { player.unMute(); player.setVolume(v); } } };
                        window.__wtTime = function(){ return (player && player.getCurrentTime) ? player.getCurrentTime() : -1; };
                        </script></body></html>
                    """.trimIndent()
                    webView.loadDataWithBaseURL("https://www.youtube.com", html, "text/html", "utf-8", null)
                }
            } else if (embedUrl.startsWith("https://")) {
                if (webView.tag != embedUrl) {
                    webView.tag = embedUrl
                    webView.loadUrl(embedUrl)
                }
            }
        },
        modifier = modifier
    )
}
