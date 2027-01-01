# TMC Chatz Lite: keep what the website calls from JavaScript (window.TMCApp.*)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
# the classes Android starts by name from the manifest are kept automatically
