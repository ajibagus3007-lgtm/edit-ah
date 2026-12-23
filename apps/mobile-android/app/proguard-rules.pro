# Keep WebView JS bridge clean
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
