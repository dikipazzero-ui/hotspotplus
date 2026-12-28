# Pertahankan method JavascriptInterface untuk WebView
-keepattributes JavascriptInterface
-keepclassmembers class com.hotspot.monitor.nonroot.MainActivity$HotspotBridge {
    @android.webkit.JavascriptInterface <methods>;
}
