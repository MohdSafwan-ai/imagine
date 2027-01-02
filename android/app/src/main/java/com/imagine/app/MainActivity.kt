package com.imagine.app

import android.app.PictureInPictureParams
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.widget.Toast
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import com.imagine.app.data.ApiClient
import com.imagine.app.data.InboxLocalStore
import com.imagine.app.model.CatalogMovies
import com.imagine.app.model.UserProfile
import com.imagine.app.model.WatchRoomRecord
import com.imagine.app.realtime.AppInboxRealtimeClient
import com.imagine.app.ui.screens.AccountAuthSheet
import com.imagine.app.ui.screens.AppTab
import com.imagine.app.ui.screens.HomeScreen
import com.imagine.app.ui.screens.WatchRoomScreen
import com.imagine.app.ui.theme.ImagineTheme

class MainActivity : AppCompatActivity() {

    private val deepLinkRoomCodeState = mutableStateOf<String?>(null)
    private val inPipModeState = mutableStateOf(false)
    private val activeRoomPresenceState = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowCompat.setDecorFitsSystemWindows(window, false)

        extractRoomCodeFromIntent(intent)?.let { code ->
            deepLinkRoomCodeState.value = code
        }

        val apiClient = ApiClient(applicationContext)

        setContent {
            ImagineTheme {
                val appScope = rememberCoroutineScope()
                val inboxStore = remember { InboxLocalStore(applicationContext) }
                val inboxClient = remember(appScope) { AppInboxRealtimeClient(inboxStore, appScope) }
                val unreadInboxCount by inboxStore.totalUnreadCount.collectAsState()

                var profile by remember { mutableStateOf<UserProfile?>(null) }
                var sessionChecked by remember { mutableStateOf(false) }
                var activeTab by remember { mutableStateOf(AppTab.HOME) }
                var authSheetOpen by remember { mutableStateOf(false) }

                var currentRoom by remember { mutableStateOf<WatchRoomRecord?>(null) }
                var currentInitialMovie by remember { mutableStateOf(CatalogMovies.ALL.first()) }
                var isOriginalHost by remember { mutableStateOf(false) }

                val pendingDeepLink by deepLinkRoomCodeState
                val isInPipMode by inPipModeState
                val signedInProfile = profile?.takeIf { it.id.startsWith("acct_") }

                LaunchedEffect(Unit) {
                    val res = apiClient.fetchSession()
                    if (res.profile != null) {
                        profile = res.profile
                    }
                    sessionChecked = true
                }

                LaunchedEffect(signedInProfile?.id) {
                    val active = signedInProfile
                    if (active != null) {
                        inboxStore.setActiveAccount(active.id)
                        inboxClient.start(active)
                    } else {
                        inboxClient.stop()
                        inboxStore.setActiveAccount("")
                    }
                }

                LaunchedEffect(signedInProfile) {
                    val active = signedInProfile ?: return@LaunchedEffect
                    inboxClient.updateSelfProfile(active)
                }

                DisposableEffect(inboxClient) {
                    onDispose {
                        inboxClient.stop()
                    }
                }

                LaunchedEffect(pendingDeepLink) {
                    val code = pendingDeepLink ?: return@LaunchedEffect
                    deepLinkRoomCodeState.value = null
                    val lookup = apiClient.lookupRoom(code)
                    val fetched = lookup.room
                    if (fetched != null) {
                        val cat = CatalogMovies.ALL.firstOrNull { it.id == fetched.movieId } ?: CatalogMovies.ALL.first()
                        val acctId = profile?.id
                        currentInitialMovie = cat
                        isOriginalHost = acctId != null && acctId == fetched.hostId
                        currentRoom = fetched
                        activeRoomPresenceState.value = true
                    } else {
                        Toast.makeText(
                            this@MainActivity,
                            lookup.error ?: "Could not open invite room $code.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }

                Box(modifier = Modifier.fillMaxSize()) {
                    val activeRoom = currentRoom
                    if (activeRoom != null) {
                        WatchRoomScreen(
                            api = apiClient,
                            room = activeRoom,
                            initialMovie = currentInitialMovie,
                            isOriginalHost = isOriginalHost,
                            profile = profile,
                            isInPipMode = isInPipMode,
                            onOpenSignIn = {
                                authSheetOpen = true
                            },
                            onEnterPip = { enterMiniPipMode() },
                            onExitRoom = {
                                currentRoom = null
                                activeRoomPresenceState.value = false
                            }
                        )
                    } else {
                        HomeScreen(
                            api = apiClient,
                            profile = profile,
                            sessionChecked = sessionChecked,
                            activeTab = activeTab,
                            onSelectTab = { activeTab = it },
                            authSheetOpen = authSheetOpen,
                            onSetAuthSheetOpen = { authSheetOpen = it },
                            onProfileUpdated = { updated -> profile = updated },
                            onEnterRoom = { roomRec, movie, host ->
                                currentInitialMovie = movie
                                isOriginalHost = host
                                currentRoom = roomRec
                                activeRoomPresenceState.value = true
                            },
                            inboxStore = inboxStore,
                            inboxClient = inboxClient,
                            unreadInboxCount = unreadInboxCount
                        )
                    }

                    if (activeRoom != null && authSheetOpen) {
                        AccountAuthSheet(
                            api = apiClient,
                            profile = profile,
                            onDismiss = { authSheetOpen = false },
                            onAuthenticated = { updated ->
                                profile = updated
                                authSheetOpen = false
                            },
                            onProfileChanged = { updated ->
                                profile = updated
                            },
                            onSignedOut = {
                                profile = null
                                authSheetOpen = false
                            }
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractRoomCodeFromIntent(intent)?.let { code ->
            deepLinkRoomCodeState.value = code
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (activeRoomPresenceState.value) {
            enterMiniPipMode()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        inPipModeState.value = isInPictureInPictureMode
    }

    private fun enterMiniPipMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .build()
                enterPictureInPictureMode(params)
            } catch (_: Exception) {
            }
        }
    }

    private fun extractRoomCodeFromIntent(intent: Intent?): String? {
        if (intent == null || intent.action != Intent.ACTION_VIEW) return null
        val data: Uri = intent.data ?: return null
        val segments = data.pathSegments
        val roomIdx = segments.indexOfFirst { it.equals("room", ignoreCase = true) }
        val candidate = if (roomIdx >= 0 && roomIdx + 1 < segments.size) {
            segments[roomIdx + 1].trim().uppercase()
        } else {
            null
        }
        return candidate?.takeIf { it.matches(Regex("^WT-[A-Z0-9]{4}$")) }
    }
}
