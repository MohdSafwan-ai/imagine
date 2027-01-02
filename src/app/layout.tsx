import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AndroidNativeBridge } from "@/components/pwa/AndroidNativeBridge";
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";
import { ToastViewport } from "@/components/ui/ToastViewport";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Imaginé — Made with the love of Kalpana",
  description:
    "Watch movies together in private synchronized rooms with voice chat and personal stickers. Made with the love of Kalpana.",
  applicationName: "Imaginé",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Imaginé",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#07090F",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#07090F] text-white flex flex-col selection:bg-[#38BDF8]/30 selection:text-white">
        <AndroidNativeBridge />
        <PwaRegistrar />
        <ToastViewport />
        {children}
      </body>
    </html>
  );
}
