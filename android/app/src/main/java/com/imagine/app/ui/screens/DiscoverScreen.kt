package com.imagine.app.ui.screens

import android.widget.Toast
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
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.LocalMovies
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.compose.SubcomposeAsyncImage
import com.imagine.app.R
import com.imagine.app.data.ApiClient
import com.imagine.app.data.InboxLocalStore
import com.imagine.app.model.CinemaProvider
import com.imagine.app.model.CinemaSearchItem
import com.imagine.app.model.DemoMovie
import com.imagine.app.model.MomentPost
import com.imagine.app.model.UserProfile
import com.imagine.app.model.buildCinemaEmbedUrl
import com.imagine.app.model.computeInitials
import com.imagine.app.model.toDemoMovie
import com.imagine.app.ui.components.ImagineLogoBadge
import com.imagine.app.ui.components.ImagineObsidianBackdrop
import com.imagine.app.ui.components.LiquidGlassCard
import com.imagine.app.ui.components.LiquidGlassPill
import com.imagine.app.ui.components.UserAvatarView
import com.imagine.app.ui.theme.ImagineColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID

private enum class DiscoverSection { MOVIES, MOMENTS }
private enum class MediaFilter(val label: String) { ALL("All"), MOVIES("Movies"), SERIES("Series") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DiscoverScreen(
    api: ApiClient,
    inboxStore: InboxLocalStore,
    profile: UserProfile?,
    onCreateRoomWithMovie: (DemoMovie) -> Unit,
    onJoinRoomCode: (String) -> Unit,
    onRequireSignIn: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val focusManager = LocalFocusManager.current
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val gridColumns = when {
        screenWidthDp >= 900 -> 4
        screenWidthDp >= 600 -> 3
        else -> 2
    }

    var section by remember { mutableStateOf(DiscoverSection.MOVIES) }
    var filter by remember { mutableStateOf(MediaFilter.ALL) }
    var query by remember { mutableStateOf("") }

    var trendingItems by remember { mutableStateOf<List<CinemaSearchItem>>(emptyList()) }
    var searchResults by remember { mutableStateOf<List<CinemaSearchItem>>(emptyList()) }
    var isLoadingTrending by remember { mutableStateOf(true) }
    var isSearching by remember { mutableStateOf(false) }

    var previewItem by remember { mutableStateOf<CinemaSearchItem?>(null) }
    var postMomentOpen by remember { mutableStateOf(false) }
    var preselectedMomentMovie by remember { mutableStateOf<CinemaSearchItem?>(null) }
    var resolvingMomentId by remember { mutableStateOf<String?>(null) }

    val isSignedIn = profile != null && profile.id.startsWith("acct_")
    val moments by inboxStore.moments.collectAsState()

    fun openPostMoment(attached: CinemaSearchItem? = null) {
        if (!isSignedIn) {
            Toast.makeText(context, "Sign in to post local Screening Moments.", Toast.LENGTH_SHORT).show()
            onRequireSignIn()
            return
        }
        preselectedMomentMovie = attached
        postMomentOpen = true
    }

    LaunchedEffect(Unit) {
        isLoadingTrending = true
        trendingItems = api.fetchTrendingCinema()
        isLoadingTrending = false
    }

    LaunchedEffect(query) {
        val clean = query.trim()
        if (clean.length < 2) {
            searchResults = emptyList()
            isSearching = false
            return@LaunchedEffect
        }
        isSearching = true
        delay(360)
        searchResults = api.searchCinema(clean)
        isSearching = false
    }

    val activeSourceItems = if (query.trim().length >= 2) searchResults else trendingItems
    val filteredItems = remember(activeSourceItems, filter) {
        when (filter) {
            MediaFilter.ALL -> activeSourceItems
            MediaFilter.MOVIES -> activeSourceItems.filter { !it.mediaType.equals("tv", ignoreCase = true) }
            MediaFilter.SERIES -> activeSourceItems.filter { it.mediaType.equals("tv", ignoreCase = true) }
        }
    }

    val heroSpotlight = remember(trendingItems) { trendingItems.firstOrNull() }

    Box(modifier = modifier.fillMaxSize()) {
        ImagineObsidianBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
        ) {
            // Top Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 12.dp),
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
                            text = "Discover",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                        Text(
                            text = "Trending Cinema & Local Moments",
                            fontSize = 11.sp,
                            color = ImagineColors.TextSecondary
                        )
                    }
                }

                LiquidGlassPill(
                    backgroundColor = Color(0x2838BDF8),
                    borderColor = Color(0x5538BDF8),
                    onClick = { openPostMoment(null) },
                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 7.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = "Post Moment",
                        tint = ImagineColors.CyanAccent,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "Moment",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ImagineColors.TextPrimary
                    )
                }
            }

            // Section Toggle: Movies | Moments
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val moviesActive = section == DiscoverSection.MOVIES
                LiquidGlassPill(
                    backgroundColor = if (moviesActive) ImagineColors.CyanAccent else Color(0xAA0D1322),
                    borderColor = if (moviesActive) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                    onClick = { section = DiscoverSection.MOVIES },
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 9.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Movie,
                            contentDescription = null,
                            tint = if (moviesActive) ImagineColors.VoidObsidian else ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Movies",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (moviesActive) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                        )
                    }
                }

                val momentsActive = section == DiscoverSection.MOMENTS
                LiquidGlassPill(
                    backgroundColor = if (momentsActive) ImagineColors.CyanAccent else Color(0xAA0D1322),
                    borderColor = if (momentsActive) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                    onClick = { section = DiscoverSection.MOMENTS },
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 9.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = if (momentsActive) ImagineColors.VoidObsidian else ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = if (moments.isEmpty()) "Moments" else "Moments (${moments.size})",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (momentsActive) ImagineColors.VoidObsidian else ImagineColors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            if (section == DiscoverSection.MOVIES) {
                // Search Bar + Filter Pills
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0xCC0D1322))
                            .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(16.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = "Search",
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(19.dp)
                        )
                        Box(modifier = Modifier.weight(1f)) {
                            if (query.isEmpty()) {
                                Text(
                                    text = "Search movies, anime, series...",
                                    fontSize = 14.sp,
                                    color = ImagineColors.TextMuted
                                )
                            }
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it },
                                singleLine = true,
                                textStyle = TextStyle(
                                    color = ImagineColors.TextPrimary,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium
                                ),
                                cursorBrush = SolidColor(ImagineColors.CyanAccent),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(
                                    onSearch = {
                                        focusManager.clearFocus()
                                        val clean = query.trim()
                                        if (clean.length >= 2) {
                                            scope.launch {
                                                isSearching = true
                                                searchResults = api.searchCinema(clean)
                                                isSearching = false
                                            }
                                        }
                                    }
                                ),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        if (isSearching) {
                            CircularProgressIndicator(
                                color = ImagineColors.CyanAccent,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(16.dp)
                            )
                        } else if (query.isNotEmpty()) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Clear search",
                                tint = ImagineColors.TextSecondary,
                                modifier = Modifier
                                    .size(18.dp)
                                    .clickable { query = "" }
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        MediaFilter.entries.forEach { option ->
                            val selected = filter == option
                            LiquidGlassPill(
                                backgroundColor = if (selected) Color.White else Color(0x990D1322),
                                borderColor = if (selected) Color.White else ImagineColors.GlassBorder,
                                onClick = { filter = option },
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = option.label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (selected) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                                )
                            }
                        }

                        if (moments.isNotEmpty()) {
                            LiquidGlassPill(
                                backgroundColor = Color(0x2238BDF8),
                                borderColor = Color(0x4438BDF8),
                                onClick = { section = DiscoverSection.MOMENTS },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.AutoAwesome,
                                    contentDescription = null,
                                    tint = ImagineColors.CyanAccent,
                                    modifier = Modifier.size(13.dp)
                                )
                                Text(
                                    text = "${moments.size} Screening Moments",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = ImagineColors.CyanAccent
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                // Poster Grid
                LazyVerticalGrid(
                    columns = GridCells.Fixed(gridColumns),
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = 18.dp,
                        end = 18.dp,
                        top = 4.dp,
                        bottom = 112.dp
                    ),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    if (query.trim().length < 2 && heroSpotlight != null) {
                        item(span = { GridItemSpan(gridColumns) }, key = "spotlight_banner") {
                            SpotlightCinemaBanner(
                                spotlight = heroSpotlight,
                                onClick = { previewItem = heroSpotlight }
                            )
                        }
                    }

                    if (query.trim().length < 2 && moments.isNotEmpty()) {
                        item(span = { GridItemSpan(gridColumns) }, key = "moments_peek") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "SCREENING MOMENTS",
                                        fontSize = 11.sp,
                                        letterSpacing = 1.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = ImagineColors.CyanAccent
                                    )
                                    Text(
                                        text = "See all",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = ImagineColors.TextSecondary,
                                        modifier = Modifier.clickable { section = DiscoverSection.MOMENTS }
                                    )
                                }
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    items(moments.take(6), key = { it.id }) { m ->
                                        MomentMiniChip(
                                            moment = m,
                                            onTap = {
                                                if (!m.roomCode.isNullOrBlank()) {
                                                    onJoinRoomCode(m.roomCode)
                                                } else {
                                                    section = DiscoverSection.MOMENTS
                                                }
                                            }
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item(span = { GridItemSpan(gridColumns) }, key = "grid_label") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = if (query.trim().length >= 2) {
                                    "SEARCH RESULTS"
                                } else {
                                    "TRENDING TONIGHT"
                                },
                                fontSize = 11.sp,
                                letterSpacing = 1.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF94A3B8)
                            )
                            Text(
                                text = "${filteredItems.size} titles",
                                fontSize = 11.sp,
                                color = ImagineColors.TextMuted
                            )
                        }
                    }

                    if ((isLoadingTrending && query.trim().length < 2) || (isSearching && filteredItems.isEmpty())) {
                        items(6, key = { "skeleton_$it" }) {
                            PosterSkeletonCard()
                        }
                    } else if (filteredItems.isEmpty()) {
                        item(span = { GridItemSpan(gridColumns) }, key = "empty_cinema") {
                            LiquidGlassCard(
                                cornerRadius = 22.dp,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 20.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.LocalMovies,
                                        contentDescription = null,
                                        tint = ImagineColors.CyanAccent,
                                        modifier = Modifier.size(34.dp)
                                    )
                                    Text(
                                        text = if (query.trim().length >= 2) "No matches for \"$query\"" else "Catalog is refreshing",
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = ImagineColors.TextPrimary
                                    )
                                    Text(
                                        text = if (query.trim().length >= 2) {
                                            "Try another movie, series, or anime title."
                                        } else {
                                            "Tap below to reload trending titles."
                                        },
                                        fontSize = 12.sp,
                                        color = ImagineColors.TextSecondary
                                    )
                                    if (query.trim().length < 2) {
                                        Spacer(modifier = Modifier.height(4.dp))
                                        LiquidGlassPill(
                                            backgroundColor = Color(0x2838BDF8),
                                            borderColor = ImagineColors.CyanAccent,
                                            onClick = {
                                                scope.launch {
                                                    isLoadingTrending = true
                                                    trendingItems = api.fetchTrendingCinema()
                                                    isLoadingTrending = false
                                                }
                                            }
                                        ) {
                                            Text(
                                                text = "Retry Trending",
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = ImagineColors.CyanAccent
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        itemsIndexed(
                            items = filteredItems,
                            key = { idx, it -> "${it.mediaType}_${it.id}_$idx" }
                        ) { _, item ->
                            CinemaPosterCard(
                                item = item,
                                onClick = { previewItem = item }
                            )
                        }
                    }
                }
            } else {
                // Moments Feed
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = 18.dp,
                        end = 18.dp,
                        top = 2.dp,
                        bottom = 112.dp
                    ),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item(key = "moments_privacy") {
                        LiquidGlassCard(
                            cornerRadius = 18.dp,
                            padding = PaddingValues(12.dp)
                        ) {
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
                                    Image(
                                        painter = painterResource(id = R.drawable.art_emoji),
                                        contentDescription = null,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(12.dp))
                                    )
                                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            text = "Screening Moments",
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = ImagineColors.TextPrimary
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
                                                text = "Stored on your phone • 0 KB cloud",
                                                fontSize = 11.sp,
                                                color = ImagineColors.TextSecondary
                                            )
                                        }
                                    }
                                }

                                LiquidGlassPill(
                                    backgroundColor = ImagineColors.CyanAccent,
                                    borderColor = ImagineColors.CyanAccent,
                                    onClick = { openPostMoment(null) },
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp)
                                ) {
                                    Text(
                                        text = "+ Post",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = ImagineColors.VoidObsidian
                                    )
                                }
                            }
                        }
                    }

                    if (moments.isEmpty()) {
                        item(key = "moments_empty") {
                            LiquidGlassCard(
                                cornerRadius = 22.dp,
                                padding = PaddingValues(0.dp)
                            ) {
                                Column {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(140.dp)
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
                                                    Brush.verticalGradient(
                                                        listOf(Color(0x2207090F), Color(0xEE0D1322))
                                                    )
                                                )
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.padding(16.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text(
                                            text = "No Screening Moments yet",
                                            fontSize = 16.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = ImagineColors.TextPrimary
                                        )
                                        Text(
                                            text = "Pin tonight's movie pick, drop a quick vibe note, or attach an active WT-XXXX room code for one-tap joining.",
                                            fontSize = 13.sp,
                                            lineHeight = 18.sp,
                                            color = ImagineColors.TextSecondary
                                        )
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Button(
                                            onClick = { openPostMoment(null) },
                                            shape = RoundedCornerShape(999.dp),
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = ImagineColors.CyanAccent,
                                                contentColor = ImagineColors.VoidObsidian
                                            ),
                                            modifier = Modifier.fillMaxWidth().height(46.dp)
                                        ) {
                                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text("Post First Moment", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        items(moments, key = { it.id }) { moment ->
                            val canDelete = moment.authorId == (profile?.id ?: "local-guest") ||
                                moment.authorId == "local-guest"
                            MomentFeedCard(
                                moment = moment,
                                canDelete = canDelete,
                                isResolvingMovie = resolvingMomentId == moment.id,
                                onDelete = { inboxStore.deleteMoment(moment.id) },
                                onJoinRoom = { code -> onJoinRoomCode(code) },
                                onWatchMovie = {
                                    val title = moment.movieTitle ?: return@MomentFeedCard
                                    val cached = (trendingItems + searchResults).firstOrNull { item ->
                                        (!moment.imdbId.isNullOrBlank() && item.imdbId == moment.imdbId) ||
                                            item.title.equals(title, ignoreCase = true)
                                    }
                                    if (cached != null) {
                                        onCreateRoomWithMovie(cached.toDemoMovie())
                                    } else if (!moment.imdbId.isNullOrBlank()) {
                                        val (_, embedUrl) = buildCinemaEmbedUrl(
                                            provider = CinemaProvider.VIDSRC,
                                            mediaType = "movie",
                                            id = moment.imdbId
                                        )
                                        val fallbackItem = CinemaSearchItem(
                                            id = moment.imdbId,
                                            imdbId = moment.imdbId,
                                            title = title,
                                            mediaType = "movie",
                                            poster = moment.posterUrl,
                                            embedUrl = embedUrl
                                        )
                                        onCreateRoomWithMovie(fallbackItem.toDemoMovie(preferredProvider = CinemaProvider.VIDSRC))
                                    } else {
                                        scope.launch {
                                            resolvingMomentId = moment.id
                                            val found = api.searchCinema(title).firstOrNull()
                                            resolvingMomentId = null
                                            if (found != null) {
                                                onCreateRoomWithMovie(found.toDemoMovie())
                                            } else {
                                                Toast.makeText(context, "Could not locate \"$title\" right now.", Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    }
                                }
                            )
                        }
                    }
                }
            }
        }

        // Movie Preview Bottom Sheet
        val activePreview = previewItem
        if (activePreview != null) {
            CinemaPreviewSheet(
                item = activePreview,
                onDismiss = { previewItem = null },
                onWatchInRoom = { movie ->
                    previewItem = null
                    onCreateRoomWithMovie(movie)
                },
                onShareMoment = {
                    val attached = activePreview
                    previewItem = null
                    openPostMoment(attached)
                }
            )
        }

        // Post Moment Bottom Sheet
        if (postMomentOpen) {
            PostMomentSheet(
                profile = profile,
                trendingItems = trendingItems,
                initialMovie = preselectedMomentMovie,
                onDismiss = { postMomentOpen = false },
                onRequireSignIn = {
                    postMomentOpen = false
                    onRequireSignIn()
                },
                onPost = { post ->
                    if (profile != null && profile.id.startsWith("acct_")) {
                        inboxStore.setActiveAccount(profile.id)
                        inboxStore.addMoment(post)
                        postMomentOpen = false
                        section = DiscoverSection.MOMENTS
                        Toast.makeText(context, "Moment posted locally!", Toast.LENGTH_SHORT).show()
                    } else {
                        postMomentOpen = false
                        onRequireSignIn()
                    }
                }
            )
        }
    }
}

@Composable
private fun SpotlightCinemaBanner(
    spotlight: CinemaSearchItem,
    onClick: () -> Unit
) {
    val shape = RoundedCornerShape(22.dp)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(178.dp)
            .clip(shape)
            .background(ImagineColors.DeepSlate)
            .border(1.dp, Color(0x3338BDF8), shape)
            .clickable(onClick = onClick)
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
                        listOf(
                            Color(0xEE07090F),
                            Color(0xB807090F),
                            Color(0x4407090F)
                        )
                    )
                )
        )
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                LiquidGlassPill(
                    backgroundColor = Color(0x3338BDF8),
                    borderColor = Color(0x6638BDF8),
                    contentPadding = PaddingValues(horizontal = 9.dp, vertical = 3.dp)
                ) {
                    Text(
                        text = "FEATURED TONIGHT",
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.8.sp,
                        color = ImagineColors.CyanAccent
                    )
                }
                Text(
                    text = spotlight.title,
                    fontSize = 19.sp,
                    lineHeight = 23.sp,
                    fontWeight = FontWeight.Bold,
                    color = ImagineColors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = buildString {
                        append(if (spotlight.mediaType.equals("tv", ignoreCase = true)) "Series" else "Movie")
                        if (spotlight.year.isNotBlank()) append(" • ${spotlight.year}")
                        if (spotlight.quality.isNotBlank()) append(" • ${spotlight.quality}")
                    },
                    fontSize = 12.sp,
                    color = ImagineColors.TextSecondary
                )
                Spacer(modifier = Modifier.height(2.dp))
                LiquidGlassPill(
                    backgroundColor = ImagineColors.CyanAccent,
                    borderColor = ImagineColors.CyanAccent,
                    onClick = onClick,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        tint = ImagineColors.VoidObsidian,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "Watch Together",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.VoidObsidian
                    )
                }
            }

            if (!spotlight.poster.isNullOrBlank()) {
                AsyncImage(
                    model = spotlight.poster,
                    contentDescription = spotlight.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .width(92.dp)
                        .aspectRatio(2f / 3f)
                        .clip(RoundedCornerShape(14.dp))
                        .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(14.dp))
                )
            }
        }
    }
}

@Composable
private fun CinemaPosterCard(
    item: CinemaSearchItem,
    onClick: () -> Unit
) {
    val shape = RoundedCornerShape(18.dp)
    val isTv = item.mediaType.equals("tv", ignoreCase = true)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Color(0xD80D1322))
            .border(1.dp, ImagineColors.GlassBorder, shape)
            .clickable(onClick = onClick)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .background(Color(0xFF0A0F1C))
        ) {
            SubcomposeAsyncImage(
                model = item.poster,
                contentDescription = item.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                loading = {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF0D1322)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Movie,
                            contentDescription = null,
                            tint = Color(0x4494A3B8),
                            modifier = Modifier.size(26.dp)
                        )
                    }
                },
                error = {
                    Box(modifier = Modifier.fillMaxSize()) {
                        Image(
                            painter = painterResource(id = R.drawable.art_clapper),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(Color(0x6607090F))
                        )
                    }
                }
            )

            // Bottom subtle vignette
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .align(Alignment.BottomCenter)
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, Color(0xE60D1322))
                        )
                    )
            )

            // Top badges
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(7.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (isTv) Color(0xCC0F172A) else Color(0xCC07090F))
                        .border(
                            1.dp,
                            if (isTv) Color(0x8838BDF8) else Color(0x33FFFFFF),
                            RoundedCornerShape(999.dp)
                        )
                        .padding(horizontal = 7.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = if (isTv) "SERIES" else "MOVIE",
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (isTv) ImagineColors.CyanAccent else ImagineColors.TextPrimary
                    )
                }

                if (item.quality.isNotBlank()) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xDD38BDF8))
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text(
                            text = item.quality.uppercase().take(6),
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.VoidObsidian
                        )
                    }
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            Text(
                text = item.title,
                fontSize = 13.sp,
                lineHeight = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = ImagineColors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = item.year.ifBlank { if (isTv) "Series" else "HD Stream" },
                fontSize = 11.sp,
                color = ImagineColors.TextSecondary,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun PosterSkeletonCard() {
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Color(0xAA0D1322))
            .border(1.dp, ImagineColors.GlassBorder, shape)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .background(Color(0xFF131B2E))
        )
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.8f)
                    .height(12.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color(0xFF1E293B))
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.4f)
                    .height(10.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color(0xFF162033))
            )
        }
    }
}

@Composable
private fun MomentMiniChip(
    moment: MomentPost,
    onTap: () -> Unit
) {
    LiquidGlassPill(
        backgroundColor = Color(0xCC0D1322),
        borderColor = if (!moment.roomCode.isNullOrBlank()) Color(0x5538BDF8) else ImagineColors.GlassBorder,
        onClick = onTap,
        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp)
    ) {
        UserAvatarView(
            avatarUrl = moment.authorAvatarUrl,
            initials = computeInitials(moment.authorName),
            size = 24.dp,
            fontSizeSp = 9
        )
        Column(modifier = Modifier.width(116.dp)) {
            Text(
                text = moment.movieTitle ?: moment.authorName,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = ImagineColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = moment.roomCode?.let { "Join $it" } ?: moment.caption,
                fontSize = 10.sp,
                color = if (!moment.roomCode.isNullOrBlank()) ImagineColors.CyanAccent else ImagineColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun MomentFeedCard(
    moment: MomentPost,
    canDelete: Boolean,
    isResolvingMovie: Boolean,
    onDelete: () -> Unit,
    onWatchMovie: () -> Unit,
    onJoinRoom: (String) -> Unit
) {
    LiquidGlassCard(cornerRadius = 20.dp, padding = PaddingValues(14.dp)) {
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
                UserAvatarView(
                    avatarUrl = moment.authorAvatarUrl,
                    initials = computeInitials(moment.authorName),
                    size = 38.dp,
                    fontSizeSp = 12
                )
                Column {
                    Text(
                        text = moment.authorName,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ImagineColors.TextPrimary
                    )
                    Text(
                        text = formatRelativeTime(moment.createdAtMs),
                        fontSize = 11.sp,
                        color = ImagineColors.TextMuted
                    )
                }
            }
            if (canDelete) {
                IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                    Icon(
                        imageVector = Icons.Rounded.Delete,
                        contentDescription = "Delete moment",
                        tint = ImagineColors.TextMuted,
                        modifier = Modifier.size(17.dp)
                    )
                }
            }
        }

        if (moment.caption.isNotBlank()) {
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = moment.caption,
                fontSize = 14.sp,
                lineHeight = 20.sp,
                color = ImagineColors.TextPrimary
            )
        }

        if (!moment.movieTitle.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(10.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0x9907090F))
                    .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(14.dp))
                    .padding(10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (!moment.posterUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = moment.posterUrl,
                        contentDescription = moment.movieTitle,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .width(44.dp)
                            .aspectRatio(2f / 3f)
                            .clip(RoundedCornerShape(8.dp))
                    )
                } else {
                    Image(
                        painter = painterResource(id = R.drawable.art_clapper),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .width(44.dp)
                            .aspectRatio(2f / 3f)
                            .clip(RoundedCornerShape(8.dp))
                    )
                }

                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = "ATTACHED MOVIE",
                        fontSize = 9.sp,
                        letterSpacing = 0.8.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.CyanAccent
                    )
                    Text(
                        text = moment.movieTitle,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ImagineColors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                LiquidGlassPill(
                    backgroundColor = ImagineColors.CyanAccent,
                    borderColor = ImagineColors.CyanAccent,
                    onClick = if (isResolvingMovie) null else onWatchMovie,
                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp)
                ) {
                    if (isResolvingMovie) {
                        CircularProgressIndicator(
                            color = ImagineColors.VoidObsidian,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(13.dp)
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint = ImagineColors.VoidObsidian,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                    Text(
                        text = "Watch",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.VoidObsidian
                    )
                }
            }
        }

        if (!moment.roomCode.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(10.dp))
            LiquidGlassPill(
                backgroundColor = Color(0x2438BDF8),
                borderColor = Color(0x6638BDF8),
                onClick = { onJoinRoom(moment.roomCode) },
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                modifier = Modifier.fillMaxWidth()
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
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.Login,
                            contentDescription = null,
                            tint = ImagineColors.CyanAccent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Join Room ${moment.roomCode}",
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary
                        )
                    }
                    Text(
                        text = "Tap to enter",
                        fontSize = 11.sp,
                        color = ImagineColors.CyanAccent
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CinemaPreviewSheet(
    item: CinemaSearchItem,
    onDismiss: () -> Unit,
    onWatchInRoom: (DemoMovie) -> Unit,
    onShareMoment: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val isTv = item.mediaType.equals("tv", ignoreCase = true)
    var season by remember(item.id) { mutableIntStateOf(1) }
    var episode by remember(item.id) { mutableIntStateOf(1) }
    var provider by remember(item.id) { mutableStateOf(CinemaProvider.CINESRC) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0B101D),
        contentColor = ImagineColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalAlignment = Alignment.Top
            ) {
                SubcomposeAsyncImage(
                    model = item.poster,
                    contentDescription = item.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .width(104.dp)
                        .aspectRatio(2f / 3f)
                        .clip(RoundedCornerShape(16.dp))
                        .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(16.dp)),
                    error = {
                        Image(
                            painter = painterResource(id = R.drawable.art_clapper),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                )

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Text(
                            text = item.title,
                            fontSize = 19.sp,
                            lineHeight = 23.sp,
                            fontWeight = FontWeight.Bold,
                            color = ImagineColors.TextPrimary,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Close",
                                tint = ImagineColors.TextSecondary
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        LiquidGlassPill(
                            backgroundColor = Color(0x2838BDF8),
                            borderColor = Color(0x5538BDF8),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 3.dp)
                        ) {
                            Icon(
                                imageVector = if (isTv) Icons.Rounded.Tv else Icons.Rounded.Movie,
                                contentDescription = null,
                                tint = ImagineColors.CyanAccent,
                                modifier = Modifier.size(12.dp)
                            )
                            Text(
                                text = if (isTv) "Series" else "Movie",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.CyanAccent
                            )
                        }
                        if (item.year.isNotBlank()) {
                            LiquidGlassPill(contentPadding = PaddingValues(horizontal = 8.dp, vertical = 3.dp)) {
                                Text(item.year, fontSize = 11.sp, color = ImagineColors.TextSecondary)
                            }
                        }
                        if (item.quality.isNotBlank()) {
                            LiquidGlassPill(contentPadding = PaddingValues(horizontal = 8.dp, vertical = 3.dp)) {
                                Text(item.quality, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = ImagineColors.TextPrimary)
                            }
                        }
                    }

                    Text(
                        text = if (isTv) {
                            "Choose your Season & Episode below, then launch a synced private theater room for friends."
                        } else {
                            "Starts a private screening room with native LiveKit voice seats and synchronized playback."
                        },
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
            }

            if (isTv) {
                LiquidGlassCard(cornerRadius = 16.dp, padding = PaddingValues(12.dp)) {
                    Text(
                        text = "EPISODE SELECTOR",
                        fontSize = 10.sp,
                        letterSpacing = 0.8.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.CyanAccent
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        NumberStepper(
                            label = "Season",
                            value = season,
                            onDecrement = { if (season > 1) season-- },
                            onIncrement = { if (season < 50) season++ },
                            modifier = Modifier.weight(1f)
                        )
                        NumberStepper(
                            label = "Episode",
                            value = episode,
                            onDecrement = { if (episode > 1) episode-- },
                            onIncrement = { if (episode < 200) episode++ },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "STREAM SERVER",
                    fontSize = 10.sp,
                    letterSpacing = 0.8.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF94A3B8)
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    CinemaProvider.entries.forEach { p ->
                        val active = provider == p
                        LiquidGlassPill(
                            backgroundColor = if (active) Color.White else Color(0x88131B2E),
                            borderColor = if (active) Color.White else ImagineColors.GlassBorder,
                            onClick = { provider = p },
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center
                            ) {
                                Text(
                                    text = p.label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (active) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                                )
                            }
                        }
                    }
                }
            }

            Button(
                onClick = {
                    val movie = item.toDemoMovie(
                        preferredProvider = provider,
                        season = season,
                        episode = episode
                    )
                    onWatchInRoom(movie)
                },
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = ImagineColors.CyanAccent,
                    contentColor = ImagineColors.VoidObsidian
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = if (isTv) "Watch S${season}E${episode} in Private Room" else "Watch in Private Room",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
            }

            OutlinedButton(
                onClick = onShareMoment,
                shape = RoundedCornerShape(999.dp),
                border = androidx.compose.foundation.BorderStroke(1.dp, ImagineColors.GlassBorderStrong),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = Color(0x660D1322),
                    contentColor = ImagineColors.TextPrimary
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
            ) {
                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = ImagineColors.CyanAccent, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Share as Local Moment", fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@Composable
private fun NumberStepper(
    label: String,
    value: Int,
    onDecrement: () -> Unit,
    onIncrement: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0xAA07090F))
            .border(1.dp, ImagineColors.GlassBorder, RoundedCornerShape(12.dp))
            .padding(horizontal = 6.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        IconButton(onClick = onDecrement, modifier = Modifier.size(30.dp)) {
            Icon(Icons.Rounded.Remove, contentDescription = "Decrease $label", tint = ImagineColors.TextPrimary, modifier = Modifier.size(16.dp))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, fontSize = 9.sp, color = ImagineColors.TextMuted)
            Text(
                text = value.toString(),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = ImagineColors.CyanAccent
            )
        }
        IconButton(onClick = onIncrement, modifier = Modifier.size(30.dp)) {
            Icon(Icons.Rounded.Add, contentDescription = "Increase $label", tint = ImagineColors.TextPrimary, modifier = Modifier.size(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PostMomentSheet(
    profile: UserProfile?,
    trendingItems: List<CinemaSearchItem>,
    initialMovie: CinemaSearchItem?,
    onDismiss: () -> Unit,
    onRequireSignIn: () -> Unit,
    onPost: (MomentPost) -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var caption by remember { mutableStateOf("") }
    var roomCode by remember { mutableStateOf("") }
    var selectedMovie by remember(initialMovie) { mutableStateOf(initialMovie) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val uniqueTrending = remember(trendingItems) { trendingItems.distinctBy { it.id }.take(10) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFA0B101D),
        contentColor = ImagineColors.TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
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
                        text = "New Screening Moment",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = ImagineColors.TextPrimary
                    )
                    Text(
                        text = "Saved locally on this phone • 0 KB cloud",
                        fontSize = 11.sp,
                        color = ImagineColors.TextSecondary
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close", tint = ImagineColors.TextSecondary)
                }
            }

            if (profile == null) {
                LiquidGlassPill(
                    backgroundColor = Color(0x2238BDF8),
                    borderColor = Color(0x4438BDF8),
                    onClick = onRequireSignIn,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Posting as Guest • Tap to Sign In with your name & avatar",
                        fontSize = 11.sp,
                        color = ImagineColors.CyanAccent
                    )
                }
            }

            // Caption Input
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(92.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0x990D1322))
                    .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(16.dp))
                    .padding(12.dp)
            ) {
                if (caption.isEmpty()) {
                    Text(
                        text = "What are we watching tonight? Drop a vibe note...",
                        fontSize = 13.sp,
                        color = ImagineColors.TextMuted
                    )
                }
                BasicTextField(
                    value = caption,
                    onValueChange = { if (it.length <= 220) { caption = it; errorMsg = null } },
                    textStyle = TextStyle(
                        color = ImagineColors.TextPrimary,
                        fontSize = 14.sp,
                        lineHeight = 20.sp
                    ),
                    cursorBrush = SolidColor(ImagineColors.CyanAccent),
                    modifier = Modifier.fillMaxSize()
                )
            }

            // Optional Movie Attachment
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "ATTACH TRENDING MOVIE (OPTIONAL)",
                    fontSize = 10.sp,
                    letterSpacing = 0.8.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF94A3B8)
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item(key = "none_movie") {
                        val active = selectedMovie == null
                        LiquidGlassPill(
                            backgroundColor = if (active) Color.White else Color(0x88131B2E),
                            borderColor = if (active) Color.White else ImagineColors.GlassBorder,
                            onClick = { selectedMovie = null },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp)
                        ) {
                            Text(
                                text = "None",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (active) ImagineColors.VoidObsidian else ImagineColors.TextPrimary
                            )
                        }
                    }
                    itemsIndexed(uniqueTrending, key = { idx, it -> "pick_${it.id}_$idx" }) { _, mv ->
                        val active = selectedMovie?.id == mv.id
                        LiquidGlassPill(
                            backgroundColor = if (active) Color(0x3338BDF8) else Color(0x88131B2E),
                            borderColor = if (active) ImagineColors.CyanAccent else ImagineColors.GlassBorder,
                            onClick = { selectedMovie = mv },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            if (!mv.poster.isNullOrBlank()) {
                                AsyncImage(
                                    model = mv.poster,
                                    contentDescription = mv.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(20.dp)
                                        .clip(RoundedCornerShape(4.dp))
                                )
                            }
                            Text(
                                text = mv.title.take(18),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ImagineColors.TextPrimary,
                                maxLines = 1
                            )
                        }
                    }
                }
            }

            // Optional Room Code
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0x990D1322))
                    .border(1.dp, ImagineColors.GlassBorderStrong, RoundedCornerShape(14.dp))
                    .padding(horizontal = 12.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "WT-",
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                    color = ImagineColors.CyanAccent,
                    fontSize = 13.sp
                )
                Box(modifier = Modifier.weight(1f)) {
                    if (roomCode.isEmpty()) {
                        Text(
                            text = "Optional room code suffix (e.g. 8492)",
                            fontSize = 12.sp,
                            color = ImagineColors.TextMuted
                        )
                    }
                    BasicTextField(
                        value = roomCode,
                        onValueChange = {
                            roomCode = it.uppercase().replace(Regex("[^A-Z0-9-]"), "").removePrefix("WT-").take(8)
                            errorMsg = null
                        },
                        singleLine = true,
                        textStyle = TextStyle(
                            color = ImagineColors.TextPrimary,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        ),
                        cursorBrush = SolidColor(ImagineColors.CyanAccent),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            AnimatedVisibility(visible = !errorMsg.isNullOrBlank()) {
                Text(errorMsg.orEmpty(), fontSize = 12.sp, color = ImagineColors.CoralRose)
            }

            Button(
                onClick = {
                    val cleanCaption = caption.trim()
                    val normalizedRoom = roomCode.trim().uppercase().takeIf { it.isNotEmpty() }?.let { "WT-$it" }
                    if (cleanCaption.isEmpty() && selectedMovie == null && normalizedRoom == null) {
                        errorMsg = "Write a caption, attach a movie, or add a room code."
                        return@Button
                    }
                    if (normalizedRoom != null && !normalizedRoom.matches(Regex("^WT-[A-Z0-9]{4,8}$"))) {
                        errorMsg = "Room code must look like WT-8492."
                        return@Button
                    }
                    val post = MomentPost(
                        id = "mom_${UUID.randomUUID().toString().take(10)}",
                        authorId = profile?.id ?: "local-guest",
                        authorName = profile?.displayName?.ifBlank { "Movie Buff" } ?: "Movie Buff",
                        authorAvatarUrl = profile?.avatarUrl.orEmpty(),
                        caption = cleanCaption,
                        movieTitle = selectedMovie?.title,
                        posterUrl = selectedMovie?.poster,
                        imdbId = selectedMovie?.imdbId,
                        roomCode = normalizedRoom,
                        createdAtMs = System.currentTimeMillis()
                    )
                    onPost(post)
                },
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = ImagineColors.CyanAccent,
                    contentColor = ImagineColors.VoidObsidian
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("Post Moment", fontWeight = FontWeight.Bold, fontSize = 14.sp)
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

private fun formatRelativeTime(epochMs: Long): String {
    val diffSec = ((System.currentTimeMillis() - epochMs) / 1000L).coerceAtLeast(0L)
    return when {
        diffSec < 60L -> "Just now"
        diffSec < 3600L -> "${diffSec / 60L}m ago"
        diffSec < 86_400L -> "${diffSec / 3600L}h ago"
        else -> "${diffSec / 86_400L}d ago"
    }
}
