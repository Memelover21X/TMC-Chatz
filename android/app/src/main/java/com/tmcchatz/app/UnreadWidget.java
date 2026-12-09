package com.tmcchatz.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Home screen widget: your unread chats. The app tells it what's unread while it's open
 * (TMCApp.setWidget), and incoming notifications add to it while the app is closed.
 */
public class UnreadWidget extends AppWidgetProvider {
    private static final int[] ROWS = {R.id.w_row1, R.id.w_row2, R.id.w_row3, R.id.w_row4};

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        render(ctx);
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("tmc", Context.MODE_PRIVATE);
    }

    /** the app's own view of what's unread */
    static void save(Context ctx, String json) {
        prefs(ctx).edit().putString("widget", json).apply();
        render(ctx);
    }

    /** a notification arrived while the app was closed: put that chat at the top */
    static void bump(Context ctx, String key, String name) {
        try {
            JSONObject d = new JSONObject(prefs(ctx).getString("widget", "{}"));
            JSONArray old = d.optJSONArray("chats");
            JSONArray chats = new JSONArray();
            chats.put(new JSONObject().put("key", key).put("name", name));
            boolean already = false;
            for (int i = 0; old != null && i < old.length() && chats.length() < 8; i++) {
                JSONObject c = old.optJSONObject(i);
                if (c == null) continue;
                if (key.equals(c.optString("key"))) { already = true; continue; }
                chats.put(c);
            }
            d.put("chats", chats);
            d.put("total", d.optInt("total") + (already ? 0 : 1));
            save(ctx, d.toString());
        } catch (Exception ignored) {
        }
    }

    static void render(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, UnreadWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_unread);
        int total = 0;
        JSONArray chats = null;
        try {
            JSONObject d = new JSONObject(prefs(ctx).getString("widget", "{}"));
            total = d.optInt("total");
            chats = d.optJSONArray("chats");
        } catch (Exception ignored) {
        }
        v.setTextViewText(R.id.w_count, total == 0 ? "All caught up ✨" : total + " unread chat" + (total == 1 ? "" : "s"));
        for (int i = 0; i < ROWS.length; i++) {
            JSONObject c = chats != null && i < chats.length() ? chats.optJSONObject(i) : null;
            if (c == null || total == 0) {
                v.setViewVisibility(ROWS[i], View.GONE);
            } else {
                v.setViewVisibility(ROWS[i], View.VISIBLE);
                v.setTextViewText(ROWS[i], (c.optBoolean("mention") ? "@  " : "•  ") + c.optString("name"));
            }
        }
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (chats != null && chats.length() > 0 && total > 0) open.putExtra("open", "/#" + chats.optJSONObject(0).optString("key"));
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 7700, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        mgr.updateAppWidget(ids, v);
    }
}
