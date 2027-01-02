package com.imagine.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.PersonRemove
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imagine.app.model.Participant
import com.imagine.app.model.VoiceConnectionStatus
import com.imagine.app.ui.theme.ImagineColors

private const val TOTAL_SEATS = 12

@Composable
fun VoiceSeatsSection(
    participants: List<Participant>,
    voiceStatus: VoiceConnectionStatus,
    voiceError: String?,
    isSeated: Boolean,
    isMuted: Boolean,
    listenerHint: String?,
    compact: Boolean,
    onToggleCompact: () -> Unit,
    onJoinSeat: (Int) -> Unit,
    onToggleMute: () -> Unit,
    onStepDown: () -> Unit,
    onReconnect: () -> Unit,
    onDismissError: () -> Unit,
    modifier: Modifier = Modifier
) {
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val columns = if (screenWidthDp >= 600) 12 else 6

    val voicePeers = remember(participants) { participants.filter { it.isInVoice } }
    val seats = remember(voicePeers) {
        val slots = arrayOfNulls<Participant>(TOTAL_SEATS)
        val unseated = mutableListOf<Participant>()
        voicePeers.forEach { p ->
            val idx = p.seatIndex
            if (idx != null && idx in 0 until TOTAL_SEATS && slots[idx] == null) {
                slots[idx] = p
            } else {
                unseated.add(p)
            }
        }
        unseated.forEach { p ->
            val empty = slots.indexOfFirst { it == null }
            if (empty >= 0) slots[empty] = p
        }
        slots.toList()
    }
    val firstEmpty = remember(seats) { seats.indexOfFirst { it == null }.coerceAtLeast(0) }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            LiquidGlassPill(
                onClick = onToggleCompact,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
            ) {
                val dotColor = when (voiceStatus) {
                    VoiceConnectionStatus.CONNECTED -> ImagineColors.LiveEmerald
                    VoiceConnectionStatus.CONNECTING, VoiceConnectionStatus.RECONNECTING -> ImagineColors.CyanAccent
                    VoiceConnectionStatus.ERROR -> ImagineColors.AmberGold
                    VoiceConnectionStatus.IDLE -> ImagineColors.TextMuted
                }
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(dotColor)
                )
                Text(
                    text = "Lounge: ${voicePeers.size}/$TOTAL_SEATS",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    color = Color(0xFFD4D4D8)
                )
                Icon(
                    imageVector = if (compact) Icons.Rounded.ExpandMore else Icons.Rounded.ExpandLess,
                    contentDescription = if (compact) "Expand seats" else "Collapse seats",
                    tint = ImagineColors.TextSecondary,
                    modifier = Modifier.size(14.dp)
                )
            }

            if (compact && !isSeated) {
                LiquidGlassPill(
                    backgroundColor = Color(0x3338BDF8),
                    borderColor = Color(0x6638BDF8),
                    onClick = { onJoinSeat(firstEmpty) },
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = null,
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = "Join Seat",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White
                    )
                }
            }
        }

        AnimatedVisibility(visible = !listenerHint.isNullOrBlank()) {
            LiquidGlassPill(
                backgroundColor = Color(0x2838BDF8),
                borderColor = Color(0x5538BDF8),
                modifier = Modifier.fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.MicOff,
                    contentDescription = null,
                    tint = ImagineColors.CyanAccent,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = listenerHint.orEmpty(),
                    fontSize = 12.sp,
                    color = Color(0xFFE0F2FE)
                )
            }
        }

        AnimatedVisibility(visible = !voiceError.isNullOrBlank()) {
            LiquidGlassCard(
                cornerRadius = 16.dp,
                padding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = voiceError.orEmpty(),
                        fontSize = 12.sp,
                        color = ImagineColors.AmberGold,
                        modifier = Modifier.weight(1f)
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiquidGlassPill(
                            onClick = onReconnect,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = "Reconnect",
                                tint = ImagineColors.AmberGold,
                                modifier = Modifier.size(13.dp)
                            )
                            Text("Retry", fontSize = 11.sp, color = Color.White)
                        }
                        Text(
                            text = "✕",
                            fontSize = 13.sp,
                            color = ImagineColors.TextSecondary,
                            modifier = Modifier
                                .clickable(onClick = onDismissError)
                                .padding(4.dp)
                        )
                    }
                }
            }
        }

        if (compact) {
            if (voicePeers.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    seats.forEachIndexed { idx, occupant ->
                        if (occupant != null) {
                            SeatItem(
                                occupant = occupant,
                                seatIndex = idx,
                                isCompact = true,
                                isConnecting = voiceStatus == VoiceConnectionStatus.CONNECTING,
                                selfIsSeated = isSeated,
                                selfMuted = isMuted,
                                onJoinSeat = onJoinSeat,
                                onToggleMute = onToggleMute,
                                onStepDown = onStepDown,
                                modifier = Modifier.width(48.dp)
                            )
                        }
                    }
                }
            }
        } else {
            val rows = remember(seats, columns) { seats.chunked(columns) }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                rows.forEachIndexed { rowIdx, rowSeats ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        rowSeats.forEachIndexed { colIdx, occupant ->
                            val seatIndex = rowIdx * columns + colIdx
                            SeatItem(
                                occupant = occupant,
                                seatIndex = seatIndex,
                                isCompact = false,
                                isConnecting = voiceStatus == VoiceConnectionStatus.CONNECTING,
                                selfIsSeated = isSeated,
                                selfMuted = isMuted,
                                onJoinSeat = onJoinSeat,
                                onToggleMute = onToggleMute,
                                onStepDown = onStepDown,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SeatItem(
    occupant: Participant?,
    seatIndex: Int,
    isCompact: Boolean,
    isConnecting: Boolean,
    selfIsSeated: Boolean,
    selfMuted: Boolean,
    onJoinSeat: (Int) -> Unit,
    onToggleMute: () -> Unit,
    onStepDown: () -> Unit,
    modifier: Modifier = Modifier
) {
    val circleSize = if (isCompact) 36.dp else 44.dp
    var menuExpanded by remember { mutableStateOf(false) }

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        if (occupant == null) {
            Box(
                modifier = Modifier
                    .size(circleSize)
                    .clip(CircleShape)
                    .background(Color(0x66121A2B))
                    .border(
                        1.dp,
                        if (!selfIsSeated && !isConnecting) Color(0x38FFFFFF) else Color(0x18FFFFFF),
                        CircleShape
                    )
                    .clickable(enabled = !selfIsSeated && !isConnecting) {
                        onJoinSeat(seatIndex)
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = "Join voice seat ${seatIndex + 1}",
                    tint = if (!selfIsSeated) Color(0xAAFFFFFF) else Color(0x40FFFFFF),
                    modifier = Modifier.size(16.dp)
                )
            }
            if (!isCompact) {
                Spacer(modifier = Modifier.height(14.dp))
            }
        } else {
            val activeSpeaking = occupant.isSpeaking && !(if (occupant.isSelf) selfMuted else occupant.isMuted)
            val occupantMuted = if (occupant.isSelf) selfMuted else occupant.isMuted
            val ringColor = if (occupant.isSelf) ImagineColors.CyanAccent else ImagineColors.LiveEmerald

            Box(contentAlignment = Alignment.Center) {
                Box(
                    modifier = Modifier
                        .size(circleSize)
                        .clip(CircleShape)
                        .border(
                            width = if (activeSpeaking) 2.dp else 1.dp,
                            color = if (activeSpeaking) ringColor else Color(0x40FFFFFF),
                            shape = CircleShape
                        )
                        .let { mod ->
                            if (occupant.isSelf) mod.clickable { menuExpanded = true } else mod
                        },
                    contentAlignment = Alignment.Center
                ) {
                    UserAvatarView(
                        avatarUrl = occupant.avatarUrl,
                        initials = occupant.initials,
                        size = circleSize,
                        fontSizeSp = if (isCompact) 11 else 12
                    )
                }

                if (occupant.isHost) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .size(15.dp)
                            .clip(CircleShape)
                            .background(Color(0xE60B111E))
                            .border(1.dp, Color(0x55FBBF24), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Star,
                            contentDescription = "Host",
                            tint = ImagineColors.AmberGold,
                            modifier = Modifier.size(10.dp)
                        )
                    }
                }

                if (occupantMuted) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .size(16.dp)
                            .clip(CircleShape)
                            .background(Color(0xEB0B111E))
                            .border(1.dp, Color(0x66FB7185), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.MicOff,
                            contentDescription = "Muted",
                            tint = ImagineColors.CoralRose,
                            modifier = Modifier.size(10.dp)
                        )
                    }
                } else if (activeSpeaking) {
                    SpeakingEqualizerBadge(
                        color = ringColor,
                        modifier = Modifier.align(Alignment.BottomCenter)
                    )
                }

                if (occupant.isSelf) {
                    DropdownMenu(
                        expanded = menuExpanded,
                        onDismissRequest = { menuExpanded = false },
                        containerColor = Color(0xF5111827)
                    ) {
                        DropdownMenuItem(
                            text = { Text(if (selfMuted) "Unmute" else "Mute", color = Color.White) },
                            leadingIcon = {
                                Icon(
                                    imageVector = if (selfMuted) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                                    contentDescription = null,
                                    tint = if (selfMuted) ImagineColors.CyanAccent else ImagineColors.AmberGold
                                )
                            },
                            onClick = {
                                menuExpanded = false
                                onToggleMute()
                            }
                        )
                        DropdownMenuItem(
                            text = { Text("Step Down", color = Color(0xFFFDA4AF)) },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Rounded.PersonRemove,
                                    contentDescription = null,
                                    tint = ImagineColors.CoralRose
                                )
                            },
                            onClick = {
                                menuExpanded = false
                                onStepDown()
                            }
                        )
                    }
                }
            }

            Text(
                text = occupant.name,
                fontSize = 10.sp,
                color = Color(0xFFE4E4E7),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 2.dp)
            )
        }
    }
}

@Composable
private fun SpeakingEqualizerBadge(color: Color, modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "voiceWave")
    val bar1 by transition.animateFloat(
        initialValue = 4f,
        targetValue = 11f,
        animationSpec = infiniteRepeatable(tween(260, easing = LinearEasing), RepeatMode.Reverse),
        label = "b1"
    )
    val bar2 by transition.animateFloat(
        initialValue = 10f,
        targetValue = 4f,
        animationSpec = infiniteRepeatable(tween(220, easing = LinearEasing), RepeatMode.Reverse),
        label = "b2"
    )
    val bar3 by transition.animateFloat(
        initialValue = 5f,
        targetValue = 12f,
        animationSpec = infiniteRepeatable(tween(300, easing = LinearEasing), RepeatMode.Reverse),
        label = "b3"
    )

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(Color(0xEB0B111E))
            .border(1.dp, color.copy(alpha = 0.6f), RoundedCornerShape(999.dp))
            .padding(horizontal = 5.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.Bottom
    ) {
        Box(modifier = Modifier.width(2.dp).height(bar1.dp).background(color, CircleShape))
        Box(modifier = Modifier.width(2.dp).height(bar2.dp).background(color, CircleShape))
        Box(modifier = Modifier.width(2.dp).height(bar3.dp).background(color, CircleShape))
    }
}
