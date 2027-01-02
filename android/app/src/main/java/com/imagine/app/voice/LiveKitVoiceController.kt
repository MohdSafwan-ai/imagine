package com.imagine.app.voice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import com.imagine.app.VoiceForegroundService
import com.imagine.app.data.ApiClient
import com.imagine.app.model.VoiceConnectionStatus
import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class LiveKitVoiceController(
    private val context: Context,
    private val api: ApiClient,
    private val scope: CoroutineScope
) {
    private var room: Room? = null
    private var eventsJob: Job? = null
    private var currentRoomCode: String = ""
    private var currentParticipantId: String = ""
    private var currentParticipantName: String = "Member"
    private var currentRoomName: String = "Watch Room"

    private val _status = MutableStateFlow(VoiceConnectionStatus.IDLE)
    val status: StateFlow<VoiceConnectionStatus> = _status.asStateFlow()

    private val _isMuted = MutableStateFlow(true)
    val isMuted: StateFlow<Boolean> = _isMuted.asStateFlow()

    private val _speakingIds = MutableStateFlow<Set<String>>(emptySet())
    val speakingIds: StateFlow<Set<String>> = _speakingIds.asStateFlow()

    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()

    private val _noiseSuppression = MutableStateFlow(true)
    val noiseSuppression: StateFlow<Boolean> = _noiseSuppression.asStateFlow()

    fun hasMicPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun joinAsListener(
        roomCode: String,
        roomName: String,
        participantId: String,
        participantName: String
    ) {
        currentRoomCode = roomCode
        currentRoomName = roomName
        currentParticipantId = participantId
        currentParticipantName = participantName

        scope.launch {
            connectInternal(mode = "listener", seatIndex = null, enableMicAfter = false)
        }
    }

    suspend fun claimSeat(seatIndex: Int): Boolean {
        if (!hasMicPermission()) {
            _errorMessage.value = "Allow Microphone access in Android settings to speak on a seat."
            return false
        }
        val activeRoom = room
        val seatResult = api.updateLiveKitSeat(
            roomCode = currentRoomCode,
            participantId = currentParticipantId,
            participantName = currentParticipantName,
            mode = "speaker",
            seatIndex = seatIndex
        )
        if (seatResult.error != null) {
            _errorMessage.value = seatResult.error
            return false
        }

        if (activeRoom != null && _status.value == VoiceConnectionStatus.CONNECTED && seatResult.updated) {
            return try {
                val ok = activeRoom.localParticipant.setMicrophoneEnabled(true)
                _isMuted.value = !ok
                if (ok) startForegroundService()
                ok
            } catch (ex: Exception) {
                _errorMessage.value = ex.localizedMessage ?: "Could not activate microphone."
                false
            }
        }

        val tokenToUse = seatResult.token
        val urlToUse = seatResult.url
        return if (!tokenToUse.isNullOrBlank() && !urlToUse.isNullOrBlank()) {
            connectWithJwt(urlToUse, tokenToUse, enableMicAfter = true)
        } else {
            connectInternal(mode = "speaker", seatIndex = seatIndex, enableMicAfter = true)
        }
    }

    suspend fun toggleMute(): Boolean {
        val activeRoom = room
        if (activeRoom == null || _status.value != VoiceConnectionStatus.CONNECTED) {
            return false
        }
        val targetUnmuted = _isMuted.value
        if (targetUnmuted && !hasMicPermission()) {
            _errorMessage.value = "Allow Microphone access to unmute."
            return false
        }
        return try {
            val result = activeRoom.localParticipant.setMicrophoneEnabled(targetUnmuted)
            _isMuted.value = if (targetUnmuted) !result else true
            if (!_isMuted.value) {
                startForegroundService()
            }
            true
        } catch (ex: Exception) {
            _errorMessage.value = ex.localizedMessage ?: "Failed to update microphone state."
            false
        }
    }

    fun stepDownToListener() {
        stopForegroundService()
        _isMuted.value = true
        scope.launch {
            try {
                room?.localParticipant?.setMicrophoneEnabled(false)
            } catch (_: Exception) {
            }
            api.updateLiveKitSeat(
                roomCode = currentRoomCode,
                participantId = currentParticipantId,
                participantName = currentParticipantName,
                mode = "listener",
                seatIndex = null
            )
        }
    }

    fun setNoiseSuppression(enabled: Boolean) {
        _noiseSuppression.value = enabled
    }

    fun reconnect() {
        if (currentRoomCode.isBlank()) return
        scope.launch {
            connectInternal(mode = "listener", seatIndex = null, enableMicAfter = false)
        }
    }

    fun dismissError() {
        _errorMessage.value = null
    }

    private suspend fun connectInternal(
        mode: String,
        seatIndex: Int?,
        enableMicAfter: Boolean
    ): Boolean {
        _status.value = VoiceConnectionStatus.CONNECTING
        _errorMessage.value = null
        val tokenResp = api.fetchLiveKitToken(
            roomCode = currentRoomCode,
            participantId = currentParticipantId,
            participantName = currentParticipantName,
            mode = mode,
            seatIndex = seatIndex
        )
        if (tokenResp.token.isNullOrBlank() || tokenResp.url.isNullOrBlank()) {
            _status.value = VoiceConnectionStatus.ERROR
            _errorMessage.value = tokenResp.error ?: "Voice service unavailable."
            return false
        }
        return connectWithJwt(tokenResp.url, tokenResp.token, enableMicAfter)
    }

    private suspend fun connectWithJwt(
        url: String,
        token: String,
        enableMicAfter: Boolean
    ): Boolean {
        cleanupRoomOnly()
        return try {
            val newRoom = LiveKit.create(context.applicationContext)
            room = newRoom
            observeRoomEvents(newRoom)
            newRoom.connect(url = url, token = token)
            _status.value = VoiceConnectionStatus.CONNECTED
            if (enableMicAfter && hasMicPermission()) {
                val ok = newRoom.localParticipant.setMicrophoneEnabled(true)
                _isMuted.value = !ok
                if (ok) startForegroundService()
            } else {
                _isMuted.value = true
            }
            true
        } catch (ex: Exception) {
            _status.value = VoiceConnectionStatus.ERROR
            _errorMessage.value = ex.localizedMessage ?: "Voice connection failed."
            false
        }
    }

    private fun observeRoomEvents(targetRoom: Room) {
        eventsJob?.cancel()
        eventsJob = scope.launch(Dispatchers.Main.immediate) {
            targetRoom.events.collect { event ->
                when (event) {
                    is RoomEvent.Connected -> {
                        _status.value = VoiceConnectionStatus.CONNECTED
                        _errorMessage.value = null
                    }
                    is RoomEvent.Reconnecting -> {
                        _status.value = VoiceConnectionStatus.RECONNECTING
                    }
                    is RoomEvent.Reconnected -> {
                        _status.value = VoiceConnectionStatus.CONNECTED
                        _errorMessage.value = null
                    }
                    is RoomEvent.Disconnected -> {
                        _status.value = VoiceConnectionStatus.IDLE
                        _speakingIds.value = emptySet()
                    }
                    is RoomEvent.ActiveSpeakersChanged -> {
                        val ids = event.speakers.mapNotNull { speaker ->
                            speaker.identity?.value?.takeIf { it.isNotBlank() }
                        }.toSet()
                        _speakingIds.value = ids
                    }
                    else -> {}
                }
            }
        }
    }

    private fun startForegroundService() {
        if (!hasMicPermission()) return
        val intent = Intent(context, VoiceForegroundService::class.java).apply {
            action = VoiceForegroundService.ACTION_START
            putExtra(VoiceForegroundService.EXTRA_ROOM_NAME, currentRoomName)
        }
        try {
            ContextCompat.startForegroundService(context, intent)
        } catch (_: RuntimeException) {
        }
    }

    private fun stopForegroundService() {
        val intent = Intent(context, VoiceForegroundService::class.java).apply {
            action = VoiceForegroundService.ACTION_STOP
        }
        try {
            context.stopService(intent)
        } catch (_: RuntimeException) {
        }
    }

    private fun cleanupRoomOnly() {
        eventsJob?.cancel()
        eventsJob = null
        try {
            room?.disconnect()
            room?.release()
        } catch (_: Exception) {
        }
        room = null
        _speakingIds.value = emptySet()
    }

    fun release() {
        stopForegroundService()
        cleanupRoomOnly()
        _status.value = VoiceConnectionStatus.IDLE
        _isMuted.value = true
    }
}
