package com.imagine.app.ui.screens

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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

private data class FeatureHighlight(
    val icon: ImageVector,
    val title: String,
    val description: String,
    val accent: Color
)

private val HOME_FEATURES = listOf(
    FeatureHighlight(
        icon = Icons.Rounded.Sync,
        title = "Frame-Locked Sync",
        description = "Every play, pause, and seek stays aligned across Android, iPhone, and web.",
        accent = Color(0xFF38BDF8)
    ),
    FeatureHighlight(
        icon = Icons.Rounded.Mic,
        title = "Native LiveKit Voice",
        description = "12 interactive seats with background microphone keepalive and active wave rings.",
        accent = Color(0xFF22C55E)
    ),
    FeatureHighlight(
        icon = Icons.Rounded.CameraAlt,
        title = "Gallery Photos & Vault",
        description = "Send crisp phone photos with captions and custom gallery stickers straight to chat.",
        accent = Color(0xFFF472B6)
    ),
    FeatureHighlight(
        icon = Icons.Rounded.Lock,
        title = "Private Screening ID",
        description = "Rooms require generated WT-XXXX codes with host-enforced playback control.",
        accent = Color(0xFFA855F7)
    )
)

private val ROOM_NAME_PRESETS = listOf(
    "Late Night Cinema",
    "Movie Night",
    "Cozy Premiere"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    api: ApiClient,
    profile: UserProfile?,
    sessionChecked: Boolean,
    authSheetOpen: Boolean,
    onSetAuthSheetOpen: (Boolean) -> Unit,
    onProfileUpdated: (UserProfile?) -> Unit,
    onEnterRoom: (WatchRoomRecord, DemoMovie, Boolean) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    var createOpen by remember { mutableStateOf(false) }
    var joinOpen by remember { mutableStateOf(false) }
    var pendingAfterAuth by remember { mutableStateOf<String?>(null) }
    var whisperDecoded by remember { mutableStateOf(false) }

    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    Box(modifier = Modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .verticalScroll(scrollState)
                .padding(horizontal = 18.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            // Top App Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    ImagineLogoBadge(size = 34.dp)
                    Column {
                        Text(
                            text = "Imaginé",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                        Text(
                            text = "WatchTogether Android",
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                    }
                }

                LiquidGlassPill(
                    onClick = { onSetAuthSheetOpen(true) },
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    if (isSignedIn && profile != null) {
                        UserAvatarView(
                            avatarUrl = profile.avatarUrl,
                            initials = profile.initials,
                            size = 24.dp,
                            fontSizeSp = 10
                        )
                        Text(
                            text = profile.displayName,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Person,
                            contentDescription = null,
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = if (sessionChecked) "Sign In" else "...",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White
                        )
                    }
                }
            }

            // Hero Dedication Pill + Display Title
            LiquidGlassPill(
                backgroundColor = Color(0x661E1430),
                borderColor = Color(0x4DFB7185),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Favorite,
                    contentDescription = null,
                    tint = ImagineColors.CoralRose,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = "Made with the love of Kalpana",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = Color(0xFFFFE4E6)
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Your friends.\nYour movie night.",
                    fontSize = 34.sp,
                    lineHeight = 38.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
                Text(
                    text = "Native hardware playback, LiveKit voice seats, gallery photo chat, and real-time room sync — built seamlessly between Android and iPhone.",
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                    color = ImagineColors.TextSecondary
                )
            }

            // Primary Room Actions
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Button(
                    onClick = {
                        if (isSignedIn) {
                            createOpen = true
                        } else {
                            pendingAfterAuth = "create"
                            onSetAuthSheetOpen(true)
                        }
                    },
                    shape = RoundedCornerShape(999.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.White,
                        contentColor = ImagineColors.VoidObsidian
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(50.dp)
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Create Room", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }

                OutlinedButton(
                    onClick = { joinOpen = true },
                    shape = RoundedCornerShape(999.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, ImagineColors.GlassBorderStrong),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = Color(0x99111829),
                        contentColor = Color.White
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(50.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Login, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Join Room", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }
            }

            // Cryptic Love Whisper Card
            LiquidGlassCard(cornerRadius = 22.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "I WILL TELL YOU THE THING",
                        fontSize = 11.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ImagineColors.CyanAccent
                    )
                    LiquidGlassPill(
                        onClick = { whisperDecoded = !whisperDecoded },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = if (whisperDecoded) "Seal whisper" else "Decode whisper",
                            fontSize = 11.sp,
                            color = Color.White
                        )
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = if (whisperDecoded) {
                        "\"Even across miles and screens, every late-night film, quiet conversation, and shared laugh belongs under one quiet sky — always built with love for Kalpana.\""
                    } else {
                        "\"One quiet theater waiting behind a private room code — tap Decode whisper whenever you miss movie night.\""
                    },
                    fontSize = 13.sp,
                    fontStyle = FontStyle.Italic,
                    lineHeight = 19.sp,
                    color = Color(0xFFE4E4E7)
                )
            }

            // Theater Preview Card
            LiquidGlassCard(
                cornerRadius = 24.dp,
                modifier = Modifier.clickable {
                    if (isSignedIn) createOpen = true else {
                        pendingAfterAuth = "create"
                        onSetAuthSheetOpen(true)
                    }
                }
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ImagineLogoBadge(size = 28.dp)
                        Column {
                            Text("Private Screening Pass", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            Text("ExoPlayer • LiveKit Voice • Instant Photos", fontSize = 11.sp, color = ImagineColors.TextSecondary)
                        }
                    }
                    LiquidGlassPill(backgroundColor = Color(0x2222C55E), borderColor = Color(0x5522C55E)) {
                        Text("Native Engine", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = ImagineColors.MintGlow)
                    }
                }
            }

            // Snap Feature Carousel
            val pagerState = rememberPagerState(pageCount = { HOME_FEATURES.size })
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "BUILT FOR MOVIE NIGHT",
                    fontSize = 11.sp,
                    letterSpacing = 1.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ImagineColors.CyanAccent
                )
                HorizontalPager(
                    state = pagerState,
                    contentPadding = PaddingValues(end = 24.dp),
                    pageSpacing = 12.dp
                ) { page ->
                    val feat = HOME_FEATURES[page]
                    LiquidGlassCard(
                        cornerRadius = 20.dp,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(feat.accent.copy(alpha = 0.16f))
                                .border(1.dp, feat.accent.copy(alpha = 0.4f), RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(feat.icon, contentDescription = null, tint = feat.accent, modifier = Modifier.size(20.dp))
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(feat.title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(feat.description, fontSize = 13.sp, lineHeight = 18.sp, color = ImagineColors.TextSecondary)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    repeat(HOME_FEATURES.size) { index ->
                        val active = pagerState.currentPage == index
                        Box(
                            modifier = Modifier
                                .padding(horizontal = 4.dp)
                                .height(6.dp)
                                .width(if (active) 20.dp else 6.dp)
                                .clip(CircleShape)
                                .background(if (active) ImagineColors.CyanAccent else Color(0x44FFFFFF))
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
        }

        if (authSheetOpen) {
            AccountAuthSheet(
                api = api,
                profile = profile,
                onDismiss = {
                    pendingAfterAuth = null
                    onSetAuthSheetOpen(false)
                },
                onAuthenticated = { nextProfile ->
                    onProfileUpdated(nextProfile)
                    onSetAuthSheetOpen(false)
                    if (pendingAfterAuth == "create") {
                        pendingAfterAuth = null
                        createOpen = true
                    }
                },
                onSignedOut = {
                    onProfileUpdated(null)
                    onSetAuthSheetOpen(false)
                }
            )
        }

        if (createOpen) {
            CreateRoomSheet(
                api = api,
                onDismiss = { createOpen = false },
                onCreated = { room, initialMovie ->
                    createOpen = false
                    onEnterRoom(room, initialMovie, true)
                },
                onRequireSignIn = {
                    createOpen = false
                    pendingAfterAuth = "create"
                    onSetAuthSheetOpen(true)
                }
            )
        }

        if (joinOpen) {
            JoinRoomSheet(
                api = api,
                onDismiss = { joinOpen = false },
                onJoined = { room, initialMovie ->
                    joinOpen = false
                    onEnterRoom(room, initialMovie, room.hostId == profile?.id)
                }
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AccountAuthSheet(
    api: ApiClient,
    profile: UserProfile?,
    onDismiss: () -> Unit,
    onAuthenticated: (UserProfile) -> Unit,
    onSignedOut: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    var isSignup by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var displayName by remember(profile) { mutableStateOf(profile?.displayName ?: "") }
    var bio by remember(profile) { mutableStateOf(profile?.bio ?: "") }
    var favoritePlace by remember(profile) { mutableStateOf(profile?.favoritePlace ?: "") }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            errorMsg = null
            val prepared = MediaUploadHelper.prepareImageBytes(context, uri, maxDimension = 512, roundedSticker = false)
            if (prepared == null) {
                errorMsg = "Could not process selected photo."
                busy = false
                return@launch
            }
            val result = api.uploadAvatar(prepared.bytes, prepared.mimeType, prepared.fileName)
            busy = false
            if (result.profile != null) {
                Toast.makeText(context, "Profile picture updated!", Toast.LENGTH_SHORT).show()
                onAuthenticated(result.profile)
            } else {
                errorMsg = result.error ?: "Avatar upload failed."
            }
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
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (isSignedIn) "Account & Profile" else if (isSignup) "Create Account" else "Sign In to Imaginé",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            if (!errorMsg.isNullOrBlank()) {
                Text(text = errorMsg.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
            }

            if (isSignedIn && profile != null) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    UserAvatarView(avatarUrl = profile.avatarUrl, initials = profile.initials, size = 56.dp, fontSizeSp = 16)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(profile.displayName, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        if (profile.email.isNotBlank()) {
                            Text(profile.email, fontSize = 12.sp, color = ImagineColors.TextSecondary)
                        }
                    }
                    LiquidGlassPill(
                        onClick = {
                            avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                    ) {
                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(15.dp))
                        Text("Change DP", fontSize = 12.sp, color = Color.White)
                    }
                }

                DarkField(value = displayName, onValueChange = { displayName = it }, label = "Display Name")
                DarkField(value = bio, onValueChange = { bio = it }, label = "Bio / Status")
                DarkField(value = favoritePlace, onValueChange = { favoritePlace = it }, label = "Favorite Place")

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            scope.launch {
                                busy = true
                                val resp = api.saveProfileDetails(displayName, bio, favoritePlace)
                                busy = false
                                if (resp.profile != null) {
                                    onAuthenticated(resp.profile)
                                } else {
                                    errorMsg = resp.error
                                }
                            }
                        },
                        enabled = !busy && displayName.trim().length >= 2,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian),
                        modifier = Modifier.weight(1f).height(46.dp)
                    ) {
                        Text(if (busy) "Saving..." else "Save Profile", fontWeight = FontWeight.Bold)
                    }

                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                busy = true
                                api.logout()
                                busy = false
                                onSignedOut()
                            }
                        },
                        enabled = !busy,
                        shape = RoundedCornerShape(999.dp),
                        modifier = Modifier.height(46.dp)
                    ) {
                        Icon(Icons.Rounded.Logout, contentDescription = null, tint = ImagineColors.CoralRose, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Sign Out", color = ImagineColors.CoralRose)
                    }
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    LiquidGlassPill(
                        backgroundColor = if (!isSignup) Color.White else Color(0x66161F34),
                        onClick = { isSignup = false; errorMsg = null },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Sign In", fontWeight = FontWeight.SemiBold, color = if (!isSignup) ImagineColors.VoidObsidian else Color.White)
                    }
                    LiquidGlassPill(
                        backgroundColor = if (isSignup) Color.White else Color(0x66161F34),
                        onClick = { isSignup = true; errorMsg = null },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Create Account", fontWeight = FontWeight.SemiBold, color = if (isSignup) ImagineColors.VoidObsidian else Color.White)
                    }
                }

                if (isSignup) {
                    DarkField(value = displayName, onValueChange = { displayName = it }, label = "Your Name (e.g. Kalpana)")
                }
                DarkField(value = email, onValueChange = { email = it }, label = "Email")
                DarkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password (6+ characters)",
                    isPassword = true
                )

                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            errorMsg = null
                            val res = if (isSignup) {
                                api.signup(email, password, displayName)
                            } else {
                                api.login(email, password)
                            }
                            busy = false
                            if (res.profile != null) {
                                onAuthenticated(res.profile)
                            } else {
                                errorMsg = res.error ?: "Authentication failed."
                            }
                        }
                    },
                    enabled = !busy && email.isNotBlank() && password.length >= 6,
                    shape = RoundedCornerShape(999.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian),
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    if (busy) {
                        CircularProgressIndicator(color = ImagineColors.VoidObsidian, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    } else {
                        Text(if (isSignup) "Create Account & Continue" else "Sign In", fontWeight = FontWeight.Bold)
                    }
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CreateRoomSheet(
    api: ApiClient,
    onDismiss: () -> Unit,
    onCreated: (WatchRoomRecord, DemoMovie) -> Unit,
    onRequireSignIn: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var roomName by remember { mutableStateOf("Late Night Cinema") }
    var sourceTab by remember { mutableStateOf(0) } // 0 = Presets, 1 = YouTube, 2 = Inside Room
    var selectedPreset by remember { mutableStateOf(CatalogMovies.ALL.first()) }
    var youtubeInput by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Create Screening Room", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            DarkField(value = roomName, onValueChange = { if (it.length <= 40) roomName = it }, label = "Room Name")

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                ROOM_NAME_PRESETS.forEach { preset ->
                    LiquidGlassPill(
                        backgroundColor = if (roomName == preset) Color(0x3338BDF8) else Color(0x66161F34),
                        borderColor = if (roomName == preset) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                        onClick = { roomName = preset },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                    ) {
                        Text(preset, fontSize = 11.sp, color = Color.White)
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                listOf("Presets", "YouTube Link", "Choose Inside").forEachIndexed { idx, label ->
                    LiquidGlassPill(
                        backgroundColor = if (sourceTab == idx) Color.White else Color(0x66161F34),
                        onClick = { sourceTab = idx; errorMsg = null },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = if (sourceTab == idx) ImagineColors.VoidObsidian else Color.White)
                    }
                }
            }

            when (sourceTab) {
                0 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        CatalogMovies.ALL.forEach { mv ->
                            val selected = selectedPreset.id == mv.id
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(if (selected) Color(0x2838BDF8) else Color(0x55131B2E))
                                    .border(1.dp, if (selected) ImagineColors.CyanAccent else ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                    .clickable { selectedPreset = mv }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Rounded.Movie, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(18.dp))
                                    Column {
                                        Text(mv.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                        Text(mv.subtitle, fontSize = 11.sp, color = ImagineColors.TextSecondary)
                                    }
                                }
                                if (selected) {
                                    Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
                1 -> {
                    DarkField(
                        value = youtubeInput,
                        onValueChange = { youtubeInput = it },
                        label = "Paste YouTube URL or 11-char ID"
                    )
                }
                else -> {
                    Text(
                        text = "Starts with the featured theater film — switch to Cloud Upload, Local Video, YouTube, or Cinema anytime inside the room.",
                        fontSize = 12.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
            }

            AnimatedVisibility(visible = !errorMsg.isNullOrBlank()) {
                Text(errorMsg.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
            }

            Button(
                onClick = {
                    val cleanName = roomName.trim()
                    if (cleanName.length < 2) {
                        errorMsg = "Enter at least 2 characters for the room name."
                        return@Button
                    }
                    val chosenMovie = if (sourceTab == 1) {
                        val ytId = extractYouTubeId(youtubeInput)
                        if (ytId == null) {
                            errorMsg = "Enter a valid YouTube URL or video ID."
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
                        busy = true
                        errorMsg = null
                        val res = api.createRoom(cleanName, chosenMovie)
                        busy = false
                        if (res.statusCode == 401) {
                            onRequireSignIn()
                            return@launch
                        }
                        if (res.room != null) {
                            onCreated(res.room, chosenMovie)
                        } else {
                            errorMsg = res.error ?: "Could not create room."
                        }
                    }
                },
                enabled = !busy,
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian),
                modifier = Modifier.fillMaxWidth().height(48.dp)
            ) {
                if (busy) {
                    CircularProgressIndicator(color = ImagineColors.VoidObsidian, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Text("Generate Room ID & Enter", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun JoinRoomSheet(
    api: ApiClient,
    onDismiss: () -> Unit,
    onJoined: (WatchRoomRecord, DemoMovie) -> Unit
) {
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var codeInput by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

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
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Join Private Room", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            DarkField(
                value = codeInput,
                onValueChange = { codeInput = it.uppercase().replace(Regex("[^A-Z0-9-]"), "").take(16); errorMsg = null },
                label = "Room Code (e.g. WT-8492)"
            )

            AnimatedVisibility(visible = !errorMsg.isNullOrBlank()) {
                Text(errorMsg.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
            }

            Button(
                onClick = {
                    val normalized = codeInput.trim().uppercase().let {
                        if (it.matches(Regex("^[A-Z0-9]{4}$"))) "WT-$it" else it
                    }
                    if (!normalized.matches(Regex("^WT-[A-Z0-9]{4,8}$"))) {
                        errorMsg = "Enter a valid room code such as WT-8492."
                        return@Button
                    }
                    scope.launch {
                        busy = true
                        errorMsg = null
                        val res = api.lookupRoom(normalized)
                        busy = false
                        if (res.room != null && res.room.isActive) {
                            val movie = CatalogMovies.ALL.firstOrNull { it.id == res.room.movieId } ?: CatalogMovies.ALL.first()
                            onJoined(res.room, movie)
                        } else {
                            errorMsg = res.error ?: "No active room found for $normalized."
                        }
                    }
                },
                enabled = !busy && codeInput.trim().length >= 4,
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = ImagineColors.VoidObsidian),
                modifier = Modifier.fillMaxWidth().height(48.dp)
            ) {
                if (busy) {
                    CircularProgressIndicator(color = ImagineColors.VoidObsidian, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Text("Verify & Join Room", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
fun DarkField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    isPassword: Boolean = false,
    modifier: Modifier = Modifier
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = true,
        label = { Text(label, fontSize = 12.sp) },
        visualTransformation = if (isPassword) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = Color.White,
            unfocusedTextColor = Color.White,
            focusedContainerColor = Color(0x880D1322),
            unfocusedContainerColor = Color(0x660D1322),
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
