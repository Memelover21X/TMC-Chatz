package com.tmcchatz.classic;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.util.LruCache;
import android.view.View;
import android.widget.ImageView;

import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.Request;
import okhttp3.Response;

/** Loads pictures, shrunk to the size they're shown at so that phones with little memory can cope. */
final class Images {
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private static final int[] COLORS = {0xff5865f2, 0xff23a55a, 0xffe67e22, 0xffc25ee0, 0xffda373c, 0xff1f8b9e};
    private static final ExecutorService POOL = Executors.newFixedThreadPool(3);
    private static final LruCache<String, Bitmap> CACHE = new LruCache<String, Bitmap>((int) (Runtime.getRuntime().maxMemory() / 1024 / 8)) {
        @Override
        protected int sizeOf(String key, Bitmap b) {
            return b.getByteCount() / 1024;
        }
    };

    private Images() { }

    static void clear() {
        CACHE.evictAll();
    }

    /** a round profile picture, or a coloured circle with their first letter */
    static void avatar(ImageView v, String path, String name, int px) {
        v.setImageDrawable(new Letter(name));
        if (path.isEmpty()) v.setTag(null);
        else load(v, path, px, true, null);
    }

    static void load(ImageView v, String path, int px, boolean round, Runnable failed) {
        final String key = path + "@" + px + round;
        v.setTag(key);
        Bitmap hit = CACHE.get(key);
        if (hit != null) {
            v.setImageBitmap(hit);
            return;
        }
        POOL.execute(() -> {
            Bitmap b = null;
            try {
                b = fetch(path, px);
                if (b != null && round) b = circle(b, px);
            } catch (Exception | OutOfMemoryError ignored) {
                b = null; // shown as failed below
            }
            final Bitmap got = b;
            Net.MAIN.post(() -> {
                if (got != null) CACHE.put(key, got);
                if (!key.equals(v.getTag())) return; // the row shows something else by now
                if (got != null) v.setImageBitmap(got);
                else if (failed != null) failed.run();
            });
        });
    }

    private static Bitmap fetch(String path, int px) throws Exception {
        Response r = Net.http.newCall(new Request.Builder().url(Net.url(path)).build()).execute();
        try {
            if (!r.isSuccessful() || r.body().contentLength() > MAX_BYTES) return null;
            return decode(r.body().bytes(), px);
        } finally {
            r.close();
        }
    }

    /** decodes at roughly px wide/high (never more than twice that) */
    static Bitmap decode(byte[] data, int px) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, o);
        if (o.outWidth <= 0) return null;
        o.inSampleSize = sample(o.outWidth, o.outHeight, px);
        o.inJustDecodeBounds = false;
        return BitmapFactory.decodeByteArray(data, 0, data.length, o);
    }

    static int sample(int w, int h, int px) {
        int s = 1;
        while (Math.max(w, h) / (s * 2) >= px) s *= 2;
        return s;
    }

    private static Bitmap circle(Bitmap src, int px) {
        int side = Math.min(src.getWidth(), src.getHeight());
        Bitmap square = Bitmap.createBitmap(src, (src.getWidth() - side) / 2, (src.getHeight() - side) / 2, side, side);
        Bitmap scaled = Bitmap.createScaledBitmap(square, px, px, true);
        Bitmap out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        new Canvas(out).drawCircle(px / 2f, px / 2f, px / 2f, p);
        return out;
    }

    static int px(View v, int dp) {
        return Math.round(dp * v.getResources().getDisplayMetrics().density);
    }

    private static final class Letter extends Drawable {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final String letter;
        private final int color;

        Letter(String name) {
            letter = name.isEmpty() ? "?" : name.substring(0, name.offsetByCodePoints(0, 1)).toUpperCase(Locale.getDefault());
            color = COLORS[(name.hashCode() & 0x7fffffff) % COLORS.length];
        }

        @Override
        public void draw(Canvas c) {
            float w = getBounds().width(), h = getBounds().height();
            paint.setColor(color);
            c.drawCircle(w / 2, h / 2, Math.min(w, h) / 2, paint);
            paint.setColor(Color.WHITE);
            paint.setTextAlign(Paint.Align.CENTER);
            paint.setTextSize(h * .5f);
            c.drawText(letter, w / 2, h / 2 - (paint.ascent() + paint.descent()) / 2, paint);
        }

        @Override public void setAlpha(int a) { paint.setAlpha(a); }
        @Override public void setColorFilter(android.graphics.ColorFilter f) { paint.setColorFilter(f); }
        @Override public int getOpacity() { return android.graphics.PixelFormat.TRANSLUCENT; }
    }
}
