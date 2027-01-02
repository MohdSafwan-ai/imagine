package com.imagine.app.ui.components

import android.net.Uri
import android.widget.Toast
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
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Collections
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.EmojiEmotions
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import coil.compose.SubcomposeAsyncImage
import com.imagine.app.AppConfig
import com.imagine.app.data.MediaUploadHelper
import com.imagine.app.model.BuiltInStickers
import com.imagine.app.model.ChatMessage
import com.imagine.app.model.FloatingReaction
import com.imagine.app.model.UserProfile
import com.imagine.app.model.UserSticker
import com.imagine.app.model.VoiceConnectionStatus
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.launch

private val QUICK_EMOJIS = listOf("❤️", "🔥", "🍿", "😂", "👏", "✨")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatMessageBoxSection(
    roomName: String,
    messages: List<ChatMessage>,
    reactions: List<FloatingReaction>,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    var activePhoto by remember { mutableStateOf<ChatMessage?>(null) }
    var galleryOpen by remember { mutableStateOf(false) }

    val galleryPhotos = remember(messages) {
        messages.filter { !it.imageUrl.isNullOrBlank() }
    }

    val isNearBottom by remember {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            layoutInfo.totalItemsCount <= 1 || lastVisible >= layoutInfo.totalItemsCount - 3
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty() && isNearBottom) {
            listState.animateScrollToItem(messages.size)
        }
    }

    LiquidGlassCard(
        cornerRadius = 20.dp,
        padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
        modifier = modifier.fillMaxWidth()
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(end = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(
                    top = if (galleryPhotos.isNotEmpty()) 36.dp else 2.dp,
                    bottom = 8.dp
                )
            ) {
                item(key = "welcome_card") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0x88131B2E))
                            .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(16.dp))
                            .padding(horizontal = 12.dp, vertical = 9.dp)
                    ) {
                        Text(
                            text = buildAnnotatedString {
                                withStyle(SpanStyle(color = ImagineColors.CyanAccent, fontWeight = FontWeight.Bold)) {
                                    append("● ")
                                }
                                withStyle(SpanStyle(color = ImagineColors.TextSecondary, fontWeight = FontWeight.SemiBold)) {
                                    append("system: ")
                                }
                                append("Welcome to ")
                                withStyle(SpanStyle(color = Color.White, fontWeight = FontWeight.SemiBold)) {
                                    append(roomName)
                                }
                                append(". Tap seats to voice chat, Photo icon to share gallery photos, or Emoji for stickers!")
                            },
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                            color = Color(0xFFE4E4E7)
                        )
                    }
                }

                items(messages, key = { it.id }) { msg ->
                    ChatMessageItemRow(
                        message = msg,
                        onOpenPhoto = { activePhoto = it }
                    )
                }
            }

            if (galleryPhotos.isNotEmpty()) {
                LiquidGlassPill(
                    onClick = { galleryOpen = true },
                    backgroundColor = Color(0xD6111829),
                    borderColor = Color(0x5538BDF8),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                    modifier = Modifier.align(Alignment.TopEnd)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Collections,
                        contentDescription = "Open room photo gallery",
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = "Gallery (${galleryPhotos.size})",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White
                    )
                }
            }

            if (reactions.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(bottom = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    reactions.forEach { reaction ->
                        Text(text = reaction.emoji, fontSize = 22.sp)
                    }
                }
            }

            if (!isNearBottom && messages.isNotEmpty()) {
                LiquidGlassPill(
                    onClick = {
                        scope.launch {
                            listState.animateScrollToItem(messages.size)
                        }
                    },
                    backgroundColor = Color(0xEE111827),
                    borderColor = Color(0x8838BDF8),
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.ArrowDownward,
                        contentDescription = null,
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    Text("Jump to latest", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                }
            }
        }
    }

    if (galleryOpen) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { galleryOpen = false },
            sheetState = sheetState,
            containerColor = Color(0xFA0C111E),
            contentColor = Color.White
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Room Photo Gallery (${galleryPhotos.size})",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White
                    )
                    IconButton(onClick = { galleryOpen = false }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Close gallery", tint = ImagineColors.TextSecondary)
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))
                LazyVerticalGrid(
                    columns = GridCells.Fixed(3),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.heightIn(max = 420.dp)
                ) {
                    items(galleryPhotos.reversed(), key = { "gal-${it.id}" }) { item ->
                        Box(
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                .clickable {
                                    galleryOpen = false
                                    activePhoto = item
                                }
                        ) {
                            AsyncImage(
                                model = item.imageUrl,
                                contentDescription = item.text,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .fillMaxWidth()
                                    .background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC000000))))
                                    .padding(6.dp)
                            ) {
                                Text(
                                    text = item.senderName,
                                    fontSize = 10.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    color = Color.White
                                )
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }

    val inspecting = activePhoto
    if (inspecting != null && !inspecting.imageUrl.isNullOrBlank()) {
        Dialog(
            onDismissRequest = { activePhoto = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xF505070C))
                    .padding(16.dp)
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = inspecting.senderName,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White
                            )
                            Text(
                                text = inspecting.timestamp,
                                fontSize = 12.sp,
                                color = ImagineColors.TextSecondary
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            LiquidGlassPill(
                                onClick = {
                                    scope.launch {
                                        val ok = MediaUploadHelper.saveImageUrlToGallery(context, inspecting.imageUrl)
                                        Toast.makeText(
                                            context,
                                            if (ok) "Saved to Pictures/Imaginé" else "Could not save photo",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                    }
                                }
                            ) {
                                Icon(Icons.Rounded.Download, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                                Text("Save", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                            IconButton(onClick = { activePhoto = null }) {
                                Icon(Icons.Rounded.Close, contentDescription = "Close photo", tint = Color.White)
                            }
                        }
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.Center
                    ) {
                        SubcomposeAsyncImage(
                            model = inspecting.imageUrl,
                            contentDescription = inspecting.text,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(RoundedCornerShape(20.dp))
                        )
                    }
                    val caption = inspecting.text.trim()
                    if (caption.isNotEmpty() && caption != AppConfig.PHOTO_FALLBACK_TEXT) {
                        Text(
                            text = caption,
                            fontSize = 14.sp,
                            color = Color.White,
                            modifier = Modifier.padding(top = 12.dp, bottom = 6.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatMessageItemRow(
    message: ChatMessage,
    onOpenPhoto: (ChatMessage) -> Unit
) {
    when {
        message.isSystem -> {
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = Color(0xFF94A3B8), fontWeight = FontWeight.SemiBold)) {
                        append("system: ")
                    }
                    withStyle(SpanStyle(color = ImagineColors.TextSecondary)) {
                        append(message.text)
                    }
                    if (message.timestamp.isNotBlank()) {
                        withStyle(SpanStyle(color = ImagineColors.TextMuted, fontSize = 10.sp)) {
                            append("  ${message.timestamp}")
                        }
                    }
                },
                fontSize = 12.sp,
                lineHeight = 17.sp
            )
        }
        !message.imageUrl.isNullOrBlank() -> {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = message.senderName,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (message.isHost) ImagineColors.CyanAccent else Color.White
                    )
                    Text(
                        text = message.timestamp,
                        fontSize = 10.sp,
                        color = ImagineColors.TextMuted
                    )
                }
                AsyncImage(
                    model = message.imageUrl,
                    contentDescription = "Photo from ${message.senderName}",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .widthIn(max = 260.dp)
                        .heightIn(max = 210.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color(0x66000000))
                        .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(16.dp))
                        .clickable { onOpenPhoto(message) }
                )
                val cap = message.text.trim()
                if (cap.isNotEmpty() && cap != AppConfig.PHOTO_FALLBACK_TEXT) {
                    Text(
                        text = cap,
                        fontSize = 13.sp,
                        color = Color(0xFFE4E4E7)
                    )
                }
            }
        }
        !message.stickerUrl.isNullOrBlank() -> {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = message.senderName,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (message.isHost) ImagineColors.CyanAccent else Color.White
                    )
                    Text(
                        text = message.timestamp,
                        fontSize = 10.sp,
                        color = ImagineColors.TextMuted
                    )
                }
                val builtinMatch = BuiltInStickers.LIST.firstOrNull {
                    it.encodedSvgDataUri == message.stickerUrl
                } ?: if (message.stickerUrl.startsWith("data:image/svg+xml")) {
                    val decoded = Uri.decode(message.stickerUrl)
                    BuiltInStickers.LIST.firstOrNull { decoded.contains(it.caption) || decoded.contains(it.emoji) }
                } else {
                    null
                }
                if (builtinMatch != null) {
                    Column(
                        modifier = Modifier
                            .size(110.dp)
                            .clip(RoundedCornerShape(22.dp))
                            .background(Color(0xFF182436))
                            .border(1.5.dp, Color(0xFF475569), RoundedCornerShape(22.dp)),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Text(text = builtinMatch.emoji, fontSize = 42.sp)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = builtinMatch.caption,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF8FAFC)
                        )
                    }
                } else {
                    AsyncImage(
                        model = message.stickerUrl,
                        contentDescription = message.text,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .size(110.dp)
                            .clip(RoundedCornerShape(16.dp))
                    )
                }
            }
        }
        else -> {
            Text(
                text = buildAnnotatedString {
                    withStyle(
                        SpanStyle(
                            color = if (message.isHost) ImagineColors.CyanAccent else Color.White,
                            fontWeight = FontWeight.SemiBold
                        )
                    ) {
                        append(message.senderName)
                    }
                    if (message.timestamp.isNotBlank()) {
                        withStyle(SpanStyle(color = ImagineColors.TextMuted, fontSize = 10.sp)) {
                            append(" ${message.timestamp}")
                        }
                    }
                    withStyle(SpanStyle(color = ImagineColors.TextMuted)) {
                        append(": ")
                    }
                    withStyle(SpanStyle(color = Color(0xFFE4E4E7))) {
                        append(message.text)
                    }
                },
                fontSize = 13.5.sp,
                lineHeight = 19.sp
            )
        }
    }
}

@Composable
fun ActionDockBar(
    profile: UserProfile?,
    isVideoMuted: Boolean,
    voiceStatus: VoiceConnectionStatus,
    isSeated: Boolean,
    isMicMuted: Boolean,
    isController: Boolean,
    pendingPhotoUri: Uri?,
    uploadingPhoto: Boolean,
    stickers: List<UserSticker>,
    stickersLoading: Boolean,
    onPickPhoto: () -> Unit,
    onClearPendingPhoto: () -> Unit,
    onSendTextOrPhoto: (captionOrText: String, saveAsSticker: Boolean) -> Unit,
    onSendSticker: (stickerUrl: String, label: String) -> Unit,
    onSendReaction: (String) -> Unit,
    onPickNewStickerFromGallery: () -> Unit,
    onDeleteSticker: (String) -> Unit,
    onToggleVideoMute: () -> Unit,
    onMicAction: () -> Unit,
    onOpenSourcesOrAdmin: () -> Unit,
    onOpenRoomMenu: () -> Unit,
    onOpenSignIn: () -> Unit,
    modifier: Modifier = Modifier
) {
    var draft by remember { mutableStateOf("") }
    var trayOpen by remember { mutableStateOf(false) }
    var saveToStickers by remember { mutableStateOf(false) }
    var stickerTabMine by remember { mutableStateOf(true) }

    val canSend = draft.isNotBlank() || pendingPhotoUri != null
    val isSignedIn = profile != null && profile.id.startsWith("acct_")

    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(Color(0xEB080C16))
            .border(1.dp, Color(0x14FFFFFF))
            .navigationBarsPadding()
            .imePadding()
    ) {
        AnimatedVisibility(visible = pendingPhotoUri != null) {
            if (pendingPhotoUri != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xF0101729))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    AsyncImage(
                        model = pendingPhotoUri,
                        contentDescription = "Selected gallery photo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(12.dp))
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Ready to send gallery photo",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White
                        )
                        Text(
                            text = "Write a caption below or tap Send",
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                        if (isSignedIn) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.clickable { saveToStickers = !saveToStickers }
                            ) {
                                Checkbox(
                                    checked = saveToStickers,
                                    onCheckedChange = { saveToStickers = it },
                                    colors = CheckboxDefaults.colors(checkedColor = ImagineColors.CyanAccent),
                                    modifier = Modifier.size(20.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Also save to sticker vault", fontSize = 11.sp, color = Color(0xFFD4D4D8))
                            }
                        }
                    }
                    IconButton(onClick = onClearPendingPhoto, enabled = !uploadingPhoto) {
                        Icon(Icons.Rounded.Close, contentDescription = "Discard photo", tint = ImagineColors.TextSecondary)
                    }
                }
            }
        }

        AnimatedVisibility(visible = trayOpen) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xF50B101D))
                    .border(1.dp, ImagineColors.GlassBorder)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        QUICK_EMOJIS.forEach { emoji ->
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(CircleShape)
                                    .clickable {
                                        onSendReaction(emoji)
                                        trayOpen = false
                                    },
                                contentAlignment = Alignment.Center
                            ) {
                                Text(text = emoji, fontSize = 20.sp)
                            }
                        }
                    }
                    IconButton(onClick = { trayOpen = false }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Close stickers", tint = ImagineColors.TextSecondary)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    LiquidGlassPill(
                        backgroundColor = if (stickerTabMine) Color.White else Color(0x66161F34),
                        onClick = { stickerTabMine = true },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = "My Stickers (${stickers.size})",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (stickerTabMine) ImagineColors.VoidObsidian else Color.White
                        )
                    }
                    LiquidGlassPill(
                        backgroundColor = if (!stickerTabMine) Color.White else Color(0x66161F34),
                        onClick = { stickerTabMine = false },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = "Imaginé Pack",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (!stickerTabMine) ImagineColors.VoidObsidian else Color.White
                        )
                    }
                }

                if (stickerTabMine) {
                    if (!isSignedIn) {
                        LiquidGlassPill(
                            onClick = {
                                trayOpen = false
                                onOpenSignIn()
                            },
                            backgroundColor = Color.White,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "Sign In to use your personal gallery stickers",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.VoidObsidian
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "${profile.displayName}'s Vault",
                                fontSize = 12.sp,
                                color = ImagineColors.TextSecondary
                            )
                            LiquidGlassPill(
                                onClick = onPickNewStickerFromGallery,
                                backgroundColor = Color(0x3338BDF8),
                                borderColor = Color(0x6638BDF8)
                            ) {
                                Icon(Icons.Rounded.AddPhotoAlternate, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(15.dp))
                                Text("Add Sticker", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                        }
                        if (stickersLoading) {
                            Box(modifier = Modifier.fillMaxWidth().height(90.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = ImagineColors.CyanAccent, modifier = Modifier.size(24.dp))
                            }
                        } else if (stickers.isEmpty()) {
                            Box(modifier = Modifier.fillMaxWidth().height(84.dp), contentAlignment = Alignment.Center) {
                                Text("No personal stickers yet — tap Add Sticker above.", fontSize = 12.sp, color = ImagineColors.TextSecondary)
                            }
                        } else {
                            LazyVerticalGrid(
                                columns = GridCells.Fixed(4),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.heightIn(max = 170.dp)
                            ) {
                                items(stickers, key = { it.id }) { stk ->
                                    Box(
                                        modifier = Modifier
                                            .aspectRatio(1f)
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(Color(0x66161E31))
                                            .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                            .clickable {
                                                onSendSticker(stk.imageUrl, stk.label)
                                                trayOpen = false
                                            }
                                            .padding(4.dp)
                                    ) {
                                        AsyncImage(
                                            model = stk.imageUrl,
                                            contentDescription = stk.label,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(Color(0xCC090D16))
                                                .clickable { onDeleteSticker(stk.id) },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(Icons.Rounded.Delete, contentDescription = "Delete sticker", tint = ImagineColors.CoralRose, modifier = Modifier.size(12.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(4),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.heightIn(max = 170.dp)
                    ) {
                        items(BuiltInStickers.LIST, key = { it.id }) { stk ->
                            Column(
                                modifier = Modifier
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(Color(0x77161E31))
                                    .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                                    .clickable {
                                        onSendSticker(stk.encodedSvgDataUri, stk.label)
                                        trayOpen = false
                                    }
                                    .padding(4.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center
                            ) {
                                Text(text = stk.emoji, fontSize = 26.sp)
                                Text(text = stk.caption, fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(if (isVideoMuted) Color(0x2EFB7185) else Color.Transparent)
                    .border(1.dp, if (isVideoMuted) Color(0x55FB7185) else Color.Transparent, CircleShape)
                    .clickable(onClick = onToggleVideoMute),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (isVideoMuted) Icons.Rounded.VolumeOff else Icons.Rounded.VolumeUp,
                    contentDescription = if (isVideoMuted) "Unmute video" else "Mute video",
                    tint = if (isVideoMuted) ImagineColors.CoralRose else Color(0xFFD4D4D8),
                    modifier = Modifier.size(21.dp)
                )
            }

            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(
                        when {
                            !isSeated -> Color(0x14FFFFFF)
                            isMicMuted -> Color(0x2EFB7185)
                            else -> Color(0x3338BDF8)
                        }
                    )
                    .border(
                        1.dp,
                        when {
                            !isSeated -> Color(0x22FFFFFF)
                            isMicMuted -> Color(0x55FB7185)
                            else -> Color(0x8838BDF8)
                        },
                        CircleShape
                    )
                    .clickable(onClick = onMicAction),
                contentAlignment = Alignment.Center
            ) {
                val tint = when {
                    !isSeated -> ImagineColors.TextMuted
                    isMicMuted -> ImagineColors.CoralRose
                    voiceStatus == VoiceConnectionStatus.CONNECTING -> ImagineColors.AmberGold
                    else -> ImagineColors.CyanAccent
                }
                Icon(
                    imageVector = if (!isSeated || isMicMuted) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                    contentDescription = "Microphone toggle",
                    tint = tint,
                    modifier = Modifier.size(20.dp)
                )
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 42.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xB80E1525))
                    .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(999.dp))
                    .padding(start = 14.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.CenterStart
                ) {
                    if (draft.isEmpty()) {
                        Text(
                            text = if (pendingPhotoUri != null) "Add caption..." else "Message...",
                            fontSize = 14.sp,
                            color = ImagineColors.TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = { if (it.length <= 240) draft = it },
                        singleLine = true,
                        textStyle = TextStyle(color = Color.White, fontSize = 14.sp),
                        cursorBrush = SolidColor(ImagineColors.CyanAccent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(
                            onSend = {
                                if (canSend && !uploadingPhoto) {
                                    onSendTextOrPhoto(draft.trim(), saveToStickers)
                                    draft = ""
                                    saveToStickers = false
                                    trayOpen = false
                                }
                            }
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                IconButton(
                    onClick = onPickPhoto,
                    enabled = !uploadingPhoto,
                    modifier = Modifier.size(34.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AddPhotoAlternate,
                        contentDescription = "Send photo from gallery",
                        tint = if (pendingPhotoUri != null) ImagineColors.CyanAccent else ImagineColors.TextSecondary,
                        modifier = Modifier.size(20.dp)
                    )
                }

                if (canSend) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(Color.White)
                            .clickable(enabled = !uploadingPhoto) {
                                onSendTextOrPhoto(draft.trim(), saveToStickers)
                                draft = ""
                                saveToStickers = false
                                trayOpen = false
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        if (uploadingPhoto) {
                            CircularProgressIndicator(
                                color = ImagineColors.VoidObsidian,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(16.dp)
                            )
                        } else {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.Send,
                                contentDescription = "Send",
                                tint = ImagineColors.VoidObsidian,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                } else {
                    IconButton(
                        onClick = { trayOpen = !trayOpen },
                        modifier = Modifier.size(34.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.EmojiEmotions,
                            contentDescription = "Stickers and reactions",
                            tint = if (trayOpen) ImagineColors.CyanAccent else ImagineColors.TextSecondary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            IconButton(
                onClick = onOpenSourcesOrAdmin,
                modifier = Modifier.size(40.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.Movie,
                    contentDescription = if (isController) "Sources" else "Admin",
                    tint = if (isController) Color(0xFFD4D4D8) else ImagineColors.TextMuted,
                    modifier = Modifier.size(21.dp)
                )
            }

            IconButton(
                onClick = onOpenRoomMenu,
                modifier = Modifier.size(40.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.GridView,
                    contentDescription = "Room menu",
                    tint = Color(0xFFD4D4D8),
                    modifier = Modifier.size(21.dp)
                )
            }
        }
    }
}
