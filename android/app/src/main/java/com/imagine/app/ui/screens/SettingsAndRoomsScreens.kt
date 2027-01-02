package com.imagine.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imagine.app.R
import com.imagine.app.data.ApiClient
import com.imagine.app.data.MediaUploadHelper
import com.imagine.app.model.CatalogMovies
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.UserProfile
import com.imagine.app.model.VideoSourceType
import com.imagine.app.model.WatchRoomRecord
import com.imagine.app.model.extractYouTubeId
import com.imagine.app.ui.components.ImagineLogoBadge
import com.imagine.app.ui.components.ImagineObsidianBackdrop
import com.imagine.app.ui.components.LiquidGlassCard
import com.imagine.app.ui.components.LiquidGlassPill
import com.imagine.app.ui.components.UserAvatarView
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.launch

private val ROOM_TAB_PRESETS = listOf(
    "Late Night Cinema",
    "Movie Night",
    "Cozy Premiere",
    "Weekend Marathon"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RoomsTabScreen(
    api: ApiClient,
    profile: UserProfile?,
    onRequireSignIn: () -> Unit,
    onEnterRoom: (WatchRoomRecord, DemoMovie, Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    var activeMode by remember { mutableIntStateOf(0) } // 0 = Create, 1 = Join
    var roomName by remember { mutableStateOf("Late Night Cinema") }
    var sourceTab by remember { mutableIntStateOf(0) } // 0 = Catalog, 1 = YouTube, 2 = Inside Room
    var selectedPreset by remember { mutableStateOf(CatalogMovies.ALL.first()) }
    var youtubeInput by remember { mutableStateOf("") }
    var creating by remember { mutableStateOf(false) }
    var createError by remember { mutableStateOf<String?>(null) }

    var joinCode by remember { mutableStateOf("") }
    var joining by remember { mutableStateOf(false) }
    var joinError by remember { mutableStateOf<String?>(null) }

    Box(modifier = modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .verticalScroll(scrollState)
                .padding(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 112.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    ImagineLogoBadge(size = 32.dp)
                    Column {
                        Text(
                            text = "Watch Rooms",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                        Text(
                            text = "Create or join a private screening",
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                    }
                }
            }

            // Hero Strip
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(124.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .border(1.dp, Color(0x3338BDF8), RoundedCornerShape(22.dp))
            ) {
                Image(
                    painter = painterResource(id = R.drawable.hero_movie_night),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.horizontalGradient(
                                listOf(Color(0xEA07090F), Color(0x9907090F), Color(0x5507090F))
                            )
                        )
                )
                Column(
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "PRIVATE SCREENING PASS",
                        fontSize = 10.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.CyanAccent
                    )
                    Text(
                        text = "Sync play, voice & chat\nbehind a WT-XXXX code.",
                        fontSize = 17.sp,
                        lineHeight = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary
                    )
                }
            }

            // Segmented Switcher: Create Room | Join with Code
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                LiquidGlassPill(
                    backgroundColor = if (activeMode == 0) ImagineColors.CyanAccent else Color(0xAA0D1322),
                    borderColor = if (activeMode == 0) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                    onClick = { activeMode = 0; createError = null },
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(vertical = 10.dp, horizontal = 12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = if (activeMode == 0) ImagineColors.VoidObsidian else ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Create Room",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (activeMode == 0) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                        )
                    }
                }

                LiquidGlassPill(
                    backgroundColor = if (activeMode == 1) ImagineColors.CyanAccent else Color(0xAA0D1322),
                    borderColor = if (activeMode == 1) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                    onClick = { activeMode = 1; joinError = null },
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(vertical = 10.dp, horizontal = 12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.Login,
                            contentDescription = null,
                            tint = if (activeMode == 1) ImagineColors.VoidObsidian else ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Join Room",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (activeMode == 1) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                        )
                    }
                }
            }

            if (activeMode == 0) {
                LiquidGlassCard(cornerRadius = 22.dp, padding = PaddingValues(16.dp)) {
                    Text(
                        text = "HOST A SCREENING",
                        fontSize = 10.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.CyanAccent
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    ObsidianOutlinedField(
                        value = roomName,
                        onValueChange = { if (it.length <= 40) { roomName = it; createError = null } },
                        label = "Room Name"
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        ROOM_TAB_PRESETS.forEach { preset ->
                            val selected = roomName == preset
                            LiquidGlassPill(
                                backgroundColor = if (selected) Color(0x3338BDF8) else Color(0x66131B2E),
                                borderColor = if (selected) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                                onClick = { roomName = preset },
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                            ) {
                                Text(preset, fontSize = 11.sp, color = ImagineColors.TextPrimary)
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Text(
                        text = "STARTER MEDIA",
                        fontSize = 10.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF94A3B8)
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        listOf("Catalog", "YouTube Link", "Pick Inside").forEachIndexed { idx, label ->
                            val selected = sourceTab == idx
                            LiquidGlassPill(
                                backgroundColor = if (selected) Color.White else Color(0x77131B2E),
                                borderColor = if (selected) Color.White else ImagineColors.GlassBorder,
                                onClick = { sourceTab = idx; createError = null },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 7.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.Center
                                ) {
                                    Text(
                                        text = label,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (selected) ImagineColors.VoidObsidian else ImagineColors.TextPrimary,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    when (sourceTab) {
                        0 -> {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                CatalogMovies.ALL.forEach { mv ->
                                    val selected = selectedPreset.id == mv.id
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(if (selected) Color(0x2838BDF8) else Color(0x6607090F))
                                            .border(
                                                1.dp,
                                                if (selected) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                                                RoundedCornerShape(14.dp)
                                            )
                                            .clickable { selectedPreset = mv }
                                            .padding(horizontal = 10.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Image(
                                                painter = painterResource(id = R.drawable.art_clapper),
                                                contentDescription = null,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier
                                                    .size(38.dp)
                                                    .clip(RoundedCornerShape(9.dp))
                                            )
                                            Column {
                                                Text(
                                                    text = mv.title,
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = ImagineColors.TextPrimary
                                                )
                                                Text(
                                                    text = mv.subtitle,
                                                    fontSize = 11.sp,
                                                    color = ImagineColors.TextSecondary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                        if (selected) {
                                            Icon(
                                                imageVector = Icons.Rounded.CheckCircle,
                                                contentDescription = null,
                                                tint = ImagineColors.CyanAccent,
                                                modifier = Modifier.size(19.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        1 -> {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Image(
                                    painter = painterResource(id = R.drawable.art_youtube),
                                    contentDescription = null,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(46.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(12.dp))
                                )
                                ObsidianOutlinedField(
                                    value = youtubeInput,
                                    onValueChange = { youtubeInput = it; createError = null },
                                    label = "YouTube URL or 11-char ID",
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }

                        else -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(Color(0x6607090F))
                                    .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Movie,
                                    contentDescription = null,
                                    tint = ImagineColors.CyanAccent,
                                    modifier = Modifier.size(20.dp)
                                )
                                Text(
                                    text = "Launch with the featured film — switch to Trending Cinema, YouTube, Local Video, or Cloud Upload anytime inside the room.",
                                    fontSize = 12.sp,
                                    lineHeight = 17.sp,
                                    color = ImagineColors.TextSecondary
                                )
                            }
                        }
                    }

                    AnimatedVisibility(visible = !createError.isNullOrBlank()) {
                        Text(
                            text = createError.orEmpty(),
                            fontSize = 12.sp,
                            color = ImagineColors.CoralRose,
                            modifier = Modifier.padding(top = 10.dp)
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Button(
                        onClick = {
                            if (!isSignedIn) {
                                onRequireSignIn()
                                return@Button
                            }
                            val cleanName = roomName.trim()
                            if (cleanName.length < 2) {
                                createError = "Enter at least 2 characters for the room name."
                                return@Button
                            }
                            val chosenMovie = if (sourceTab == 1) {
                                val ytId = extractYouTubeId(youtubeInput)
                                if (ytId == null) {
                                    createError = "Enter a valid YouTube URL or 11-character ID."
                                    return@Button
                                }
                                DemoMovie(
                                    id = "yt-$ytId",
                                    title = "YouTube Watch Party",
                                    subtitle = "Synced YouTube Stream",
                                    genre = "YouTube",
                                    year = 2026,
                                    durationSeconds = 0,
                                    posterGradient = "from-[#1E293B] via-[#0F172A] to-[#090B10]",
                                    accentColor = "#38BDF8",
                                    synopsis = "Synced YouTube playback for everyone in the room.",
                                    sourceType = VideoSourceType.YOUTUBE,
                                    streamUrl = "https://www.youtube.com/watch?v=$ytId",
                                    youtubeId = ytId
                                )
                            } else if (sourceTab == 0) {
                                selectedPreset
                            } else {
                                CatalogMovies.ALL.first()
                            }

                            scope.launch {
                                creating = true
                                createError = null
                                val res = api.createRoom(cleanName, chosenMovie)
                                creating = false
                                if (res.statusCode == 401) {
                                    onRequireSignIn()
                                    return@launch
                                }
                                if (res.room != null) {
                                    onEnterRoom(res.room, chosenMovie, true)
                                } else {
                                    createError = res.error ?: "Could not create watch room."
                                }
                            }
                        },
                        enabled = !creating,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ImagineColors.CyanAccent,
                            contentColor = ImagineColors.VoidObsidian
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                    ) {
                        if (creating) {
                            CircularProgressIndicator(
                                color = ImagineColors.VoidObsidian,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(19.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = if (isSignedIn) "Generate Room ID & Enter" else "Sign In to Create Room",
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                        }
                    }
                }
            } else {
                LiquidGlassCard(cornerRadius = 22.dp, padding = PaddingValues(16.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.art_mic),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(48.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(12.dp))
                        )
                        Column {
                            Text(
                                text = "JOIN BY ROOM CODE",
                                fontSize = 10.sp,
                                letterSpacing = 1.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.CyanAccent
                            )
                            Text(
                                text = "Enter your friend's private WT-XXXX code to jump straight into the screening.",
                                fontSize = 12.sp,
                                lineHeight = 16.sp,
                                color = ImagineColors.TextSecondary
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    ObsidianOutlinedField(
                        value = joinCode,
                        onValueChange = {
                            joinCode = it.uppercase().replace(Regex("[^A-Z0-9-]"), "").take(16)
                            joinError = null
                        },
                        label = "Room Code (e.g. WT-8492)",
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Link,
                                contentDescription = null,
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    )

                    AnimatedVisibility(visible = !joinError.isNullOrBlank()) {
                        Text(
                            text = joinError.orEmpty(),
                            fontSize = 12.sp,
                            color = ImagineColors.CoralRose,
                            modifier = Modifier.padding(top = 8.dp)
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Button(
                        onClick = {
                            val normalized = joinCode.trim().uppercase().let {
                                if (it.matches(Regex("^[A-Z0-9]{4}$"))) "WT-$it" else it
                            }
                            if (!normalized.matches(Regex("^WT-[A-Z0-9]{4,8}$"))) {
                                joinError = "Enter a valid room code such as WT-8492."
                                return@Button
                            }
                            scope.launch {
                                joining = true
                                joinError = null
                                val res = api.lookupRoom(normalized)
                                joining = false
                                val room = res.room
                                if (room != null && room.isActive) {
                                    val movie = CatalogMovies.ALL.firstOrNull { it.id == room.movieId }
                                        ?: CatalogMovies.ALL.first()
                                    onEnterRoom(room, movie, room.hostId == profile?.id)
                                } else {
                                    joinError = res.error ?: "No active room found for $normalized."
                                }
                            }
                        },
                        enabled = !joining && joinCode.trim().length >= 4,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ImagineColors.CyanAccent,
                            contentColor = ImagineColors.VoidObsidian
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                    ) {
                        if (joining) {
                            CircularProgressIndicator(
                                color = ImagineColors.VoidObsidian,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(Icons.AutoMirrored.Rounded.Login, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Verify & Join Room", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsTabScreen(
    api: ApiClient,
    profile: UserProfile?,
    onOpenAuthModal: () -> Unit,
    onProfileUpdated: (UserProfile?) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    var displayName by remember(profile?.id, profile?.displayName) { mutableStateOf(profile?.displayName ?: "") }
    var bio by remember(profile?.id, profile?.bio) { mutableStateOf(profile?.bio ?: "") }
    var favoritePlace by remember(profile?.id, profile?.favoritePlace) { mutableStateOf(profile?.favoritePlace ?: "") }

    var uploadingAvatar by remember { mutableStateOf(false) }
    var savingProfile by remember { mutableStateOf(false) }
    var rotatingId by remember { mutableStateOf(false) }
    var signingOut by remember { mutableStateOf(false) }
    var statusError by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            uploadingAvatar = true
            statusError = null
            val prepared = MediaUploadHelper.prepareImageBytes(context, uri, maxDimension = 512, roundedSticker = false)
            if (prepared == null) {
                statusError = "Could not process selected image."
                uploadingAvatar = false
                return@launch
            }
            val result = api.uploadAvatar(prepared.bytes, prepared.mimeType, prepared.fileName)
            uploadingAvatar = false
            if (result.profile != null) {
                onProfileUpdated(result.profile)
                Toast.makeText(context, "Profile picture updated!", Toast.LENGTH_SHORT).show()
            } else {
                statusError = result.error ?: "Could not upload profile photo."
            }
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .verticalScroll(scrollState)
                .padding(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 112.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                ImagineLogoBadge(size = 32.dp)
                Column {
                    Text(
                        text = "Settings",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary
                    )
                    Text(
                        text = "Account, unique ID & app preferences",
                        fontSize = 11.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
            }

            AnimatedVisibility(visible = !statusError.isNullOrBlank()) {
                LiquidGlassCard(
                    cornerRadius = 14.dp,
                    padding = PaddingValues(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(statusError.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
                }
            }

            if (isSignedIn && profile != null) {
                // Avatar & Identity Summary
                LiquidGlassCard(cornerRadius = 22.dp, elevated = true, padding = PaddingValues(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Box(
                            modifier = Modifier.clickable(enabled = !uploadingAvatar) {
                                avatarPicker.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                )
                            }
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(76.dp)
                                    .clip(CircleShape)
                                    .background(
                                        Brush.linearGradient(listOf(ImagineColors.CyanAccent, Color(0xFF475569)))
                                    )
                                    .padding(2.dp)
                            ) {
                                UserAvatarView(
                                    avatarUrl = profile.avatarUrl,
                                    initials = profile.initials,
                                    size = 72.dp,
                                    fontSizeSp = 22
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .align(Alignment.BottomEnd)
                                    .clip(CircleShape)
                                    .background(ImagineColors.CyanAccent)
                                    .border(2.dp, ImagineColors.VoidObsidian, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                if (uploadingAvatar) {
                                    CircularProgressIndicator(
                                        color = ImagineColors.VoidObsidian,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(13.dp)
                                    )
                                } else {
                                    Icon(
                                        imageVector = Icons.Rounded.CameraAlt,
                                        contentDescription = "Change DP",
                                        tint = ImagineColors.VoidObsidian,
                                        modifier = Modifier.size(14.dp)
                                    )
                                }
                            }
                        }

                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = profile.displayName,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            if (profile.email.isNotBlank()) {
                                Text(
                                    text = profile.email,
                                    fontSize = 12.sp,
                                    color = ImagineColors.TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Spacer(modifier = Modifier.height(2.dp))
                            LiquidGlassPill(
                                backgroundColor = Color(0x2838BDF8),
                                borderColor = Color(0x5538BDF8),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 3.dp)
                            ) {
                                Text(
                                    text = profile.roleBadge,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = ImagineColors.CyanAccent
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = if (uploadingAvatar) "Uploading new avatar..." else "Tap avatar to upload a crisp gallery DP.",
                        fontSize = 11.sp,
                        color = ImagineColors.TextMuted
                    )
                }

                // Unique Sign-In ID Card
                LiquidGlassCard(cornerRadius = 22.dp, padding = PaddingValues(16.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Key,
                            contentDescription = null,
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "UNIQUE SIGN-IN ID",
                            fontSize = 11.sp,
                            letterSpacing = 1.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.CyanAccent
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color(0xBB07090F))
                            .border(1.dp, Color(0x4438BDF8), RoundedCornerShape(14.dp))
                            .padding(horizontal = 14.dp, vertical = 14.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = profile.friendCode.ifBlank { "Generating..." },
                            fontSize = 24.sp,
                            letterSpacing = 2.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        LiquidGlassPill(
                            backgroundColor = Color(0x2838BDF8),
                            borderColor = Color(0x6638BDF8),
                            onClick = if (profile.friendCode.isBlank()) null else {
                                {
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    cm?.setPrimaryClip(ClipData.newPlainText("Imaginé Sign-In ID", profile.friendCode))
                                    Toast.makeText(context, "Copied ${profile.friendCode}", Toast.LENGTH_SHORT).show()
                                }
                            },
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(vertical = 10.dp, horizontal = 12.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.ContentCopy,
                                    contentDescription = null,
                                    tint = ImagineColors.CyanAccent,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "Copy ID",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = ImagineColors.TextPrimary
                                )
                            }
                        }

                        LiquidGlassPill(
                            backgroundColor = Color(0xAA131B2E),
                            borderColor = ImagineColors.GlassBorderStrong,
                            onClick = if (rotatingId) null else {
                                {
                                    scope.launch {
                                        rotatingId = true
                                        statusError = null
                                        val res = api.rotateFriendCode()
                                        rotatingId = false
                                        if (res.profile != null) {
                                            onProfileUpdated(res.profile)
                                            Toast.makeText(context, "New ID: ${res.profile.friendCode}", Toast.LENGTH_SHORT).show()
                                        } else {
                                            statusError = res.error ?: "Could not rotate ID."
                                        }
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(vertical = 10.dp, horizontal = 12.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (rotatingId) {
                                    CircularProgressIndicator(
                                        color = ImagineColors.CyanAccent,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(15.dp)
                                    )
                                } else {
                                    Icon(
                                        imageVector = Icons.Rounded.Refresh,
                                        contentDescription = null,
                                        tint = ImagineColors.CyanAccent,
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "New ID",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = ImagineColors.TextPrimary
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Changes automatically on fresh Sign In, or tap New ID anytime.",
                        fontSize = 12.sp,
                        color = ImagineColors.TextSecondary
                    )
                }

                // Editable Profile Form
                LiquidGlassCard(cornerRadius = 22.dp, padding = PaddingValues(16.dp)) {
                    Text(
                        text = "EDIT PROFILE",
                        fontSize = 11.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF94A3B8)
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        ObsidianOutlinedField(
                            value = displayName,
                            onValueChange = { if (it.length <= 40) displayName = it },
                            label = "Display Name"
                        )
                        ObsidianOutlinedField(
                            value = bio,
                            onValueChange = { if (it.length <= 140) bio = it },
                            label = "Bio / Status",
                            singleLine = false
                        )
                        ObsidianOutlinedField(
                            value = favoritePlace,
                            onValueChange = { if (it.length <= 60) favoritePlace = it },
                            label = "Favorite Spot / Vibe"
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Button(
                        onClick = {
                            scope.launch {
                                savingProfile = true
                                statusError = null
                                val res = api.saveProfileDetails(displayName, bio, favoritePlace)
                                savingProfile = false
                                if (res.profile != null) {
                                    onProfileUpdated(res.profile)
                                    Toast.makeText(context, "Profile saved!", Toast.LENGTH_SHORT).show()
                                } else {
                                    statusError = res.error ?: "Could not save profile changes."
                                }
                            }
                        },
                        enabled = !savingProfile && displayName.trim().length >= 2,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ImagineColors.CyanAccent,
                            contentColor = ImagineColors.VoidObsidian
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        if (savingProfile) {
                            CircularProgressIndicator(
                                color = ImagineColors.VoidObsidian,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Text("Save Changes", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                }
            } else {
                // Signed-Out Card
                LiquidGlassCard(cornerRadius = 24.dp, elevated = true, padding = PaddingValues(20.dp)) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ImagineLogoBadge(size = 54.dp)
                        Text(
                            text = "Sign In to Imaginé",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                        Text(
                            text = "Create your account to host private Watch Rooms, upload your gallery DP, get a rotating Friend ID, and unlock private on-device DMs.",
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            color = ImagineColors.TextSecondary
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Button(
                            onClick = onOpenAuthModal,
                            shape = RoundedCornerShape(999.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = ImagineColors.CyanAccent,
                                contentColor = ImagineColors.VoidObsidian
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Login, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Sign In / Create Account", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                }
            }

            // Storage & Native Architecture Summary
            LiquidGlassCard(cornerRadius = 20.dp, padding = PaddingValues(16.dp)) {
                Text(
                    text = "PRIVACY & ENGINE",
                    fontSize = 11.sp,
                    letterSpacing = 1.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF94A3B8)
                )
                Spacer(modifier = Modifier.height(10.dp))

                InfoRow(
                    icon = Icons.Rounded.Shield,
                    label = "DM & Moments Storage",
                    value = "100% On-Device (0 KB cloud)"
                )
                HorizontalDivider(
                    color = ImagineColors.GlassBorder,
                    modifier = Modifier.padding(vertical = 8.dp)
                )
                InfoRow(
                    icon = Icons.Rounded.Smartphone,
                    label = "Playback Engine",
                    value = "Media3 ExoPlayer + HLS"
                )
                HorizontalDivider(
                    color = ImagineColors.GlassBorder,
                    modifier = Modifier.padding(vertical = 8.dp)
                )
                InfoRow(
                    icon = Icons.Rounded.Info,
                    label = "Voice Seats",
                    value = "Native LiveKit Audio"
                )
            }

            if (isSignedIn) {
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            signingOut = true
                            api.logout()
                            signingOut = false
                            onProfileUpdated(null)
                            Toast.makeText(context, "Signed out", Toast.LENGTH_SHORT).show()
                        }
                    },
                    enabled = !signingOut,
                    shape = RoundedCornerShape(999.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, Color(0x66FB7185)),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = Color(0x1AFB7185),
                        contentColor = ImagineColors.CoralRose
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Logout,
                        contentDescription = null,
                        tint = ImagineColors.CoralRose,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = if (signingOut) "Signing Out..." else "Sign Out",
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        color = ImagineColors.CoralRose
                    )
                }
            }

            // Version Card
            LiquidGlassCard(cornerRadius = 18.dp, padding = PaddingValues(14.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    ImagineLogoBadge(size = 38.dp)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Imaginé Native Android v2.1.0",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                        Text(
                            text = "Private Cinema • WatchTogether",
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                    }
                    LiquidGlassPill(
                        backgroundColor = Color(0x2222C55E),
                        borderColor = Color(0x5522C55E),
                        contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = "Native",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.MintGlow
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun InfoRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    value: String
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = ImagineColors.CyanAccent,
                modifier = Modifier.size(16.dp)
            )
            Text(label, fontSize = 13.sp, color = ImagineColors.TextSecondary)
        }
        Text(
            text = value,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = ImagineColors.TextPrimary
        )
    }
}

@Composable
private fun ObsidianOutlinedField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    singleLine: Boolean = true,
    leadingIcon: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = singleLine,
        maxLines = if (singleLine) 1 else 3,
        label = { Text(label, fontSize = 12.sp) },
        leadingIcon = leadingIcon,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = ImagineColors.TextPrimary,
            unfocusedTextColor = ImagineColors.TextPrimary,
            focusedContainerColor = Color(0xAA0D1322),
            unfocusedContainerColor = Color(0x770D1322),
            focusedBorderColor = ImagineColors.CyanAccent,
            unfocusedBorderColor = ImagineColors.GlassBorderStrong,
            focusedLabelColor = ImagineColors.CyanAccent,
            unfocusedLabelColor = ImagineColors.TextSecondary,
            cursorColor = ImagineColors.CyanAccent
        ),
        shape = RoundedCornerShape(16.dp),
        modifier = modifier.fillMaxWidth()
    )
}
