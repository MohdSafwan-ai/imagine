import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.imagine.app",
  appName: "Imaginé",
  webDir: "www",
  backgroundColor: "#07090F",
  server: {
    url: "https://watchtogether-sigma.vercel.app",
    androidScheme: "https",
    cleartext: false,
    errorPath: "offline.html",
    allowNavigation: [
      "watchtogether-sigma.vercel.app",
      "*.watchtogether-sigma.vercel.app",
      "*.supabase.co",
      "*.livekit.cloud",
      "*.public.blob.vercel-storage.com",
      "accounts.google.com",
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1200,
      backgroundColor: "#07090F",
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: "DARK",
      backgroundColor: "#07090F",
    },
  },
};

export default config;
