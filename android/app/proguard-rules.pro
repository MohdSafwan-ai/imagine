# LiveKit + WebRTC preservation for R8 Release shrinking
-keep,includedescriptorclasses class io.livekit.android.**$$serializer { *; }
-keepclasseswithmembers class io.livekit.android.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep class io.livekit.android.room.** { *; }
-keep class io.livekit.android.events.** { *; }
-keep class io.livekit.android.options.** { *; }
-keep class org.webrtc.** { *; }
-keep class livekit.org.webrtc.** { *; }
-dontwarn org.webrtc.**
-dontwarn livekit.org.webrtc.**

# Media3 ExoPlayer
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# Keep WebView JS bridge methods intact under R8
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# OkHttp, Conscrypt & AudioSwitch
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn sun.misc.Unsafe
-keep class com.twilio.audioswitch.** { *; }
-keep class livekit.** { *; }
-dontwarn livekit.**

-keepattributes *Annotation*, InnerClasses, Signature, RuntimeVisibleAnnotations
