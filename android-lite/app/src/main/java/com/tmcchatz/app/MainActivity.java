package com.tmcchatz.app;

import android.content.Context;
import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.KeyguardManager;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.view.Gravity;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.content.res.ColorStateList;
import android.widget.TextView;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import android.database.Cursor;
import android.provider.OpenableColumns;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.concurrent.Executor;

import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;

/**
 * TMC Chatz is a thin native shell around the live chat site.
 * Everything you see comes from the server, so every deploy shows up in the
 * app instantly. The shell itself checks GitHub Releases for new APKs.
 */
public class MainActivity extends Activity {
    private static final int FILE_REQUEST = 42;
    private static final int MEDIA_REQUEST = 43;
    private static final int NOTIFY_REQUEST = 44;
    private static final int UNLOCK_REQUEST = 45;
    private PermissionRequest pendingMedia; // the page asked for camera/mic while Android asks the user
    private boolean inCall = false;
    // 5.2.0: Tunes is playing, so keep the page (and its music) running in the background

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private SharedPreferences prefs;
    private String baseUrl;
    private AlertDialog errorDialog;
    // 5.1.0: offline & fast start: the page keeps your chats; we tell it when the connection comes and goes
    private ConnectivityManager.NetworkCallback netCallback;
    private boolean offlineShown;
    private FrameLayout rootView;

    // App Lock: ask for face / fingerprint / screen lock when the app is opened
    private boolean locked = false;
    private boolean prompting = false; // the unlock prompt is up (it can take the app off screen briefly)
    private boolean skipNextLock = false; // we sent you somewhere ourselves (file picker, passkey sheet)
    private long backgroundAt = 0;
    private View lockView;
    private Runnable unlockOk, unlockFailed;
    private View loadingView; // the loading screen (start-up and app updates)
    private View oldWebView; // 1.0.1: "your web viewer is too old" (the chat isn't loaded while this is up)
    private TextView loadingTitle, loadingSub;
    private String pendingShare; // something shared from another app, waiting for the page to pick it up
    private final java.util.HashMap<String, Runnable[]> pendingOffers = new java.util.HashMap<>(); // update offers shown in the page

    // full-screen video
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("tmc", MODE_PRIVATE);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#18142e"));
        FrameLayout root = new FrameLayout(this);
        rootView = root;
        root.setBackgroundColor(Color.parseColor("#0e0b1f")); // shows behind the status & nav bars
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        keepClearOfSystemBars(root);
        showLoading("Starting TMC Chatz Lite…", "");
        setupWebView();
        watchNetwork();

        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }

        baseUrl = prefs.getString("url", BuildConfig.CHAT_URL);
        if (baseUrl == null || baseUrl.isEmpty()) {
            askForAddress(false);
        } else if (WebViewCheck.tooOld(webViewVersion())) {
            showOldWebView(webViewVersion());
        } else if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(startUrl(getIntent()));
        }

        Updater.checkForUpdate(this, true); // always check on a fresh start

        // notifications: fetch (or refresh) this install's Firebase token
        if (TMCApplication.firebaseReady) {
            try {
                FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
                    if (t.isSuccessful() && t.getResult() != null) prefs.edit().putString("fcmToken", t.getResult()).apply();
                });
            } catch (Exception ignored) {
            }
        }
        openFromNotification(getIntent());
        handleShare(getIntent());
        applyRecentsPrivacy();
        if (appLockOn()) lock();
    }

    /** the address to open: the chat from a tapped notification, or the chat's front page */
    private String startUrl(Intent intent) {
        String open = intent == null ? null : intent.getStringExtra("open");
        if (open == null || open.indexOf('#') < 0) return baseUrl;
        intent.removeExtra("open");
        return baseUrl + open.substring(open.indexOf('#'));
    }

    /** a notification was tapped while the app was already open: show that chat */
    private void openFromNotification(Intent intent) {
        String open = intent == null ? null : intent.getStringExtra("open");
        if (open == null || baseUrl == null || baseUrl.isEmpty() || oldWebView != null) return;
        intent.removeExtra("open");
        int hash = open.indexOf('#');
        if (hash < 0) return;
        String fragment = open.substring(hash + 1);
        if (web.getUrl() == null || !web.getUrl().startsWith(baseUrl)) {
            web.loadUrl(baseUrl + "#" + fragment);
        } else {
            web.evaluateJavascript("location.hash = " + JSONObject.quote(fragment), null);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openFromNotification(intent);
        handleShare(intent);
    }

    /** Small bridge so the web page's Settings can show the app version and check for updates. */
    private class AppBridge {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        /** notifications: is Firebase set up in this build? */
        @JavascriptInterface
        public boolean pushAvailable() {
            return TMCApplication.firebaseReady;
        }

        /** this install's Firebase token ("" until it's ready) */
        @JavascriptInterface
        public String pushToken() {
            return prefs.getString("fcmToken", "");
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTIFY_REQUEST);
                }
            });
        }

        /** tells the page the picker can return several files (1.2.0+) */
        /** the web app switched between its dark and light theme: recolour the system bars to match */
        @JavascriptInterface
        public void setTheme(String theme) {
            runOnUiThread(() -> applySystemBars("light".equals(theme)));
        }

        @JavascriptInterface
        public boolean supportsMultiplePick() {
            return true;
        }

        @JavascriptInterface
        public void checkForUpdates() {
            runOnUiThread(() -> Updater.checkForUpdate(MainActivity.this, true, true));
        }

        /** a call started: keep running in the background (with a notification) and keep the screen on */
        @JavascriptInterface
        public void callStarted(String title) {
            runOnUiThread(() -> {
                inCall = true;
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTIFY_REQUEST);
                }
                if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
                    try {
                        Intent call = new Intent(MainActivity.this, CallService.class).putExtra("title", title);
                        if (Build.VERSION.SDK_INT >= 26) startForegroundService(call); else startService(call);
                    } catch (Exception ignored) {
                        // the call still works while the app is open
                    }
                }
            });
        }

        /** 5.3.0: your phone's theme colours (One UI colour palette, dynamic colours), so the logo can match; "" before Android 12 */
        @JavascriptInterface
        public String systemColors() {
            return themeColorsJson();
        }

        /** TMC Chatz Lite: the page switches to its light, data-saving mode */
        @JavascriptInterface
        public boolean lite() {
            return true;
        }

        @JavascriptInterface
        public void callEnded() {
            runOnUiThread(MainActivity.this::endCallMode);
        }

        /** App Lock settings, as JSON: {available, on, after} (after = seconds away before it locks) */
        @JavascriptInterface
        public String appLockState() {
            try {
                return new JSONObject()
                        .put("available", deviceSecure())
                        .put("on", appLockOn())
                        .put("after", prefs.getInt("lockAfter", 0))
                        .toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        /** turn App Lock on/off: you confirm it's you first. Answers window.__tmcLock(ok) */
        @JavascriptInterface
        public void appLockSet(boolean on, int afterSeconds) {
            runOnUiThread(() -> {
                if (on && !deviceSecure()) {
                    lockReply(false, "Set a screen lock (PIN, pattern or password) on your phone first.");
                    return;
                }
                askToUnlock("Confirm it's you", () -> {
                    prefs.edit().putBoolean("appLock", on).putInt("lockAfter", Math.max(0, Math.min(afterSeconds, 3600))).apply();
                    applyRecentsPrivacy();
                    lockReply(true, null);
                }, () -> lockReply(false, null));
            });
        }

        /** the answer to an update offer shown in the page: "update" | "later" | "skip" */
        @JavascriptInterface
        public void updateChoice(String id, String choice) {
            runOnUiThread(() -> {
                Runnable[] r = pendingOffers.remove(id);
                if (r == null) return;
                if ("update".equals(choice)) r[0].run();
                else if ("skip".equals(choice)) r[1].run();
            });
        }

        /** something shared into the app (JSON: text, subject, attachments), once */
        @JavascriptInterface
        public String takeShare() {
            String s = pendingShare;
            pendingShare = null;
            return s;
        }
    }

    // ---------- update offers, shown by the page ----------
    /** ask the page to show the offer; if it can't (not loaded, locked…), fall back */
    void offerUpdate(JSONObject offer, Runnable update, Runnable skip, Runnable fallback) {
        String id = offer.optString("id");
        pendingOffers.put(id, new Runnable[] {update, skip});
        web.evaluateJavascript("window.tmcUpdateOffer ? window.tmcUpdateOffer(" + offer + ") : false", result -> {
            if (!"true".equals(result)) {
                pendingOffers.remove(id);
                fallback.run();
            }
        });
    }

    void toastInPage(String text) {
        web.evaluateJavascript("window.tmcToast ? window.tmcToast(" + JSONObject.quote(text) + ") : false", result -> {
            if (!"true".equals(result)) Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
        });
    }

    // ---------- sharing into TMC Chatz from other apps ----------
    @SuppressWarnings("deprecation")
    private void handleShare(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }
        intent.setAction(null); // don't share it twice (e.g. after turning the phone)
        if (uris.isEmpty()) {
            deliverShare(text, subject, new JSONArray());
            return;
        }
        Toast.makeText(this, uris.size() == 1 ? "Getting it ready…" : "Getting " + Math.min(uris.size(), 10) + " files ready…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            JSONArray atts = new JSONArray();
            for (Uri u : uris.subList(0, Math.min(uris.size(), 10))) {
                JSONObject a = uploadShared(u);
                if (a != null) atts.put(a);
            }
            runOnUiThread(() -> deliverShare(text, subject, atts));
        }).start();
    }

    /** upload a shared file as an attachment (like picking it in the page), using your login */
    private JSONObject uploadShared(Uri uri) {
        try {
            String type = getContentResolver().getType(uri);
            String name = "file";
            try (Cursor c = getContentResolver().query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            }
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) return null;
                byte[] b = new byte[64 * 1024];
                int n;
                while ((n = in.read(b)) > 0) {
                    buf.write(b, 0, n);
                    if (buf.size() > 50 * 1024 * 1024) {
                        runOnUiThread(() -> Toast.makeText(this, "That file is over 50 MB", Toast.LENGTH_LONG).show());
                        return null;
                    }
                }
            }
            String base = baseUrl == null ? BuildConfig.CHAT_URL : baseUrl;
            if (!base.endsWith("/")) base += "/";
            HttpURLConnection c = (HttpURLConnection) new URL(base + "api/attachments?name=" + URLEncoder.encode(name, "UTF-8")).openConnection();
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setConnectTimeout(15_000);
            c.setReadTimeout(60_000);
            c.setRequestProperty("Content-Type", type == null ? "application/octet-stream" : type);
            String cookie = CookieManager.getInstance().getCookie(base);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            c.setFixedLengthStreamingMode(buf.size());
            try (OutputStream out = c.getOutputStream()) {
                buf.writeTo(out);
            }
            int code = c.getResponseCode();
            InputStream in = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
            ByteArrayOutputStream res = new ByteArrayOutputStream();
            if (in != null) {
                byte[] b = new byte[8192];
                int n;
                while ((n = in.read(b)) > 0) res.write(b, 0, n);
                in.close();
            }
            JSONObject j = new JSONObject(res.toString("UTF-8"));
            if (code < 200 || code >= 300) {
                String msg = j.optString("error", "That file couldn't be sent");
                runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_LONG).show());
                return null;
            }
            return j;
        } catch (Exception e) {
            runOnUiThread(() -> Toast.makeText(this, "That file couldn't be read", Toast.LENGTH_LONG).show());
            return null;
        }
    }

    private void deliverShare(String text, String subject, JSONArray attachments) {
        try {
            if ((text == null || text.isEmpty()) && attachments.length() == 0) return;
            pendingShare = new JSONObject().put("text", text == null ? "" : text).put("subject", subject == null ? "" : subject).put("attachments", attachments).toString();
            web.evaluateJavascript("window.tmcShareReady && window.tmcShareReady()", null);
        } catch (Exception ignored) {
        }
    }

    private final Executor onMain = this::runOnUiThread;

    /** the phone's theme colours as JSON ({a1, a2, a3, light, dark}), or "" if it doesn't have them */
    private String themeColorsJson() {
        if (Build.VERSION.SDK_INT < 31) return "";
        try {
            return new JSONObject()
                    .put("a1", hexColor(getColor(android.R.color.system_accent1_300)))
                    .put("a2", hexColor(getColor(android.R.color.system_accent1_500)))
                    .put("a3", hexColor(getColor(android.R.color.system_accent3_400)))
                    .put("light", hexColor(getColor(android.R.color.system_accent1_50)))
                    .put("dark", hexColor(getColor(android.R.color.system_accent1_900)))
                    .toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static String hexColor(int c) {
        return String.format("#%06x", c & 0xFFFFFF);
    }

    private void endCallMode() {
        inCall = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        stopService(new Intent(this, CallService.class));
    }

    /** give the page camera/mic access, but only for our own chat site */
    private void handleMediaRequest(PermissionRequest request) {
        Uri origin = request.getOrigin();
        Uri base = Uri.parse(baseUrl == null ? "" : baseUrl);
        if (origin == null || base.getHost() == null || !base.getHost().equalsIgnoreCase(origin.getHost())) {
            request.deny();
            return;
        }
        ArrayList<String> ask = new ArrayList<>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                ask.add(Manifest.permission.RECORD_AUDIO);
            }
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !hasPermission(Manifest.permission.CAMERA)) {
                ask.add(Manifest.permission.CAMERA);
            }
        }
        if (ask.isEmpty() || Build.VERSION.SDK_INT < 23) {
            grantWhatsAllowed(request);
            return;
        }
        if (pendingMedia != null) pendingMedia.deny();
        pendingMedia = request;
        if (Build.VERSION.SDK_INT >= 23) requestPermissions(ask.toArray(new String[0]), MEDIA_REQUEST);
    }

    /** Android 5 grants an app's permissions when it's installed; Android 6+ asks while it runs */
    private boolean hasPermission(String permission) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void grantWhatsAllowed(PermissionRequest request) {
        ArrayList<String> ok = new ArrayList<>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && hasPermission(Manifest.permission.RECORD_AUDIO)) ok.add(r);
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && hasPermission(Manifest.permission.CAMERA)) ok.add(r);
        }
        if (ok.isEmpty()) request.deny();
        else request.grant(ok.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        if (requestCode == MEDIA_REQUEST && pendingMedia != null) {
            grantWhatsAllowed(pendingMedia);
            pendingMedia = null;
            return;
        }
        if (Build.VERSION.SDK_INT >= 23) super.onRequestPermissionsResult(requestCode, permissions, results);
    }

    @SuppressWarnings("deprecation")
    private void applySystemBars(boolean light) {
        int bar = Color.parseColor(light ? "#efeaf9" : "#0e0b1f");
        rootView.setBackgroundColor(bar);
        web.setBackgroundColor(Color.parseColor(light ? "#ffffff" : "#18142e"));
        getWindow().setStatusBarColor(bar);
        getWindow().setNavigationBarColor(bar);
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                int mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(light ? mask : 0, mask);
            }
        } else {
            View decor = getWindow().getDecorView();
            int flags = decor.getSystemUiVisibility();
            int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            decor.setSystemUiVisibility(light ? flags | mask : flags & ~mask);
        }
    }

    /**
     * Android 15+ draws apps edge-to-edge (behind the status bar, nav bar and
     * keyboard). Pad the content so nothing ends up under them.
     */
    private void keepClearOfSystemBars(View root) {
        if (Build.VERSION.SDK_INT < 35) return; // older Android already lays the app out between the bars
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
            return WindowInsets.CONSUMED;
        });
        root.requestApplyInsets();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // the site keeps a copy of itself and your chats (service worker + IndexedDB): use the normal cache rules
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " TMCChatzApp/" + BuildConfig.VERSION_NAME + " TMCChatzLite/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new AppBridge(), "TMCApp");

        // files sent in chats, and "Download Your Data": save them with Android's download manager
        // (it gets the login cookie so it can fetch files from private chats)
        web.setDownloadListener((url, userAgent, disposition, mime, length) -> {
            try {
                Uri uri = Uri.parse(url);
                Uri base = Uri.parse(baseUrl == null ? "" : baseUrl);
                if (!"https".equals(uri.getScheme()) && !"http".equals(uri.getScheme())) {
                    Toast.makeText(this, "Can't download that here", Toast.LENGTH_SHORT).show();
                    return;
                }
                String name = URLUtil.guessFileName(url, disposition, mime);
                DownloadManager.Request req = new DownloadManager.Request(uri)
                        .setMimeType(mime)
                        .setTitle(name)
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .addRequestHeader("User-Agent", userAgent);
                // Android 10+: the Downloads folder; older phones would need a storage permission for that, so the app's own folder
                if (Build.VERSION.SDK_INT >= 29) req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                else req.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
                if (uri.getHost() != null && uri.getHost().equalsIgnoreCase(base.getHost())) {
                    String cookie = CookieManager.getInstance().getCookie(url);
                    if (cookie != null) req.addRequestHeader("Cookie", cookie);
                }
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, "Downloading " + name + "…", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "That download didn't work", Toast.LENGTH_SHORT).show();
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return openLink(req.getUrl());
            }

            // Android 5 and 6 call these older versions
            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openLink(Uri.parse(url));
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (Build.VERSION.SDK_INT < 23) showOffline();
            }

            private boolean openLink(Uri url) {
                Uri base = Uri.parse(baseUrl == null ? "" : baseUrl);
                if (url.getHost() != null && url.getHost().equalsIgnoreCase(base.getHost())) return false;
                // connecting Spotify in Tunes: its sign-in pages open here, then come back to the chat
                String host = url.getHost() == null ? "" : url.getHost().toLowerCase();
                if (host.equals("spotify.com") || host.endsWith(".spotify.com")) return false;
                // links to other sites open in the normal browser
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                // the page has its own loading screen from here on (same look), so ours can go
                if (!updating) hideLoading();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // calls: the page wants the camera and/or microphone
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleMediaRequest(request));
            }

            // full-screen video (the YouTube player's full-screen button)
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                view.setBackgroundColor(Color.BLACK);
                rootView.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                setFullscreen(true);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }


            // lets the web page's "Change Avatar" / "Change Banner" open the phone's picker
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    skipNextLock = true;
                    startActivityForResult(pickerIntent(params), FILE_REQUEST);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker found", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
    }

    /**
     * WebView's own picker (params.createIntent()) only uses the FIRST accepted type and ignores
     * "multiple", so a page asking for "image/png,image/jpeg" could only pick PNGs. Build it ourselves.
     */
    private Intent pickerIntent(WebChromeClient.FileChooserParams params) {
        ArrayList<String> types = new ArrayList<>();
        for (String group : params.getAcceptTypes()) {
            if (group == null) continue;
            for (String t : group.split(",")) {
                t = t.trim();
                if (t.contains("/")) types.add(t); // skip file extensions like ".png"
            }
        }
        boolean allImages = !types.isEmpty();
        for (String t : types) if (!t.startsWith("image/")) allImages = false;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(allImages ? "image/*" : types.size() == 1 ? types.get(0) : "*/*");
        if (types.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        return i;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == UNLOCK_REQUEST) {
            Runnable r = resultCode == RESULT_OK ? unlockOk : unlockFailed;
            unlockOk = unlockFailed = null;
            if (r != null) r.run();
            return;
        }
        if (requestCode == FILE_REQUEST && fileCallback != null) {
            Uri[] picked = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    // several files picked
                    picked = new Uri[data.getClipData().getItemCount()];
                    for (int n = 0; n < picked.length; n++) picked[n] = data.getClipData().getItemAt(n).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[] {data.getData()};
                }
            }
            fileCallback.onReceiveValue(picked);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ----- back button: close menus/settings in the page first -----
    private void handleBack() {
        if (fullscreenView != null) {
            exitFullscreen();
            return;
        }
        if (locked) {
            moveTaskToBack(true);
            return;
        }
        web.evaluateJavascript("window.tmcBack ? window.tmcBack() : false", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    // ----- server address -----
    private void askForAddress(boolean cancelable) {
        EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("tmc-chatz.yourname.workers.dev");
        if (baseUrl != null) input.setText(baseUrl.replaceFirst("^https://", "").replaceAll("/$", ""));
        FrameLayout box = new FrameLayout(this);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);
        box.addView(input);

        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle("Where's your TMC Chatz?")
                .setMessage("Enter the web address of your chat server.")
                .setView(box)
                .setCancelable(cancelable)
                .setPositiveButton("Connect", (d, w) -> {
                    String url = input.getText().toString().trim();
                    if (url.isEmpty()) {
                        askForAddress(cancelable);
                        return;
                    }
                    if (!url.startsWith("http")) url = "https://" + url;
                    if (!url.endsWith("/")) url += "/";
                    baseUrl = url;
                    prefs.edit().putString("url", url).apply();
                    web.loadUrl(url);
                });
        if (cancelable) b.setNegativeButton("Cancel", null);
        b.show();
    }

    // ----- the loading screen -----
    boolean updating = false;

    /** cover the app with the loading screen (the logo, a spinner and what's happening) */
    public void showLoading(String title, String sub) {
        if (loadingView == null) {
            float dp = getResources().getDisplayMetrics().density;
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setBackgroundResource(R.drawable.loading_bg);
            box.setClickable(true);
            FrameLayout mark = new FrameLayout(this);
            ProgressBar ring = new ProgressBar(this);
            ring.setIndeterminate(true);
            ring.setIndeterminateTintList(ColorStateList.valueOf(Color.parseColor("#F75FA8")));
            mark.addView(ring, new FrameLayout.LayoutParams((int) (112 * dp), (int) (112 * dp), Gravity.CENTER));
            ImageView icon = new ImageView(this);
            icon.setImageResource(R.mipmap.ic_launcher);
            mark.addView(icon, new FrameLayout.LayoutParams((int) (84 * dp), (int) (84 * dp), Gravity.CENTER));
            box.addView(mark, new LinearLayout.LayoutParams((int) (112 * dp), (int) (112 * dp)));
            loadingTitle = new TextView(this);
            loadingTitle.setTextColor(Color.parseColor("#F6F4FF"));
            loadingTitle.setTextSize(18);
            loadingTitle.setTypeface(null, android.graphics.Typeface.BOLD);
            loadingTitle.setPadding(0, (int) (18 * dp), 0, (int) (4 * dp));
            loadingTitle.setGravity(Gravity.CENTER);
            box.addView(loadingTitle);
            loadingSub = new TextView(this);
            loadingSub.setTextColor(Color.parseColor("#AAA3C9"));
            loadingSub.setTextSize(14);
            loadingSub.setGravity(Gravity.CENTER);
            loadingSub.setPadding((int) (32 * dp), 0, (int) (32 * dp), 0);
            box.addView(loadingSub);
            loadingView = box;
        }
        loadingTitle.setText(title);
        loadingSub.setText(sub == null ? "" : sub);
        loadingSub.setVisibility(sub == null || sub.isEmpty() ? View.GONE : View.VISIBLE);
        if (loadingView.getParent() == null) rootView.addView(loadingView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadingView.animate().cancel();
        loadingView.setAlpha(1f);
        loadingView.setVisibility(View.VISIBLE);
        loadingView.bringToFront();
        if (lockView != null && locked) lockView.bringToFront(); // App Lock stays on top
    }

    public void hideLoading() {
        if (loadingView == null || loadingView.getVisibility() != View.VISIBLE) return;
        loadingView.animate().alpha(0f).setDuration(220).withEndAction(() -> loadingView.setVisibility(View.GONE)).start();
    }

    /** connection back: reload the offline page, or tell the open page so it reconnects straight away */
    private void watchNetwork() {
        ConnectivityManager cm = ((ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE));
        if (cm == null) return;
        netCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                runOnUiThread(() -> {
                    if (web == null) return;
                    if (offlineShown && baseUrl != null && !baseUrl.isEmpty()) {
                        offlineShown = false;
                        if (errorDialog != null && errorDialog.isShowing()) errorDialog.dismiss();
                        showLoading("Reconnecting…", "You're back online");
                        web.loadUrl(baseUrl);
                    } else {
                        web.evaluateJavascript("window.tmcNetwork && window.tmcNetwork(true)", null);
                    }
                });
            }

            @Override
            public void onLost(Network network) {
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.tmcNetwork && window.tmcNetwork(false)", null); });
            }
        };
        try {
            if (Build.VERSION.SDK_INT >= 24) cm.registerDefaultNetworkCallback(netCallback);
            else cm.registerNetworkCallback(new android.net.NetworkRequest.Builder().addCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), netCallback);
        } catch (RuntimeException e) {
            netCallback = null; // too many callbacks registered (very rare): the page still notices by itself
        }
    }

    // ---------- a web viewer that's too old for the chat ----------
    private int webViewVersion() {
        return WebViewCheck.version(web.getSettings().getUserAgentString());
    }

    /** the package that's drawing our page, e.g. com.google.android.webview; null if Android won't say */
    private String webViewPackage() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                android.content.pm.PackageInfo p = WebView.getCurrentWebViewPackage();
                return p == null ? null : p.packageName;
            }
            // Android 5 to 7: the same answer, before there was a public way to ask
            Object p = Class.forName("android.webkit.WebViewFactory").getMethod("getLoadedPackageInfo").invoke(null);
            return p == null ? null : ((android.content.pm.PackageInfo) p).packageName;
        } catch (Exception e) {
            return null;
        }
    }

    /** say what's wrong and how to fix it, instead of a loading screen that never ends */
    private void showOldWebView(int version) {
        hideLoading();
        String pkg = webViewPackage();
        boolean canUpdate = WebViewCheck.updatesFromPlay(pkg);
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        int pad = (int) (28 * dp);
        box.setPadding(pad, pad, pad, pad);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        box.addView(icon, new LinearLayout.LayoutParams((int) (84 * dp), (int) (84 * dp)));

        String name = pkg != null && pkg.contains("chrome") ? "Chrome" : "Android System WebView";
        TextView title = new TextView(this);
        title.setText(canUpdate ? "Update " + name : "This device's web viewer is too old");
        title.setTextColor(Color.parseColor("#F6F4FF"));
        title.setTextSize(20);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, (int) (18 * dp), 0, (int) (8 * dp));
        box.addView(title);

        TextView text = new TextView(this);
        text.setText("TMC Chatz Lite shows your chats with a part of Android called " + name + ". Yours is version " + version
                + ", and the chat needs " + WebViewCheck.OLDEST + " or newer.\n\n"
                + (canUpdate
                ? "Update it from the Play Store, then open TMC Chatz Lite again."
                : "On this device it's built into the system, so the Play Store can't update it. A system update from the device's maker might."));
        text.setTextColor(Color.parseColor("#C9C3E6"));
        text.setTextSize(15);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, 0, 0, (int) (20 * dp));
        box.addView(text);

        if (canUpdate) {
            Button update = new Button(this);
            update.setText("Open the Play Store");
            update.setOnClickListener(v -> openPlayStore(pkg));
            box.addView(update);
        }
        Button anyway = new Button(this);
        anyway.setText("Try anyway");
        anyway.setOnClickListener(v -> {
            rootView.removeView(oldWebView);
            oldWebView = null;
            showLoading("Starting TMC Chatz Lite…", "");
            web.loadUrl(startUrl(getIntent()));
        });
        box.addView(anyway);

        // scrolls if it doesn't fit (small or sideways screens)
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundResource(R.drawable.loading_bg);
        scroll.setClickable(true);
        scroll.addView(box, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        oldWebView = scroll;
        rootView.addView(scroll, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void openPlayStore(String pkg) {
        skipNextLock = true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)));
        } catch (ActivityNotFoundException noStore) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg)));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "There's no Play Store or browser on this device", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void showOffline() {
        offlineShown = true;
        hideLoading();
        web.loadData(
                "<html><body style='background:#0e0b1f;color:#aaa3c9;font-family:sans-serif;" +
                        "display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'>" +
                        "<div><div style='font-size:56px'>📡</div><h2 style='color:#f6f4ff'>Can't reach TMC Chatz</h2>" +
                        "<p>Check your connection. TMC Chatz reconnects by itself when you're back online.</p></div></body></html>",
                "text/html; charset=utf-8", "utf-8");
        if (errorDialog != null && errorDialog.isShowing()) return;
        errorDialog = new AlertDialog.Builder(this)
                .setTitle("Can't connect")
                .setMessage("TMC Chatz couldn't load. Check your internet, or change the server address. It'll reconnect by itself as soon as you're back online.")
                .setPositiveButton("Retry", (d, w) -> { offlineShown = false; web.loadUrl(baseUrl); })
                .setNeutralButton("Change address", (d, w) -> askForAddress(true))
                .setCancelable(false)
                .show();
    }

    // ----- full-screen video -----
    @SuppressWarnings("deprecation")
    private void setFullscreen(boolean on) {
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                if (on) {
                    c.hide(WindowInsets.Type.systemBars());
                    c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    c.show(WindowInsets.Type.systemBars());
                }
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(on
                    ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    : 0);
        }
        // turn the phone sideways for a wide video
        setRequestedOrientation(on ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_USER : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else if (!inCall) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        rootView.removeView(fullscreenView);
        fullscreenView = null;
        if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
        setFullscreen(false);
    }

    // ----- App Lock -----
    private boolean appLockOn() {
        return prefs.getBoolean("appLock", false);
    }

    private boolean deviceSecure() {
        KeyguardManager km = ((KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE));
        return km != null && (Build.VERSION.SDK_INT >= 23 ? km.isDeviceSecure() : km.isKeyguardSecure());
    }

    /** with App Lock on, the app's preview in Recents is hidden (Android 13+) */
    private void applyRecentsPrivacy() {
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!appLockOn());
    }

    private void lockReply(boolean ok, String message) {
        String js = "window.__tmcLock && window.__tmcLock(" + ok + ", " + (message == null ? "null" : JSONObject.quote(message)) + ")";
        web.evaluateJavascript(js, null);
    }

    /** cover the app until you unlock it */
    private void lock() {
        locked = true;
        if (lockView == null) lockView = buildLockView();
        if (lockView.getParent() == null) rootView.addView(lockView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        lockView.setVisibility(View.VISIBLE);
        lockView.bringToFront();
    }

    private void promptUnlock() {
        if (!locked || prompting) return;
        askToUnlock("Unlock TMC Chatz", () -> {
            locked = false;
            if (lockView != null) lockView.setVisibility(View.GONE);
        }, () -> { /* stays locked: tap Unlock to try again */ });
    }

    private View buildLockView() {
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#0e0b1f"));
        box.setClickable(true); // nothing behind it can be tapped
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        box.addView(icon, new LinearLayout.LayoutParams((int) (88 * dp), (int) (88 * dp)));
        TextView title = new TextView(this);
        title.setText("TMC Chatz is locked");
        title.setTextColor(Color.parseColor("#f6f4ff"));
        title.setTextSize(22);
        title.setPadding(0, (int) (20 * dp), 0, (int) (6 * dp));
        box.addView(title);
        TextView sub = new TextView(this);
        sub.setText("Use your face, fingerprint or screen lock");
        sub.setTextColor(Color.parseColor("#aaa3c9"));
        sub.setTextSize(15);
        box.addView(sub);
        Button unlock = new Button(this);
        unlock.setText("Unlock");
        unlock.setAllCaps(false);
        unlock.setTextColor(Color.WHITE);
        unlock.setBackgroundColor(Color.parseColor("#6a4fe8"));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams((int) (200 * dp), (int) (48 * dp));
        lp.topMargin = (int) (28 * dp);
        unlock.setOnClickListener(v -> promptUnlock());
        box.addView(unlock, lp);
        return box;
    }

    /** the system's face / fingerprint / PIN prompt */
    @SuppressWarnings("deprecation")
    private void askToUnlock(String title, Runnable ok, Runnable failed) {
        if (!deviceSecure()) { // no screen lock on the phone: nothing to check against
            ok.run();
            return;
        }
        prompting = true;
        Runnable done = () -> prompting = false;
        Runnable onOk = () -> { done.run(); ok.run(); };
        Runnable onFail = () -> { done.run(); failed.run(); };
        if (Build.VERSION.SDK_INT >= 29) {
            BiometricPrompt.Builder b = new BiometricPrompt.Builder(this)
                    .setTitle(title)
                    .setSubtitle("Use your face, fingerprint or screen lock");
            if (Build.VERSION.SDK_INT >= 30) {
                b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
            } else {
                b.setDeviceCredentialAllowed(true);
            }
            try {
                b.build().authenticate(new CancellationSignal(), onMain, new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        onOk.run();
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        onFail.run();
                    }
                });
            } catch (Exception e) {
                onFail.run();
            }
        } else {
            // Android 8: the screen-lock check (PIN / pattern / password, or fingerprint where the phone offers it)
            Intent i = ((KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE)).createConfirmDeviceCredentialIntent(title, "Use your screen lock");
            if (i == null) {
                onOk.run();
                return;
            }
            unlockOk = onOk;
            unlockFailed = onFail;
            startActivityForResult(i, UNLOCK_REQUEST);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (backgroundAt > 0 && appLockOn() && !locked && !skipNextLock
                && SystemClock.elapsedRealtime() - backgroundAt >= prefs.getInt("lockAfter", 0) * 1000L) {
            lock();
        }
        skipNextLock = false;
        backgroundAt = 0;
    }

    @Override
    protected void onStop() {
        // the unlock prompt itself (or the PIN screen) takes the app off screen: that doesn't count
        if (!prompting && !isChangingConfigurations()) backgroundAt = SystemClock.elapsedRealtime();
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // a passkey sheet that only paused the app (didn't hide it) shouldn't save up a skipped lock for later
        if (backgroundAt == 0) skipNextLock = false;
        if (locked) promptUnlock();
        web.onResume();
        // you may have changed your phone's theme while away: the logo follows it
        String colors = themeColorsJson();
        if (!colors.isEmpty()) web.evaluateJavascript("window.tmcSystemColors && window.tmcSystemColors(" + JSONObject.quote(colors) + ")", null);
        Updater.checkForUpdate(this, false);
    }

    @Override
    protected void onPause() {
        // during a call the page keeps running in the background (audio keeps flowing)
        if (!inCall) web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (netCallback != null) {
            try { ((ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCallback); } catch (RuntimeException ignored) { }
            netCallback = null;
        }
        if (inCall) endCallMode();
        if (web != null) {
            ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
