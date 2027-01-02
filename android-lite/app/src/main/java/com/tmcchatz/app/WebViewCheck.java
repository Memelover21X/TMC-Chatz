package com.tmcchatz.app;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Is this phone's web viewer (Android System WebView) new enough for the chat, and can it be updated?
 * On an old one the chat can't start at all: it would sit on its loading screen for ever.
 * (Plain Java, no Android classes, so it can be tested without a phone.)
 */
final class WebViewCheck {
    /** the oldest version the chat runs on (its code needs features from Chrome 85 to 87) */
    static final int OLDEST = 87;

    private static final Pattern CHROME = Pattern.compile("Chrome/(\\d{1,4})");

    private WebViewCheck() {
    }

    /** the web viewer's main version number from its user agent ("… Chrome/39.0.0.0 …" is 39), or 0 if it doesn't say */
    static int version(String userAgent) {
        if (userAgent == null) return 0;
        Matcher m = CHROME.matcher(userAgent);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** too old to run the chat (an unknown version gets the benefit of the doubt) */
    static boolean tooOld(int version) {
        return version > 0 && version < OLDEST;
    }

    /**
     * Google's web viewer (or Chrome, which does the job on Android 7 to 9) updates from the Play Store.
     * One built into the phone's own software, like com.android.webview, doesn't.
     */
    static boolean updatesFromPlay(String packageName) {
        return packageName != null && (packageName.startsWith("com.google.android.webview")
                || packageName.equals("com.android.chrome") || packageName.startsWith("com.chrome."));
    }
}
