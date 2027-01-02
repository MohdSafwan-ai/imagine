package com.imagine.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.EmojiEmotions
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.imagine.app.R
import com.imagine.app.data.ApiClient
import com.imagine.app.data.InboxLocalStore
import com.imagine.app.model.BuiltInStickers
import com.imagine.app.model.DirectMessageItem
import com.imagine.app.model.FriendContact
import com.imagine.app.model.InboxThreadSummary
import com.imagine.app.model.UserProfile
import com.imagine.app.realtime.AppInboxRealtimeClient
import com.imagine.app.ui.components.ImagineLogoBadge
import com.imagine.app.ui.components.ImagineObsidianBackdrop
import com.imagine.app.ui.components.LiquidGlassCard
import com.imagine.app.ui.components.LiquidGlassPill
import com.imagine.app.ui.components.UserAvatarView
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val QUICK_DM_CHIPS = listOf(
    "👋 Hey!",
    "🍿 Movie night?",
    "🔥",
    "❤️",
    "😂",
    "✨",
    "🎬"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InboxScreen(
    api: ApiClient,
    profile: UserProfile?,
    inboxStore: InboxLocalStore,
    inboxClient: AppInboxRealtimeClient,
    onRequireSignIn: () -> Unit,
    onJoinRoomCode: (String) -> Unit,
    onCreateRoomForFriend: (FriendContact) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val isSignedIn = profile != null && profile.id.startsWith("acct_")
    val friends by inboxStore.friends.collectAsState()
    val threads by inboxStore.threads.collectAsState()
    val messagesRevision by inboxStore.messagesRevision.collectAsState()
    val isConnected by inboxClient.isConnected.collectAsState()

    var activeFriend by remember { mutableStateOf<FriendContact?>(null) }
    var addFriendSheetOpen by remember { mutableStateOf(false) }

    BackHandler(enabled = activeFriend != null) {
        activeFriend = null
    }

    if (!isSignedIn || profile == null) {
        SignedOutInboxView(
            onRequireSignIn = onRequireSignIn,
            modifier = modifier
        )
        return
    }

    val currentThreadFriend = activeFriend
    if (currentThreadFriend != null) {
        val freshFriend = friends.firstOrNull { it.id == currentThreadFriend.id } ?: currentThreadFriend
        DirectMessageThreadScreen(
            profile = profile,
            friend = freshFriend,
            inboxStore = inboxStore,
            inboxClient = inboxClient,
            messagesRevision = messagesRevision,
            onBack = { activeFriend = null },
            onJoinRoomCode = onJoinRoomCode,
            onCreateRoomForFriend = onCreateRoomForFriend,
            modifier = modifier
        )
        return
    }

    Box(modifier = modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding(),
            contentPadding = PaddingValues(
                start = 18.dp,
                end = 18.dp,
                top = 12.dp,
                bottom = 112.dp
            ),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Instagram-Style Inbox Header
            item(key = "inbox_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Box {
                            UserAvatarView(
                                avatarUrl = profile.avatarUrl,
                                initials = profile.initials,
                                size = 40.dp,
                                fontSizeSp = 13
                            )
                            Box(
                                modifier = Modifier
                                    .size(12.dp)
                                    .align(Alignment.BottomEnd)
                                    .clip(CircleShape)
                                    .background(ImagineColors.VoidObsidian)
                                    .padding(2.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (isConnected) ImagineColors.LiveEmerald else Color(0xFF94A3B8)
                                    )
                            )
                        }
                        Column {
                            Text(
                                text = profile.username.ifBlank { profile.displayName },
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = if (isConnected) "Direct Messages • Live" else "Direct Messages • Syncing",
                                fontSize = 11.sp,
                                color = if (isConnected) ImagineColors.MintGlow else ImagineColors.TextSecondary
                            )
                        }
                    }

                    LiquidGlassPill(
                        backgroundColor = ImagineColors.CyanAccent,
                        borderColor = ImagineColors.CyanAccent,
                        onClick = { addFriendSheetOpen = true },
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PersonAdd,
                            contentDescription = "Add Friend",
                            tint = ImagineColors.VoidObsidian,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Add Friend",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.VoidObsidian
                        )
                    }
                }
            }

            // Unique Temporary Sign-In ID Badge
            item(key = "your_id_card") {
                val idText = profile.friendCode.ifBlank { "Generating..." }
                LiquidGlassCard(
                    cornerRadius = 18.dp,
                    padding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp)
                        ) {
                            Text(
                                text = "YOUR ID",
                                fontSize = 10.sp,
                                letterSpacing = 1.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.CyanAccent
                            )
                            Text(
                                text = idText,
                                fontSize = 18.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary
                            )
                            Text(
                                text = "Share so friends can add you • 0 KB cloud DMs",
                                fontSize = 11.sp,
                                color = ImagineColors.TextSecondary
                            )
                        }

                        LiquidGlassPill(
                            backgroundColor = Color(0x2838BDF8),
                            borderColor = Color(0x5538BDF8),
                            onClick = if (profile.friendCode.isBlank()) null else {
                                {
                                    copyToClipboard(context, "Imaginé Friend ID", profile.friendCode)
                                    Toast.makeText(context, "Copied ${profile.friendCode}", Toast.LENGTH_SHORT).show()
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ContentCopy,
                                contentDescription = "Copy ID",
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = "Copy",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.TextPrimary
                            )
                        }
                    }
                }
            }

            // Active Friends Horizontal Strip (Instagram Stories/Notes Style)
            item(key = "active_friends_strip") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "FRIENDS",
                        fontSize = 11.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF94A3B8)
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        item(key = "add_tile") {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .width(64.dp)
                                    .clickable { addFriendSheetOpen = true }
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(58.dp)
                                        .clip(CircleShape)
                                        .background(Color(0x880D1322))
                                        .border(1.5.dp, Color(0x6638BDF8), CircleShape),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Add,
                                        contentDescription = "Add friend",
                                        tint = ImagineColors.CyanAccent,
                                        modifier = Modifier.size(24.dp)
                                    )
                                }
                                Text(
                                    text = "Add",
                                    fontSize = 11.sp,
                                    color = ImagineColors.TextSecondary,
                                    maxLines = 1
                                )
                            }
                        }

                        items(friends, key = { it.id }) { friend ->
                            val hasUnread = threads.firstOrNull { it.friend.id == friend.id }?.unreadCount ?: 0
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .width(64.dp)
                                    .clickable {
                                        inboxStore.markThreadRead(friend.id)
                                        activeFriend = friend
                                    }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Box(
                                        modifier = Modifier
                                            .size(60.dp)
                                            .clip(CircleShape)
                                            .background(
                                                Brush.linearGradient(
                                                    if (hasUnread > 0) {
                                                        listOf(ImagineColors.CyanAccent, Color(0xFF0EA5E9))
                                                    } else {
                                                        listOf(Color(0x5538BDF8), Color(0x4494A3B8))
                                                    }
                                                )
                                            )
                                            .padding(2.dp)
                                    ) {
                                        UserAvatarView(
                                            avatarUrl = friend.avatarUrl,
                                            initials = friend.initials,
                                            size = 56.dp,
                                            fontSizeSp = 15
                                        )
                                    }
                                    if (hasUnread > 0) {
                                        Box(
                                            modifier = Modifier
                                                .size(13.dp)
                                                .align(Alignment.TopEnd)
                                                .clip(CircleShape)
                                                .background(ImagineColors.VoidObsidian)
                                                .padding(2.dp)
                                                .clip(CircleShape)
                                                .background(ImagineColors.CyanAccent)
                                        )
                                    }
                                }
                                Text(
                                    text = friend.displayName.substringBefore(" "),
                                    fontSize = 11.sp,
                                    fontWeight = if (hasUnread > 0) FontWeight.Bold else FontWeight.Medium,
                                    color = ImagineColors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }

            // Messages Header
            item(key = "messages_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "MESSAGES",
                        fontSize = 11.sp,
                        letterSpacing = 1.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF94A3B8)
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Shield,
                            contentDescription = null,
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(12.dp)
                        )
                        Text(
                            text = "On-device only",
                            fontSize = 11.sp,
                            color = ImagineColors.TextMuted
                        )
                    }
                }
            }

            if (threads.isEmpty()) {
                item(key = "empty_threads") {
                    LiquidGlassCard(cornerRadius = 22.dp, padding = PaddingValues(18.dp)) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.art_emoji),
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(72.dp)
                                    .clip(RoundedCornerShape(18.dp))
                                    .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(18.dp))
                            )
                            Text(
                                text = "Your Inbox is quiet",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary
                            )
                            Text(
                                text = "Tap + Add Friend, paste their IMG-XXXXXX ID, and start private DMs or send Watch Room invites.",
                                fontSize = 13.sp,
                                lineHeight = 18.sp,
                                color = ImagineColors.TextSecondary
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Button(
                                onClick = { addFriendSheetOpen = true },
                                shape = RoundedCornerShape(999.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = ImagineColors.CyanAccent,
                                    contentColor = ImagineColors.VoidObsidian
                                ),
                                modifier = Modifier.height(44.dp)
                            ) {
                                Icon(Icons.Rounded.PersonAdd, contentDescription = null, modifier = Modifier.size(17.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Add Friend by ID", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                        }
                    }
                }
            } else {
                items(threads, key = { it.friend.id }) { thread ->
                    ThreadRowCard(
                        thread = thread,
                        onClick = {
                            inboxStore.markThreadRead(thread.friend.id)
                            activeFriend = thread.friend
                        }
                    )
                }
            }
        }

        if (addFriendSheetOpen) {
            AddFriendSheet(
                api = api,
                selfId = profile.id,
                selfFriendCode = profile.friendCode,
                onDismiss = { addFriendSheetOpen = false },
                onAddAndSayHi = { foundFriend ->
                    scope.launch {
                        inboxClient.sendFriendHello(foundFriend)
                        addFriendSheetOpen = false
                        activeFriend = foundFriend
                        Toast.makeText(context, "Added ${foundFriend.displayName}!", Toast.LENGTH_SHORT).show()
                    }
                }
            )
        }
    }
}

@Composable
private fun SignedOutInboxView(
    onRequireSignIn: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(modifier = modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(horizontal = 20.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            LiquidGlassCard(
                cornerRadius = 26.dp,
                elevated = true,
                padding = PaddingValues(0.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(158.dp)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.art_mic),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color(0x3307090F), Color(0xFA0D1322))
                                    )
                                )
                        )
                        LiquidGlassPill(
                            backgroundColor = Color(0xAA07090F),
                            borderColor = Color(0x6638BDF8),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(14.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Shield,
                                contentDescription = null,
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = "Android Exclusive • 0 KB Cloud",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.CyanAccent
                            )
                        }
                    }

                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            ImagineLogoBadge(size = 34.dp)
                            Text(
                                text = "Private DMs & Friends",
                                fontSize = 21.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary
                            )
                        }
                        Text(
                            text = "Sign in to unlock your rotating IMG-XXXXXX Sign-In ID, add friends directly, chat privately 1-on-1, and drop one-tap Watch Room invites — stored 100% locally on your phone.",
                            fontSize = 14.sp,
                            lineHeight = 20.sp,
                            color = ImagineColors.TextSecondary
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Button(
                            onClick = onRequireSignIn,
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
                            Text("Sign In to Unlock Inbox", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ThreadRowCard(
    thread: InboxThreadSummary,
    onClick: () -> Unit
) {
    val last = thread.lastMessage
    val preview = when {
        last == null -> "Tap to start chatting"
        !last.roomInviteCode.isNullOrBlank() -> "🎬 Watch Room Invite • ${last.roomInviteCode}"
        !last.stickerUrl.isNullOrBlank() -> last.text.ifBlank { "Sent a sticker" }
        else -> last.text
    }
    val hasUnread = thread.unreadCount > 0

    LiquidGlassCard(
        cornerRadius = 18.dp,
        padding = PaddingValues(horizontal = 12.dp, vertical = 11.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            UserAvatarView(
                avatarUrl = thread.friend.avatarUrl,
                initials = thread.friend.initials,
                size = 50.dp,
                fontSizeSp = 15
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = thread.friend.displayName,
                        fontSize = 15.sp,
                        fontWeight = if (hasUnread) FontWeight.Bold else FontWeight.SemiBold,
                        color = ImagineColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (last != null) {
                        Text(
                            text = formatDmListTime(last.sentAtMs),
                            fontSize = 11.sp,
                            color = if (hasUnread) ImagineColors.CyanAccent else ImagineColors.TextMuted
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = preview,
                        fontSize = 13.sp,
                        fontWeight = if (hasUnread) FontWeight.Medium else FontWeight.Normal,
                        color = if (hasUnread) ImagineColors.TextPrimary else ImagineColors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (hasUnread) {
                        Spacer(modifier = Modifier.width(8.dp))
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(ImagineColors.CyanAccent)
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = thread.unreadCount.coerceAtMost(99).toString(),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.VoidObsidian
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddFriendSheet(
    api: ApiClient,
    selfId: String,
    selfFriendCode: String,
    onDismiss: () -> Unit,
    onAddAndSayHi: (FriendContact) -> Unit
) {
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var codeInput by remember { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var adding by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var foundFriend by remember { mutableStateOf<FriendContact?>(null) }

    fun performLookup() {
        val raw = codeInput.trim().uppercase()
        if (raw.length < 4) {
            errorMsg = "Enter a friend's unique ID (e.g. IMG-482910)."
            return
        }
        val normalized = if (raw.startsWith("IMG-")) raw else "IMG-$raw"
        if (normalized.equals(selfFriendCode, ignoreCase = true)) {
            errorMsg = "That's your own Sign-In ID! Enter a friend's ID."
            foundFriend = null
            return
        }
        scope.launch {
            searching = true
            errorMsg = null
            foundFriend = null
            val res = api.lookupFriendByCode(normalized)
            searching = false
            val f = res.friend
            if (f != null) {
                if (f.id == selfId) {
                    errorMsg = "That's your own account."
                } else {
                    foundFriend = f
                }
            } else {
                errorMsg = res.error ?: "No active user found for $normalized."
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0B101D),
        contentColor = ImagineColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "Add Friend by ID",
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary
                    )
                    Text(
                        text = "Paste their unique IMG-XXXXXX code",
                        fontSize = 12.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color(0x990D1322))
                        .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(16.dp))
                        .padding(horizontal = 12.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Search,
                        contentDescription = null,
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(18.dp)
                    )
                    Box(modifier = Modifier.weight(1f)) {
                        if (codeInput.isEmpty()) {
                            Text(
                                text = "IMG-XXXXXX",
                                fontSize = 14.sp,
                                fontFamily = FontFamily.Monospace,
                                color = ImagineColors.TextMuted
                            )
                        }
                        BasicTextField(
                            value = codeInput,
                            onValueChange = {
                                codeInput = it.uppercase().replace(Regex("[^A-Z0-9-]"), "").take(14)
                                errorMsg = null
                            },
                            singleLine = true,
                            textStyle = TextStyle(
                                color = ImagineColors.TextPrimary,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            ),
                            cursorBrush = SolidColor(ImagineColors.CyanAccent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = { performLookup() }),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                Button(
                    onClick = { performLookup() },
                    enabled = !searching && codeInput.trim().length >= 4,
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.White,
                        contentColor = ImagineColors.VoidObsidian
                    ),
                    modifier = Modifier.height(48.dp)
                ) {
                    if (searching) {
                        CircularProgressIndicator(
                            color = ImagineColors.VoidObsidian,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(16.dp)
                        )
                    } else {
                        Text("Find", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                }
            }

            AnimatedVisibility(visible = !errorMsg.isNullOrBlank()) {
                Text(errorMsg.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
            }

            val preview = foundFriend
            if (preview != null) {
                LiquidGlassCard(
                    cornerRadius = 18.dp,
                    elevated = true,
                    padding = PaddingValues(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        UserAvatarView(
                            avatarUrl = preview.avatarUrl,
                            initials = preview.initials,
                            size = 56.dp,
                            fontSizeSp = 17
                        )
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = preview.displayName,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = preview.friendCode,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    color = ImagineColors.CyanAccent
                                )
                                Text(
                                    text = "• ${preview.roleBadge}",
                                    fontSize = 11.sp,
                                    color = ImagineColors.TextSecondary
                                )
                            }
                            if (preview.bio.isNotBlank()) {
                                Text(
                                    text = preview.bio,
                                    fontSize = 12.sp,
                                    color = ImagineColors.TextSecondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    Button(
                        onClick = {
                            adding = true
                            onAddAndSayHi(preview)
                        },
                        enabled = !adding,
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ImagineColors.CyanAccent,
                            contentColor = ImagineColors.VoidObsidian
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        if (adding) {
                            CircularProgressIndicator(
                                color = ImagineColors.VoidObsidian,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp)
                            )
                        } else {
                            Icon(Icons.Rounded.PersonAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Add & Say Hi", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(18.dp))
        }
    }
}

@Composable
private fun DirectMessageThreadScreen(
    profile: UserProfile,
    friend: FriendContact,
    inboxStore: InboxLocalStore,
    inboxClient: AppInboxRealtimeClient,
    messagesRevision: Int,
    onBack: () -> Unit,
    onJoinRoomCode: (String) -> Unit,
    onCreateRoomForFriend: (FriendContact) -> Unit,
    modifier: Modifier = Modifier
) {
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val imeVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0

    var draft by remember { mutableStateOf("") }
    var stickerTrayOpen by remember { mutableStateOf(false) }

    val messages = remember(friend.id, messagesRevision) {
        inboxStore.getMessages(friend.id)
    }

    LaunchedEffect(friend.id, messagesRevision) {
        inboxStore.markThreadRead(friend.id)
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(ImagineColors.VoidObsidian)
    ) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .imePadding()
                .navigationBarsPadding()
                .padding(bottom = if (imeVisible) 4.dp else 76.dp)
        ) {
            // Thread Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xDD07090F))
                    .border(width = 1.dp, color = Color(0x14FFFFFF))
                    .padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                IconButton(onClick = onBack, modifier = Modifier.size(38.dp)) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = "Back to Inbox",
                        tint = ImagineColors.TextPrimary
                    )
                }

                UserAvatarView(
                    avatarUrl = friend.avatarUrl,
                    initials = friend.initials,
                    size = 38.dp,
                    fontSizeSp = 13
                )

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = friend.displayName,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = friend.friendCode,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        color = ImagineColors.CyanAccent,
                        maxLines = 1
                    )
                }

                LiquidGlassPill(
                    backgroundColor = Color(0x2838BDF8),
                    borderColor = Color(0x6638BDF8),
                    onClick = { onCreateRoomForFriend(friend) },
                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 7.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Movie,
                        contentDescription = "Invite to Room",
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "Invite",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary
                    )
                }
            }

            // Discreet On-Device Privacy Banner
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center
            ) {
                LiquidGlassPill(
                    backgroundColor = Color(0x990D1322),
                    borderColor = ImagineColors.GlassBorder,
                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Shield,
                        contentDescription = null,
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(12.dp)
                    )
                    Text(
                        text = "Stored 100% on your phone • 0 KB cloud message storage",
                        fontSize = 10.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
            }

            // Messages List
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (messages.isEmpty()) {
                    item(key = "thread_empty") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 48.dp, bottom = 24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            UserAvatarView(
                                avatarUrl = friend.avatarUrl,
                                initials = friend.initials,
                                size = 64.dp,
                                fontSizeSp = 20
                            )
                            Text(
                                text = "Start chatting with ${friend.displayName}",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.TextPrimary
                            )
                            Text(
                                text = "Tap Invite above to launch a synced movie night room together.",
                                fontSize = 12.sp,
                                color = ImagineColors.TextSecondary
                            )
                        }
                    }
                } else {
                    items(messages, key = { it.id }) { msg ->
                        val isSelf = msg.senderId == profile.id
                        DirectMessageBubble(
                            msg = msg,
                            isSelf = isSelf,
                            onJoinRoomCode = onJoinRoomCode
                        )
                    }
                }
            }

            // Expandable Quick Stickers Row
            AnimatedVisibility(visible = stickerTrayOpen) {
                LazyRow(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xEE090D16))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(BuiltInStickers.LIST, key = { it.id }) { stk ->
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .width(66.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(Color(0xCC0D1322))
                                .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                .clickable {
                                    stickerTrayOpen = false
                                    scope.launch {
                                        inboxClient.sendDirectMessage(
                                            targetFriend = friend,
                                            text = "${stk.emoji} ${stk.caption}"
                                        )
                                    }
                                }
                                .padding(vertical = 8.dp, horizontal = 4.dp)
                        ) {
                            Text(stk.emoji, fontSize = 24.sp)
                            Text(
                                text = stk.caption,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextSecondary,
                                maxLines = 1
                            )
                        }
                    }
                }
            }

            // Quick Emoji / Reply Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                QUICK_DM_CHIPS.forEach { chip ->
                    LiquidGlassPill(
                        backgroundColor = Color(0xAA0D1322),
                        borderColor = ImagineColors.GlassBorder,
                        onClick = {
                            scope.launch {
                                inboxClient.sendDirectMessage(targetFriend = friend, text = chip)
                            }
                        },
                        contentPadding = PaddingValues(horizontal = 11.dp, vertical = 5.dp)
                    ) {
                        Text(chip, fontSize = 12.sp, color = ImagineColors.TextPrimary)
                    }
                }
            }

            // Composer Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                IconButton(
                    onClick = { stickerTrayOpen = !stickerTrayOpen },
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(if (stickerTrayOpen) Color(0x3338BDF8) else Color(0xCC0D1322))
                        .border(
                            1.dp,
                            if (stickerTrayOpen) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                            CircleShape
                        )
                ) {
                    Icon(
                        imageVector = Icons.Rounded.EmojiEmotions,
                        contentDescription = "Stickers",
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(20.dp)
                    )
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xDD0D1322))
                        .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(999.dp))
                        .padding(horizontal = 16.dp, vertical = 12.dp)
                ) {
                    if (draft.isEmpty()) {
                        Text(
                            text = "Message ${friend.displayName.substringBefore(" ")}...",
                            fontSize = 14.sp,
                            color = ImagineColors.TextMuted
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = { if (it.length <= 1000) draft = it },
                        maxLines = 4,
                        textStyle = TextStyle(
                            color = ImagineColors.TextPrimary,
                            fontSize = 14.sp
                        ),
                        cursorBrush = SolidColor(ImagineColors.CyanAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(
                            onSend = {
                                val clean = draft.trim()
                                if (clean.isNotEmpty()) {
                                    draft = ""
                                    scope.launch {
                                        inboxClient.sendDirectMessage(targetFriend = friend, text = clean)
                                    }
                                }
                            }
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                val canSend = draft.trim().isNotEmpty()
                IconButton(
                    onClick = {
                        val clean = draft.trim()
                        if (clean.isNotEmpty()) {
                            draft = ""
                            scope.launch {
                                inboxClient.sendDirectMessage(targetFriend = friend, text = clean)
                            }
                        }
                    },
                    enabled = canSend,
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(if (canSend) ImagineColors.CyanAccent else Color(0x66131B2E))
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.Send,
                        contentDescription = "Send",
                        tint = if (canSend) ImagineColors.VoidObsidian else ImagineColors.TextMuted,
                        modifier = Modifier.size(19.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun DirectMessageBubble(
    msg: DirectMessageItem,
    isSelf: Boolean,
    onJoinRoomCode: (String) -> Unit
) {
    val bubbleShape = if (isSelf) {
        RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp, bottomStart = 18.dp, bottomEnd = 4.dp)
    } else {
        RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp, bottomStart = 4.dp, bottomEnd = 18.dp)
    }

    val bgBrush = if (isSelf) {
        Brush.linearGradient(listOf(Color(0xFF1E3A5F), Color(0xFF122844)))
    } else {
        Brush.linearGradient(listOf(Color(0xEE111829), Color(0xEE0D1322)))
    }

    val borderColor = if (isSelf) Color(0x4D38BDF8) else ImagineColors.GlassBorder

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isSelf) Arrangement.End else Arrangement.Start
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 290.dp)
                .clip(bubbleShape)
                .background(bgBrush)
                .border(1.dp, borderColor, bubbleShape)
                .padding(horizontal = 12.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            if (!msg.stickerUrl.isNullOrBlank()) {
                if (msg.stickerUrl.startsWith("http", ignoreCase = true)) {
                    SubcomposeAsyncImage(
                        model = msg.stickerUrl,
                        contentDescription = msg.text.ifBlank { "Sticker" },
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .size(118.dp)
                            .clip(RoundedCornerShape(14.dp)),
                        error = {
                            Text(
                                text = msg.text.ifBlank { "✨ Sticker" },
                                fontSize = 14.sp,
                                color = ImagineColors.TextPrimary
                            )
                        }
                    )
                } else {
                    LiquidGlassPill(
                        backgroundColor = Color(0x6607090F),
                        borderColor = Color(0x4438BDF8)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.EmojiEmotions,
                            contentDescription = null,
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = msg.text.ifBlank { "Sticker" },
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = ImagineColors.TextPrimary
                        )
                    }
                }
            }

            if (msg.text.isNotBlank() && msg.stickerUrl.isNullOrBlank()) {
                Text(
                    text = msg.text,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    color = ImagineColors.TextPrimary
                )
            }

            val inviteCode = msg.roomInviteCode
            if (!inviteCode.isNullOrBlank()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0xBB07090F))
                        .border(1.dp, Color(0x6638BDF8), RoundedCornerShape(14.dp))
                        .clickable { onJoinRoomCode(inviteCode) }
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .clip(RoundedCornerShape(9.dp))
                                .background(Color(0x2838BDF8)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Movie,
                                contentDescription = null,
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(17.dp)
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = msg.roomInviteName?.ifBlank { "Private Watch Room" } ?: "Private Watch Room",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = ImagineColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = inviteCode,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace,
                                color = ImagineColors.CyanAccent
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(999.dp))
                            .background(ImagineColors.CyanAccent)
                            .padding(vertical = 7.dp, horizontal = 10.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Group,
                            contentDescription = null,
                            tint = ImagineColors.VoidObsidian,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Join Watch Room $inviteCode",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.VoidObsidian
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.align(Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = formatDmBubbleTime(msg.sentAtMs),
                    fontSize = 10.sp,
                    color = if (isSelf) Color(0xAABAE6FD) else ImagineColors.TextMuted
                )
                if (isSelf) {
                    Icon(
                        imageVector = if (msg.delivered) Icons.Rounded.DoneAll else Icons.Rounded.Schedule,
                        contentDescription = if (msg.delivered) "Delivered" else "Sending",
                        tint = if (msg.delivered) ImagineColors.CyanAccent else ImagineColors.TextMuted,
                        modifier = Modifier.size(13.dp)
                    )
                }
            }
        }
    }
}

private fun copyToClipboard(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    clipboard?.setPrimaryClip(ClipData.newPlainText(label, text))
}

private fun formatDmBubbleTime(epochMs: Long): String {
    return try {
        SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(epochMs))
    } catch (_: Exception) {
        ""
    }
}

private fun formatDmListTime(epochMs: Long): String {
    val now = System.currentTimeMillis()
    val diff = (now - epochMs).coerceAtLeast(0L)
    return when {
        diff < 60_000L -> "Now"
        diff < 86_400_000L -> formatDmBubbleTime(epochMs)
        else -> {
            try {
                SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(epochMs))
            } catch (_: Exception) {
                ""
            }
        }
    }
}
