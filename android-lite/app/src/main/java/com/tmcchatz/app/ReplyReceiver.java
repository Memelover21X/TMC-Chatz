package com.tmcchatz.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** "Reply" typed into a message notification: send it without opening the app. */
public class ReplyReceiver extends BroadcastReceiver {
    static final String KEY = "reply_text";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = results == null ? null : results.getCharSequence(KEY);
        String channel = intent.getStringExtra("channel");
        String tag = intent.getStringExtra("tag");
        String title = intent.getStringExtra("title");
        if (typed == null || typed.toString().trim().isEmpty() || channel == null) return;
        String text = typed.toString().trim();
        PendingResult pending = goAsync();
        new Thread(() -> {
            String error = null;
            try {
                SharedPreferences prefs = ctx.getSharedPreferences("tmc", Context.MODE_PRIVATE);
                String base = prefs.getString("url", BuildConfig.CHAT_URL);
                if (!base.endsWith("/")) base += "/";
                String cookie = CookieManager.getInstance().getCookie(base);
                HttpURLConnection c = (HttpURLConnection) new URL(base + "api/quick-reply").openConnection();
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setConnectTimeout(10_000);
                c.setReadTimeout(15_000);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("User-Agent", "TMCChatzApp/" + BuildConfig.VERSION_NAME);
                if (cookie != null) c.setRequestProperty("Cookie", cookie);
                byte[] body = new JSONObject().put("channel", channel).put("text", text).toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body);
                }
                int code = c.getResponseCode();
                if (code < 200 || code >= 300) {
                    error = "couldn't send";
                    try (InputStream in = c.getErrorStream()) {
                        if (in != null) {
                            ByteArrayOutputStream buf = new ByteArrayOutputStream();
                            byte[] b = new byte[4096];
                            int n;
                            while ((n = in.read(b)) > 0 && buf.size() < 20_000) buf.write(b, 0, n);
                            error = new JSONObject(buf.toString("UTF-8")).optString("error", error);
                        }
                    } catch (Exception ignored) {
                    }
                }
            } catch (Exception e) {
                error = "no connection";
            }
            // show what happened in the same notification
            PushService.createChannels(ctx);
            Notification.Builder n = PushService.builder(ctx, PushService.MESSAGES)
                    .setSmallIcon(R.drawable.ic_notify)
                    .setContentTitle(title == null ? "TMC Chatz" : title)
                    .setContentText(error == null ? "You: " + text : "Not sent (" + error + "): " + text)
                    .setOnlyAlertOnce(true)
                    .setAutoCancel(true);
            if (error == null && Build.VERSION.SDK_INT >= 26) n.setTimeoutAfter(4000);
            ((NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE)).notify(tag == null ? channel : tag, 1, n.build());
            pending.finish();
        }).start();
    }
}
