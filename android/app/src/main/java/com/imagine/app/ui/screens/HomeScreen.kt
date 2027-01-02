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
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ChatBubble
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.MeetingRoom
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.imagine.app.R
import com.imagine.app.data.ApiClient
import com.imagine.app.data.InboxLocalStore
import com.imagine.app.data.MediaUploadHelper
import com.imagine.app.model.CatalogMovies
import com.imagine.app.model.CinemaSearchItem
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.FriendContact
import com.imagine.app.model.UserProfile
import com.imagine.app.model.VideoSourceType
import com.imagine.app.model.WatchRoomRecord
import com.imagine.app.model.extractYouTubeId
import com.imagine.app.model.toDemoMovie
import com.imagine.app.realtime.AppInboxRealtimeClient
import com.imagine.app.ui.components.ImagineLogoBadge
import com.imagine.app.ui.components.ImagineObsidianBackdrop
import com.imagine.app.ui.components.LiquidGlassPill
import com.imagine.app.ui.components.UserAvatarView
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.launch

enum class AppTab {
    HOME,
    DISCOVER,
    ROOMS,
    INBOX,
    SETTINGS
}

private data class NavTabItem(
    val tab: AppTab,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector
)

private val NAV_TABS = listOf(
    NavTabItem(AppTab.HOME, "Home", Icons.Rounded.Home, Icons.Outlined.Home),
    NavTabItem(AppTab.DISCOVER, "Discover", Icons.Rounded.Explore, Icons.Outlined.Explore),
    NavTabItem(AppTab.ROOMS, "Rooms", Icons.Rounded.MeetingRoom, Icons.Outlined.MeetingRoom),
    NavTabItem(AppTab.INBOX, "Inbox", Icons.Rounded.ChatBubble, Icons.Outlined.ChatBubbleOutline),
    NavTabItem(AppTab.SETTINGS, "Settings", Icons.Rounded.Settings, Icons.Outlined.Settings)
)

private data class PendingCreateAction(
    val sourceTab: Int = 0,
    val preselectedMovie: DemoMovie? = null
)

private val ROOM_NAME_PRESETS = listOf(
    "Late Night Cinema",
    "Movie Night",
    "Cozy Premiere"
)

private val IcySkyCyan = Color(0xFF7DD3FC)
private val SlateSecondary = Color(0xFF94A3B8)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    api: ApiClient,
    profile: UserProfile?,
    sessionChecked: Boolean,
    activeTab: AppTab,
    onSelectTab: (AppTab) -> Unit,
    authSheetOpen: Boolean,
    onSetAuthSheetOpen: (Boolean) -> Unit,
    onProfileUpdated: (UserProfile?) -> Unit,
    onEnterRoom: (WatchRoomRecord, DemoMovie, Boolean) -> Unit,
    inboxStore: InboxLocalStore,
    inboxClient: AppInboxRealtimeClient,
    unreadInboxCount: Int
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var createOpen by remember { mutableStateOf(false) }
    var createInitialSourceTab by remember { mutableIntStateOf(0) }
    var createPreselectedMovie by remember { mutableStateOf<DemoMovie?>(null) }
    var joinOpen by remember { mutableStateOf(false) }
    var pendingCreateAfterAuth by remember { mutableStateOf<PendingCreateAction?>(null) }
    var creatingInviteRoom by remember { mutableStateOf(false) }

    var trendingItems by remember { mutableStateOf<List<CinemaSearchItem>>(emptyList()) }
    var trendingLoading by remember { mutableStateOf(true) }

    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    LaunchedEffect(Unit) {
        trendingLoading = true
        trendingItems = api.fetchTrendingCinema()
        trendingLoading = false
    }

    fun requestCreateRoom(sourceTab: Int = 0, movie: DemoMovie? = null) {
        if (isSignedIn) {
            createInitialSourceTab = sourceTab
            createPreselectedMovie = movie
            createOpen = true
        } else {
            pendingCreateAfterAuth = PendingCreateAction(sourceTab = sourceTab, preselectedMovie = movie)
            onSetAuthSheetOpen(true)
        }
    }

    fun joinRoomByCode(rawCode: String) {
        val normalized = rawCode.trim().uppercase().let {
            if (it.matches(Regex("^[A-Z0-9]{4}$"))) "WT-$it" else it
        }
        if (normalized.isEmpty()) {
            Toast.makeText(context, "Invalid room code.", Toast.LENGTH_SHORT).show()
            return
        }
        scope.launch {
            val lookup = api.lookupRoom(normalized)
            val found = lookup.room
            if (found != null && found.isActive) {
                val movie = CatalogMovies.ALL.firstOrNull { it.id == found.movieId } ?: CatalogMovies.ALL.first()
                onEnterRoom(found, movie, found.hostId == profile?.id)
            } else {
                Toast.makeText(
                    context,
                    lookup.error ?: "No active room found for $normalized.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    fun createRoomAndInviteFriend(friend: FriendContact) {
        if (!isSignedIn) {
            onSetAuthSheetOpen(true)
            return
        }
        if (creatingInviteRoom) return
        creatingInviteRoom = true
        scope.launch {
            val defaultMovie = CatalogMovies.ALL.first()
            val res = api.createRoom("Private Screening", defaultMovie)
            if (res.statusCode == 401) {
                creatingInviteRoom = false
                onSetAuthSheetOpen(true)
                return@launch
            }
            val room = res.room
            if (room != null) {
                val delivered = try {
                    inboxClient.sendDirectMessage(
                        targetFriend = friend,
                        text = "Join our movie night!",
                        roomInviteCode = room.roomCode,
                        roomInviteName = room.roomName
                    ).delivered
                } catch (_: Exception) {
                    false
                }
                creatingInviteRoom = false
                Toast.makeText(
                    context,
                    if (delivered) {
                        "Invite ${room.roomCode} sent to ${friend.displayName}!"
                    } else {
                        "Invite ${room.roomCode} queued for ${friend.displayName}."
                    },
                    Toast.LENGTH_SHORT
                ).show()
                onEnterRoom(room, defaultMovie, true)
            } else {
                creatingInviteRoom = false
                Toast.makeText(
                    context,
                    res.error ?: "Could not create invite room.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(modifier = Modifier.fillMaxSize()) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {
                when (activeTab) {
                    AppTab.HOME -> {
                        HomeTabContent(
                            profile = profile,
                            sessionChecked = sessionChecked,
                            isSignedIn = isSignedIn,
                            unreadInboxCount = unreadInboxCount,
                            trendingItems = trendingItems,
                            trendingLoading = trendingLoading,
                            onOpenInbox = { onSelectTab(AppTab.INBOX) },
                            onOpenDiscover = { onSelectTab(AppTab.DISCOVER) },
                            onOpenAuth = { onSetAuthSheetOpen(true) },
                            onCreateRoom = { requestCreateRoom(sourceTab = 0, movie = null) },
                            onCreateYouTubeRoom = { requestCreateRoom(sourceTab = 1, movie = null) },
                            onCreateRoomWithMovie = { movie -> requestCreateRoom(sourceTab = 0, movie = movie) },
                            onJoinRoom = { joinOpen = true }
                        )
                    }

                    AppTab.DISCOVER -> {
                        DiscoverScreen(
                            api = api,
                            inboxStore = inboxStore,
                            profile = profile,
                            onCreateRoomWithMovie = { movie -> requestCreateRoom(sourceTab = 0, movie = movie) },
                            onJoinRoomCode = { code -> joinRoomByCode(code) },
                            onRequireSignIn = { onSetAuthSheetOpen(true) },
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    AppTab.ROOMS -> {
                        RoomsTabScreen(
                            api = api,
                            profile = profile,
                            onRequireSignIn = { onSetAuthSheetOpen(true) },
                            onEnterRoom = onEnterRoom,
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    AppTab.INBOX -> {
                        InboxScreen(
                            api = api,
                            profile = profile,
                            inboxStore = inboxStore,
                            inboxClient = inboxClient,
                            onRequireSignIn = { onSetAuthSheetOpen(true) },
                            onJoinRoomCode = { code -> joinRoomByCode(code) },
                            onCreateRoomForFriend = { friend -> createRoomAndInviteFriend(friend) },
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    AppTab.SETTINGS -> {
                        SettingsTabScreen(
                            api = api,
                            profile = profile,
                            onOpenAuthModal = { onSetAuthSheetOpen(true) },
                            onProfileUpdated = onProfileUpdated,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                }
            }

            ImagineBottomNavDock(
                activeTab = activeTab,
                unreadInboxCount = unreadInboxCount,
                onSelectTab = onSelectTab
            )
        }

        if (authSheetOpen) {
            AccountAuthSheet(
                api = api,
                profile = profile,
                onDismiss = {
                    pendingCreateAfterAuth = null
                    onSetAuthSheetOpen(false)
                },
                onAuthenticated = { nextProfile ->
                    onProfileUpdated(nextProfile)
                    onSetAuthSheetOpen(false)
                    val pending = pendingCreateAfterAuth
                    pendingCreateAfterAuth = null
                    if (pending != null) {
                        createInitialSourceTab = pending.sourceTab
                        createPreselectedMovie = pending.preselectedMovie
                        createOpen = true
                    }
                },
                onProfileChanged = { nextProfile ->
                    onProfileUpdated(nextProfile)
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
                initialSourceTab = createInitialSourceTab,
                preselectedMovie = createPreselectedMovie,
                onDismiss = {
                    createOpen = false
                    createPreselectedMovie = null
                },
                onCreated = { room, initialMovie ->
                    createOpen = false
                    createPreselectedMovie = null
                    onEnterRoom(room, initialMovie, true)
                },
                onRequireSignIn = {
                    val savedSource = createInitialSourceTab
                    val savedMovie = createPreselectedMovie
                    createOpen = false
                    pendingCreateAfterAuth = PendingCreateAction(sourceTab = savedSource, preselectedMovie = savedMovie)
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

@Composable
private fun HomeTabContent(
    profile: UserProfile?,
    sessionChecked: Boolean,
    isSignedIn: Boolean,
    unreadInboxCount: Int,
    trendingItems: List<CinemaSearchItem>,
    trendingLoading: Boolean,
    onOpenInbox: () -> Unit,
    onOpenDiscover: () -> Unit,
    onOpenAuth: () -> Unit,
    onCreateRoom: () -> Unit,
    onCreateYouTubeRoom: () -> Unit,
    onCreateRoomWithMovie: (DemoMovie) -> Unit,
    onJoinRoom: () -> Unit
) {
    val scrollState = rememberScrollState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scrollState)
    ) {
        // Hero Visual Stage with Compact Header overlaid on obsidian fade
        Box(modifier = Modifier.fillMaxWidth()) {
            Image(
                painter = painterResource(id = R.drawable.hero_movie_night),
                contentDescription = "Friends watching a movie together",
                contentScale = ContentScale.Crop,
                alignment = Alignment.CenterEnd,
                modifier = Modifier.matchParentSize()
            )

            // Horizontal obsidian fade so left headline pops crisply
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.horizontalGradient(
                            0.0f to Color(0xF507090F),
                            0.36f to Color(0xCC07090F),
                            0.62f to Color(0x4007090F),
                            1.0f to Color(0x1007090F)
                        )
                    )
            )

            // Top + bottom vertical fade seamlessly blending into #07090F
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            0.0f to Color(0xD807090F),
                            0.24f to Color.Transparent,
                            0.68f to Color(0x2807090F),
                            1.0f to ImagineColors.VoidObsidian
                        )
                    )
            )

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
            ) {
                // Compact Top App Header (strictly no subtitle / dedication here)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ImagineLogoBadge(size = 34.dp)
                        Text(
                            text = "Imaginé",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.4).sp,
                            color = Color.White
                        )
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        // Instagram-style DM Inbox Circle
                        Box(
                            modifier = Modifier.size(42.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xC20D1322))
                                    .border(1.dp, Color(0x2BFFFFFF), CircleShape)
                                    .clickable(onClick = onOpenInbox),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.Send,
                                    contentDescription = "Inbox",
                                    tint = Color.White,
                                    modifier = Modifier
                                        .size(18.dp)
                                        .offset(x = 1.dp, y = (-1).dp)
                                        .graphicsLayer { rotationZ = -24f }
                                )
                            }

                            if (unreadInboxCount > 0) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = 1.dp, y = 1.dp)
                                        .height(17.dp)
                                        .widthIn(min = 17.dp)
                                        .clip(CircleShape)
                                        .background(ImagineColors.CoralRose)
                                        .border(1.5.dp, ImagineColors.VoidObsidian, CircleShape)
                                        .padding(horizontal = 4.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = if (unreadInboxCount > 99) "99+" else unreadInboxCount.toString(),
                                        fontSize = 9.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White
                                    )
                                }
                            }
                        }

                        // Profile / DP Circle Button
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .clickable(onClick = onOpenAuth),
                            contentAlignment = Alignment.Center
                        ) {
                            if (isSignedIn && profile != null) {
                                UserAvatarView(
                                    avatarUrl = profile.avatarUrl,
                                    initials = profile.initials,
                                    size = 38.dp,
                                    fontSizeSp = 13,
                                    modifier = Modifier.border(
                                        width = 1.25.dp,
                                        color = Color(0x7038BDF8),
                                        shape = CircleShape
                                    )
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .background(Color(0xC20D1322))
                                        .border(1.dp, Color(0x2BFFFFFF), CircleShape),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Person,
                                        contentDescription = if (sessionChecked) "Sign In" else "Account",
                                        tint = Color(0xFFE2E8F0),
                                        modifier = Modifier.size(19.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(52.dp))

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 18.dp, end = 18.dp, bottom = 20.dp)
                ) {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(color = Color.White, fontWeight = FontWeight.ExtraBold)) {
                                append("Your friends.\nYour ")
                            }
                            withStyle(SpanStyle(color = IcySkyCyan, fontWeight = FontWeight.ExtraBold)) {
                                append("movie night.")
                            }
                        },
                        fontSize = 31.sp,
                        lineHeight = 35.sp,
                        letterSpacing = (-0.7).sp
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Watch together, talk, and make every moment special.",
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        color = ImagineColors.TextSecondary,
                        modifier = Modifier.widthIn(max = 224.dp)
                    )
                }
            }
        }

        // Primary Room CTA Row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Button(
                onClick = onCreateRoom,
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color.White,
                    contentColor = ImagineColors.VoidObsidian
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.PlayArrow,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Create a Room",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            OutlinedButton(
                onClick = onJoinRoom,
                shape = RoundedCornerShape(999.dp),
                border = BorderStroke(1.dp, ImagineColors.GlassBorderStrong),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = Color(0xCC0D1322),
                    contentColor = Color.White
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.Login,
                    contentDescription = null,
                    tint = Color(0xFFCBD5E1),
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Join a Room",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        Spacer(modifier = Modifier.height(18.dp))

        // 2x2 Quick Bento Grid
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                HomeBentoCard(
                    artResId = R.drawable.art_clapper,
                    title = "Watch Movies\nTogether",
                    subtitle = "Your favourite movies, with your people.",
                    onClick = onOpenDiscover,
                    modifier = Modifier.weight(1f)
                )
                HomeBentoCard(
                    artResId = R.drawable.art_youtube,
                    title = "Watch YouTube\nTogether",
                    subtitle = "Any video, any vibe.",
                    onClick = onCreateYouTubeRoom,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                HomeBentoCard(
                    artResId = R.drawable.art_mic,
                    title = "Talk with\nFriends",
                    subtitle = "Voice chat while watching.",
                    onClick = onCreateRoom,
                    modifier = Modifier.weight(1f)
                )
                HomeBentoCard(
                    artResId = R.drawable.art_emoji,
                    title = "Chat &\nReact",
                    subtitle = "Send messages, react with emojis.",
                    onClick = onOpenInbox,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        Spacer(modifier = Modifier.height(22.dp))

        // Trending Together Carousel
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.LocalFireDepartment,
                    contentDescription = null,
                    tint = ImagineColors.CyanAccent,
                    modifier = Modifier.size(19.dp)
                )
                Text(
                    text = "Trending Together",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
            }

            LiquidGlassPill(
                backgroundColor = Color(0x990D1322),
                borderColor = Color(0x22FFFFFF),
                onClick = onOpenDiscover,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
            ) {
                Text(
                    text = "See all",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFFCBD5E1)
                )
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = null,
                    tint = IcySkyCyan,
                    modifier = Modifier.size(14.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        when {
            trendingLoading -> {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(4) {
                        Box(
                            modifier = Modifier
                                .width(112.dp)
                                .height(164.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color(0xFF131B2E), ImagineColors.DeepSlate)
                                    )
                                )
                                .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(16.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Movie,
                                contentDescription = null,
                                tint = Color(0x3338BDF8),
                                modifier = Modifier.size(26.dp)
                            )
                        }
                    }
                }
            }

            trendingItems.isNotEmpty() -> {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(
                        items = trendingItems,
                        key = { "${it.mediaType}-${it.id}-${it.title}" }
                    ) { item ->
                        TrendingPosterCard(
                            item = item,
                            onClick = { onCreateRoomWithMovie(item.toDemoMovie()) }
                        )
                    }
                }
            }

            else -> {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(items = CatalogMovies.ALL, key = { it.id }) { movie ->
                        FallbackMoviePosterCard(
                            movie = movie,
                            onClick = { onCreateRoomWithMovie(movie) }
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Bottom Promo Banner Card (obsidian + subtle icy-cyan bottom-right glow)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(
                    Brush.linearGradient(
                        listOf(Color(0xE610182A), ImagineColors.DeepSlate)
                    )
                )
                .border(1.dp, Color(0x2838BDF8), RoundedCornerShape(20.dp))
                .clickable(onClick = onCreateRoom)
        ) {
            Canvas(modifier = Modifier.matchParentSize()) {
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0x2E38BDF8), Color.Transparent),
                        center = Offset(size.width * 0.9f, size.height * 0.95f),
                        radius = size.maxDimension * 0.65f
                    ),
                    radius = size.maxDimension * 0.65f,
                    center = Offset(size.width * 0.9f, size.height * 0.95f)
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 15.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Image(
                    painter = painterResource(id = R.drawable.art_clapper),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(56.dp)
                        .graphicsLayer { rotationZ = -8f }
                        .clip(RoundedCornerShape(14.dp))
                        .border(1.dp, Color(0x3338BDF8), RoundedCornerShape(14.dp))
                )

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "Good movies. Great company.\nUnforgettable nights.",
                        fontSize = 14.sp,
                        lineHeight = 19.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                    Text(
                        text = "Create your room and invite your friends.",
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                        color = SlateSecondary
                    )
                }

                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(Color(0x2238BDF8))
                        .border(1.dp, Color(0x4438BDF8), CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Rounded.ChevronRight,
                        contentDescription = null,
                        tint = IcySkyCyan,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(22.dp))

        // Restrained Dedication Footer at Bottom of Scroll
        Text(
            text = "Imaginé — Made with love of Kalpana",
            fontSize = 11.sp,
            color = ImagineColors.TextMuted,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
        )

        Spacer(modifier = Modifier.height(24.dp))
    }
}

@Composable
private fun HomeBentoCard(
    artResId: Int,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val shape = RoundedCornerShape(18.dp)
    Row(
        modifier = modifier
            .height(92.dp)
            .clip(shape)
            .background(
                Brush.linearGradient(
                    listOf(Color(0xE011192B), Color(0xF00B101D))
                )
            )
            .border(1.dp, Color(0x20FFFFFF), shape)
            .clickable(onClick = onClick)
            .padding(start = 10.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Image(
            painter = painterResource(id = artResId),
            contentDescription = title,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, Color(0x1EFFFFFF), RoundedCornerShape(12.dp))
        )

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = title,
                fontSize = 12.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.Bold,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = subtitle,
                fontSize = 10.sp,
                lineHeight = 12.5.sp,
                color = SlateSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }

        Box(
            modifier = Modifier
                .size(20.dp)
                .clip(CircleShape)
                .background(Color(0x16FFFFFF)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.ChevronRight,
                contentDescription = null,
                tint = Color(0xFFCBD5E1),
                modifier = Modifier.size(13.dp)
            )
        }
    }
}

@Composable
private fun TrendingPosterCard(
    item: CinemaSearchItem,
    onClick: () -> Unit
) {
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier = Modifier
            .width(112.dp)
            .height(164.dp)
            .clip(shape)
            .background(ImagineColors.DeepSlate)
            .border(1.dp, ImagineColors.GlassBorder, shape)
            .clickable(onClick = onClick)
    ) {
        if (!item.poster.isNullOrBlank()) {
            SubcomposeAsyncImage(
                model = item.poster,
                contentDescription = item.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                loading = {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF101727))
                    )
                },
                error = {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(Color(0xFF162033), ImagineColors.DeepSlate)
                                )
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Movie,
                            contentDescription = null,
                            tint = Color(0x5538BDF8),
                            modifier = Modifier.size(28.dp)
                        )
                    }
                }
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color(0xFF162033), ImagineColors.DeepSlate)
                        )
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.Movie,
                    contentDescription = null,
                    tint = Color(0x5538BDF8),
                    modifier = Modifier.size(28.dp)
                )
            }
        }

        if (item.mediaType.equals("tv", ignoreCase = true)) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(6.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xB807090F))
                    .border(1.dp, Color(0x4438BDF8), RoundedCornerShape(999.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp)
            ) {
                Text(
                    text = "SERIES",
                    fontSize = 8.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.5.sp,
                    color = IcySkyCyan
                )
            }
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        0.0f to Color.Transparent,
                        0.48f to Color(0x1807090F),
                        1.0f to Color(0xEE07090F)
                    )
                )
        )

        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(1.dp)
        ) {
            Text(
                text = item.title,
                fontSize = 11.5.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            if (item.year.isNotBlank()) {
                Text(
                    text = item.year,
                    fontSize = 9.5.sp,
                    color = SlateSecondary,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
private fun FallbackMoviePosterCard(
    movie: DemoMovie,
    onClick: () -> Unit
) {
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier = Modifier
            .width(112.dp)
            .height(164.dp)
            .clip(shape)
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF152036), ImagineColors.DeepSlate, ImagineColors.VoidObsidian)
                )
            )
            .border(1.dp, ImagineColors.GlassBorder, shape)
            .clickable(onClick = onClick)
            .padding(10.dp)
    ) {
        Icon(
            imageVector = Icons.Rounded.Movie,
            contentDescription = null,
            tint = Color(0x5538BDF8),
            modifier = Modifier
                .align(Alignment.Center)
                .offset(y = (-10).dp)
                .size(28.dp)
        )
        Column(
            modifier = Modifier.align(Alignment.BottomStart),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = movie.title,
                fontSize = 11.5.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = movie.year.toString(),
                fontSize = 9.5.sp,
                color = SlateSecondary
            )
        }
    }
}

@Composable
private fun ImagineBottomNavDock(
    activeTab: AppTab,
    unreadInboxCount: Int,
    onSelectTab: (AppTab) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xF0080C15))
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(Color(0x18FFFFFF))
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .height(62.dp)
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            NAV_TABS.forEach { item ->
                val selected = activeTab == item.tab
                val iconTint = if (selected) ImagineColors.CyanAccent else SlateSecondary
                val labelColor = if (selected) Color.White else ImagineColors.TextMuted

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .clickable { onSelectTab(item.tab) }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .height(28.dp)
                            .width(46.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (selected) Color(0x1F38BDF8) else Color.Transparent),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = if (selected) item.selectedIcon else item.unselectedIcon,
                            contentDescription = item.label,
                            tint = iconTint,
                            modifier = Modifier.size(21.dp)
                        )

                        if (item.tab == AppTab.INBOX && unreadInboxCount > 0) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .offset(x = (-6).dp, y = 2.dp)
                                    .size(9.dp)
                                    .clip(CircleShape)
                                    .background(ImagineColors.CoralRose)
                                    .border(1.5.dp, Color(0xFF080C15), CircleShape)
                            )
                        }
                    }

                    Text(
                        text = item.label,
                        fontSize = 10.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        color = labelColor,
                        maxLines = 1
                    )
                }
            }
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
    onSignedOut: () -> Unit,
    onProfileChanged: ((UserProfile) -> Unit)? = null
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
    var rotatingCode by remember { mutableStateOf(false) }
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
                if (onProfileChanged != null) {
                    onProfileChanged(result.profile)
                } else {
                    onAuthenticated(result.profile)
                }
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
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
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

                // Friend Code Copy & Rotate Card
                val friendCode = profile.friendCode.trim()
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(ImagineColors.DeepSlate)
                        .border(1.dp, Color(0x2838BDF8), RoundedCornerShape(16.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "YOUR FRIEND CODE",
                                fontSize = 10.sp,
                                letterSpacing = 0.8.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = SlateSecondary
                            )
                            Text(
                                text = friendCode.ifBlank { "Tap rotate to generate" },
                                fontSize = if (friendCode.isNotBlank()) 16.sp else 12.sp,
                                fontFamily = if (friendCode.isNotBlank()) FontFamily.Monospace else FontFamily.SansSerif,
                                fontWeight = FontWeight.Bold,
                                color = IcySkyCyan
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (friendCode.isNotBlank()) {
                                LiquidGlassPill(
                                    backgroundColor = Color(0x1F38BDF8),
                                    borderColor = Color(0x4438BDF8),
                                    onClick = {
                                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        clipboard.setPrimaryClip(ClipData.newPlainText("Imaginé Friend Code", friendCode))
                                        Toast.makeText(context, "Friend code copied!", Toast.LENGTH_SHORT).show()
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.ContentCopy,
                                        contentDescription = "Copy friend code",
                                        tint = IcySkyCyan,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text("Copy", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                }
                            }

                            LiquidGlassPill(
                                backgroundColor = Color(0xAA141B2D),
                                borderColor = ImagineColors.GlassBorderStrong,
                                onClick = {
                                    if (rotatingCode || busy) return@LiquidGlassPill
                                    scope.launch {
                                        rotatingCode = true
                                        errorMsg = null
                                        val res = api.rotateFriendCode()
                                        rotatingCode = false
                                        if (res.profile != null) {
                                            Toast.makeText(context, "Friend code updated!", Toast.LENGTH_SHORT).show()
                                            if (onProfileChanged != null) {
                                                onProfileChanged(res.profile)
                                            } else {
                                                onAuthenticated(res.profile)
                                            }
                                        } else {
                                            errorMsg = res.error ?: "Could not rotate friend code."
                                        }
                                    }
                                },
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                if (rotatingCode) {
                                    CircularProgressIndicator(
                                        color = IcySkyCyan,
                                        strokeWidth = 1.8.dp,
                                        modifier = Modifier.size(13.dp)
                                    )
                                } else {
                                    Icon(
                                        imageVector = Icons.Rounded.Refresh,
                                        contentDescription = "Rotate friend code",
                                        tint = SlateSecondary,
                                        modifier = Modifier.size(14.dp)
                                    )
                                }
                                Text("Rotate", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                        }
                    }

                    Text(
                        text = "Share this private code so friends can add you directly in Inbox.",
                        fontSize = 11.sp,
                        color = ImagineColors.TextSecondary
                    )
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
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp)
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
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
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
    initialSourceTab: Int = 0,
    preselectedMovie: DemoMovie? = null,
    onDismiss: () -> Unit,
    onCreated: (WatchRoomRecord, DemoMovie) -> Unit,
    onRequireSignIn: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    val presetOptions = remember(preselectedMovie) {
        if (preselectedMovie != null && CatalogMovies.ALL.none { it.id == preselectedMovie.id }) {
            listOf(preselectedMovie) + CatalogMovies.ALL
        } else {
            CatalogMovies.ALL
        }
    }

    var roomName by remember(preselectedMovie) {
        mutableStateOf(
            preselectedMovie?.title?.trim()?.take(34)?.takeIf { it.length >= 2 }
                ?: "Late Night Cinema"
        )
    }
    var sourceTab by remember(initialSourceTab) { mutableIntStateOf(initialSourceTab) } // 0 = Presets/Selected, 1 = YouTube, 2 = Inside Room
    var selectedPreset by remember(preselectedMovie) {
        mutableStateOf(preselectedMovie ?: CatalogMovies.ALL.first())
    }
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
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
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
                listOf(if (preselectedMovie != null) "Selected" else "Presets", "YouTube Link", "Choose Inside").forEachIndexed { idx, label ->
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
                        presetOptions.forEach { mv ->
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
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Rounded.Movie, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(18.dp))
                                    Column {
                                        Text(mv.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(mv.subtitle, fontSize = 11.sp, color = ImagineColors.TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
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
                .navigationBarsPadding()
                .imePadding()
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
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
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
        visualTransformation = if (isPassword) PasswordVisualTransformation() else VisualTransformation.None,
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
