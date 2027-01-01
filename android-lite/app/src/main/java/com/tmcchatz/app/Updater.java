package com.tmcchatz.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Checks the repo's latest GitHub Release. Releases are tagged "android-v<build>"
 * by the GitHub Actions workflow; if that build number is newer than ours we
 * offer to download the APK and hand it to Android's installer.
 */
final class Updater {
    private static final long CHECK_EVERY_MS = 30 * 60 * 1000L; // 30 minutes
    // TMC Chatz Lite has its own releases ("android-lite-v12"), separate from the full app's
    private static final Pattern TAG = Pattern.compile("^android-lite-v(\\d+)$");
    private static boolean busy = false;

    private Updater() {
    }

    static void checkForUpdate(Activity activity, boolean force) {
        checkForUpdate(activity, force, false);
    }

    /** manual = the user tapped "Check for updates": also say when there's nothing new */
    static void checkForUpdate(Activity activity, boolean force, boolean manual) {
        if (busy || BuildConfig.UPDATE_REPO.isEmpty()) return;
        SharedPreferences prefs = activity.getSharedPreferences("tmc", Context.MODE_PRIVATE);
        long last = prefs.getLong("lastUpdateCheck", 0);
        if (!force && System.currentTimeMillis() - last < CHECK_EVERY_MS) return;
        busy = true;
        prefs.edit().putLong("lastUpdateCheck", System.currentTimeMillis()).apply();

        Handler main = new Handler(Looper.getMainLooper());
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                // the full app's release is the repo's "latest", so look through the list for the newest Lite one
                JSONArray list = new JSONArray(get("https://api.github.com/repos/" + BuildConfig.UPDATE_REPO + "/releases?per_page=30"));
                JSONObject release = null;
                Matcher m = null;
                for (int i = 0; i < list.length(); i++) {
                    JSONObject r = list.getJSONObject(i);
                    if (r.optBoolean("draft") || r.optBoolean("prerelease")) continue;
                    Matcher t = TAG.matcher(r.optString("tag_name"));
                    if (t.find() && (m == null || Integer.parseInt(t.group(1)) > Integer.parseInt(m.group(1)))) { release = r; m = t; }
                }
                if (release == null) return;
                int latest = Integer.parseInt(m.group(1));
                if (latest <= BuildConfig.VERSION_CODE) {
                    if (manual) main.post(() -> say(activity, "You're on the latest version (" + BuildConfig.VERSION_NAME + ") ✅"));
                    return;
                }
                if (latest == prefs.getInt("skippedVersion", -1) && !force) return;

                String apkUrl = null;
                JSONArray assets = release.optJSONArray("assets");
                for (int i = 0; assets != null && i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    if (a.optString("name").endsWith(".apk")) apkUrl = a.optString("browser_download_url");
                }
                if (apkUrl == null) return;
                // Prefer the chat server's /download route: one plain download that
                // phone download managers handle better than GitHub's redirects.
                String base = prefs.getString("url", BuildConfig.CHAT_URL);
                if (base != null && base.startsWith("https://")) {
                    apkUrl = (base.endsWith("/") ? base : base + "/") + "download/tmc-chatz-lite.apk?v=" + latest;
                }
                String notes = release.optString("body", "").trim();
                // the release title ends with the version name, e.g. "TMC Chatz Lite for Android 1.1.0"
                Matcher vm = Pattern.compile("(\\d+\\.\\d+\\.\\d+)").matcher(release.optString("name", ""));
                final String versionName = vm.find() ? vm.group(1) : "build " + latest;
                final String url = apkUrl;
                main.post(() -> {
                    if (activity.isFinishing()) return;
                    // shown inside TMC Chatz in its own style; the plain Android box only if the page can't
                    if (activity instanceof MainActivity) {
                        MainActivity ma = (MainActivity) activity;
                        try {
                            JSONObject offer = new JSONObject()
                                    .put("id", "a" + latest).put("version", versionName)
                                    .put("title", "TMC Chatz Lite for Android " + versionName)
                                    .put("current", BuildConfig.VERSION_NAME)
                                    .put("notes", notes.length() > 1500 ? notes.substring(0, 1500) : notes)
                                    .put("platform", "android");
                            ma.offerUpdate(offer,
                                    () -> download(activity, url, latest, versionName),
                                    () -> prefs.edit().putInt("skippedVersion", latest).apply(),
                                    () -> showNativeOffer(activity, prefs, url, latest, versionName, notes));
                            return;
                        } catch (Exception ignored) {
                        }
                    }
                    showNativeOffer(activity, prefs, url, latest, versionName, notes);
                });
            } catch (Exception e) {
                // offline or GitHub unreachable: try again next time
                if (manual) main.post(() -> say(activity, "Couldn't check for updates, try again later"));
            } finally {
                busy = false;
            }
        });
    }

    /** a short message: a notice in the page if it's there, otherwise a toast */
    static void say(Activity activity, String text) {
        if (activity instanceof MainActivity) ((MainActivity) activity).toastInPage(text);
        else Toast.makeText(activity, text, Toast.LENGTH_SHORT).show();
    }

    static void showNativeOffer(Activity activity, SharedPreferences prefs, String url, int latest, String versionName, String notes) {
                    if (activity.isFinishing()) return;
                    new AlertDialog.Builder(activity)
                            .setTitle("Update available ⚡")
                            .setMessage("TMC Chatz Lite " + versionName + " is ready (you have " + BuildConfig.VERSION_NAME + ")."
                                    + (notes.isEmpty() ? "" : "\n\n" + notes))
                            .setPositiveButton("Update", (d, w) -> download(activity, url, latest, versionName))
                            .setNegativeButton("Later", null)
                            .setNeutralButton("Skip this version", (d, w) -> prefs.edit().putInt("skippedVersion", latest).apply())
                            .show();
    }

    private static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestProperty("Accept", "application/vnd.github+json");
        c.setRequestProperty("User-Agent", "TMCChatzApp");
        c.setConnectTimeout(10_000);
        c.setReadTimeout(10_000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }

    static void download(Activity activity, String url, int version, String versionName) {
        // Android 8+: the user has to allow "install unknown apps" for us once
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(activity, "Allow TMC Chatz Lite to install updates, then tap Update again", Toast.LENGTH_LONG).show();
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
            activity.getSharedPreferences("tmc", Context.MODE_PRIVATE).edit().putLong("lastUpdateCheck", 0).apply();
            return;
        }

        String name = "tmc-chatz-lite-" + version + ".apk";
        File old = new File(activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), name);
        if (old.exists()) old.delete();

        DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
                .setTitle("TMC Chatz Lite update")
                .setDescription("Downloading version " + versionName)
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, name);
        long id = dm.enqueue(req);
        // the loading screen while it downloads (Android's installer takes over after)
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).updating = true;
            ((MainActivity) activity).showLoading("Updating TMC Chatz Lite…", "Downloading version " + versionName + ". Android will ask you to install it.");
        }

        Context app = activity.getApplicationContext();
        BroadcastReceiver done = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                if (intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != id) return;
                app.unregisterReceiver(this);
                if (activity instanceof MainActivity) {
                    ((MainActivity) activity).updating = false;
                    ((MainActivity) activity).hideLoading();
                }
                Uri apk = dm.getUriForDownloadedFile(id);
                if (apk == null) {
                    Toast.makeText(app, "Update download failed", Toast.LENGTH_LONG).show();
                    return;
                }
                Intent install = new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(apk, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(install);
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(done, filter, Context.RECEIVER_EXPORTED);
        else app.registerReceiver(done, filter);
    }
}
