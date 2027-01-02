import { Capacitor, registerPlugin } from "@capacitor/core";

interface VoiceKeepalivePlugin {
  start(options: { roomName: string }): Promise<void>;
  stop(): Promise<void>;
}

const VoiceKeepalive = registerPlugin<VoiceKeepalivePlugin>("VoiceKeepalive");

export function isAndroidNativeApp(): boolean {
  return (
    typeof window !== "undefined" &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android"
  );
}

export async function syncAndroidVoiceKeepalive(params: {
  active: boolean;
  roomName: string;
}): Promise<void> {
  if (!isAndroidNativeApp()) return;
  try {
    if (params.active) {
      await VoiceKeepalive.start({ roomName: params.roomName });
    } else {
      await VoiceKeepalive.stop();
    }
  } catch {
    // Non-fatal fallback if Android OEM battery/permission rules restrict foreground service
  }
}
