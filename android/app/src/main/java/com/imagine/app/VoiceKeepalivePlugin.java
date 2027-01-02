package com.imagine.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "VoiceKeepalive")
public class VoiceKeepalivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        boolean hasMicPermission = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;

        if (!hasMicPermission) {
            call.resolve();
            return;
        }

        String roomName = call.getString("roomName", "Watch Room");
        Intent intent = new Intent(context, VoiceForegroundService.class);
        intent.setAction(VoiceForegroundService.ACTION_START);
        intent.putExtra(VoiceForegroundService.EXTRA_ROOM_NAME, roomName);
        try {
            ContextCompat.startForegroundService(context, intent);
        } catch (RuntimeException ignored) {
            // Do not crash voice UI if OS background restrictions deny foreground launch
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            Intent intent = new Intent(context, VoiceForegroundService.class);
            intent.setAction(VoiceForegroundService.ACTION_STOP);
            try {
                context.stopService(intent);
            } catch (RuntimeException ignored) {
                // Safe no-op if service was not running
            }
        }
        call.resolve();
    }
}
