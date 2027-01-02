package com.imagine.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.imagine.app.R
import com.imagine.app.ui.theme.ImagineColors

@Composable
fun ImagineObsidianBackdrop(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier.fillMaxSize()) {
        drawRect(color = ImagineColors.VoidObsidian)
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0x2838BDF8), Color.Transparent),
                center = Offset(size.width * 0.14f, size.height * 0.08f),
                radius = size.maxDimension * 0.55f
            ),
            radius = size.maxDimension * 0.6f,
            center = Offset(size.width * 0.14f, size.height * 0.08f)
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0x1E94A3B8), Color.Transparent),
                center = Offset(size.width * 0.88f, size.height * 0.72f),
                radius = size.maxDimension * 0.52f
            ),
            radius = size.maxDimension * 0.55f,
            center = Offset(size.width * 0.88f, size.height * 0.72f)
        )
    }
}

@Composable
fun LiquidGlassCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 22.dp,
    elevated: Boolean = false,
    padding: PaddingValues = PaddingValues(14.dp),
    content: @Composable ColumnScope.() -> Unit
) {
    val shape = RoundedCornerShape(cornerRadius)
    val bgBrush = if (elevated) {
        Brush.verticalGradient(
            listOf(ImagineColors.ElevatedGlassTop, ImagineColors.ElevatedGlassBottom)
        )
    } else {
        Brush.linearGradient(
            listOf(Color(0xCC161E31), Color(0xDC0B101C))
        )
    }
    Column(
        modifier = modifier
            .clip(shape)
            .background(bgBrush)
            .border(1.dp, ImagineColors.GlassBorder, shape)
            .padding(padding),
        content = content
    )
}

@Composable
fun LiquidGlassPill(
    modifier: Modifier = Modifier,
    backgroundColor: Color = Color(0xAA141B2D),
    borderColor: Color = ImagineColors.GlassBorder,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(horizontal = 12.dp, vertical = 7.dp),
    content: @Composable RowScope.() -> Unit
) {
    val shape = RoundedCornerShape(999.dp)
    val mod = modifier
        .clip(shape)
        .background(backgroundColor)
        .border(1.dp, borderColor, shape)
        .let { if (onClick != null) it.clickable(onClick = onClick) else it }
        .padding(contentPadding)
    Row(
        modifier = mod,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        content = content
    )
}

@Composable
fun ImagineLogoBadge(size: Dp = 30.dp, modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(id = R.drawable.imagine_logo),
        contentDescription = "Imaginé",
        contentScale = ContentScale.Crop,
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape((size.value * 0.28f).dp))
            .border(1.dp, Color(0x40FFFFFF), RoundedCornerShape((size.value * 0.28f).dp))
    )
}

@Composable
fun UserAvatarView(
    avatarUrl: String?,
    initials: String,
    size: Dp = 36.dp,
    fontSizeSp: Int = 12,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(
                Brush.linearGradient(listOf(Color(0xFF1E293B), Color(0xFF0F172A)))
            )
            .border(1.dp, Color(0x38FFFFFF), CircleShape),
        contentAlignment = Alignment.Center
    ) {
        if (!avatarUrl.isNullOrBlank()) {
            SubcomposeAsyncImage(
                model = avatarUrl,
                contentDescription = initials,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                error = {
                    Text(
                        text = initials,
                        fontSize = fontSizeSp.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White
                    )
                }
            )
        } else {
            Text(
                text = initials,
                fontSize = fontSizeSp.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color.White
            )
        }
    }
}
