package com.tmcchatz.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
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

/**
 * TMC Chatz is a thin native shell around the live chat site.
 * Everything you see comes from the server, so every deploy shows up in the
 * app instantly. The shell itself checks GitHub Releases for new APKs.
 */
public class MainActivity extends Activity {
    private static final int FILE_REQUEST = 42;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private SharedPreferences prefs;
    private String baseUrl;
    private AlertDialog errorDialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("tmc", MODE_PRIVATE);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#313338"));
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#1e1f22")); // shows behind the status & nav bars
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        keepClearOfSystemBars(root);
        setupWebView();

        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }

        baseUrl = prefs.getString("url", BuildConfig.CHAT_URL);
        if (baseUrl == null || baseUrl.isEmpty()) {
            askForAddress(false);
        } else if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(baseUrl);
        }

        Updater.checkForUpdate(this, true); // always check on a fresh start
    }

    /** Small bridge so the web page's Settings can show the app version and check for updates. */
    private class AppBridge {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void checkForUpdates() {
            runOnUiThread(() -> Updater.checkForUpdate(MainActivity.this, true, true));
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
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " TMCChatzApp/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new AppBridge(), "TMCApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri url = req.getUrl();
                Uri base = Uri.parse(baseUrl == null ? "" : baseUrl);
                if (url.getHost() != null && url.getHost().equalsIgnoreCase(base.getHost())) return false;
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
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // lets the web page's "Change Avatar" / "Change Banner" open the phone's picker
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_REQUEST);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker found", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_REQUEST && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ----- back button: close menus/settings in the page first -----
    private void handleBack() {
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

    private void showOffline() {
        web.loadData(
                "<html><body style='background:#313338;color:#949ba4;font-family:sans-serif;" +
                        "display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'>" +
                        "<div><div style='font-size:56px'>📡</div><h2 style='color:#f2f3f5'>Can't reach TMC Chatz</h2>" +
                        "<p>Check your connection.</p></div></body></html>",
                "text/html; charset=utf-8", "utf-8");
        if (errorDialog != null && errorDialog.isShowing()) return;
        errorDialog = new AlertDialog.Builder(this)
                .setTitle("Can't connect")
                .setMessage("TMC Chatz couldn't load. Check your internet, or change the server address.")
                .setPositiveButton("Retry", (d, w) -> web.loadUrl(baseUrl))
                .setNeutralButton("Change address", (d, w) -> askForAddress(true))
                .setCancelable(false)
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        Updater.checkForUpdate(this, false);
    }

    @Override
    protected void onPause() {
        web.onPause();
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
        if (web != null) {
            ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
