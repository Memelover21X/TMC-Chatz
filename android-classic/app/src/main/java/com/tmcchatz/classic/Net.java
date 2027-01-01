package com.tmcchatz.classic;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.conscrypt.Conscrypt;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.security.KeyStore;
import java.security.Provider;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

import okhttp3.Cache;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.Cookie;
import okhttp3.CookieJar;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Talks to the TMC Chatz server.
 *
 * Old Android can't make a modern secure connection by itself: its encryption is out of date, and its list of
 * trusted certificate authorities is from 2013. So on old versions the app brings its own copy of both.
 */
final class Net {
    private static final String TAG = "TMCClassic";
    private static final String SESSION = "tmc_session";

    interface Result {
        /** called on the main thread; error is null if it worked */
        void done(JSONObject data, String error);
    }

    static final Handler MAIN = new Handler(Looper.getMainLooper());
    static OkHttpClient http;
    static HttpUrl base;
    private static SharedPreferences prefs;
    private static volatile String token;

    private Net() { }

    static void init(Context c) {
        prefs = c.getSharedPreferences("session", Context.MODE_PRIVATE);
        token = prefs.getString(SESSION, null);
        base = HttpUrl.get(BuildConfig.CHAT_URL);
        OkHttpClient.Builder b = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(40, TimeUnit.SECONDS)
                .writeTimeout(60, TimeUnit.SECONDS)
                .pingInterval(30, TimeUnit.SECONDS) // notices when the WebSocket has died
                .cache(new Cache(new File(c.getCacheDir(), "http"), 20L * 1024 * 1024))
                .cookieJar(new SessionCookie());
        if (Build.VERSION.SDK_INT < 26) {
            try {
                modernTls(c, b);
            } catch (Exception | LinkageError e) {
                Log.e(TAG, "couldn't set up modern encryption, using the phone's own", e);
            }
        }
        http = b.build();
    }

    private static void modernTls(Context c, OkHttpClient.Builder b) throws Exception {
        X509TrustManager trust = bundledRoots(c);
        SSLContext ssl;
        try {
            Provider p = Conscrypt.newProvider();
            ssl = SSLContext.getInstance("TLS", p);
        } catch (LinkageError e) {
            Log.w(TAG, "Conscrypt doesn't run on this processor", e);
            ssl = SSLContext.getInstance("TLSv1.2");
        }
        ssl.init(null, new TrustManager[]{trust}, null);
        b.sslSocketFactory(ssl.getSocketFactory(), trust);
    }

    /** trusts exactly the certificate authorities in res/raw/ca_roots.pem (Mozilla's list) */
    static X509TrustManager bundledRoots(Context c) throws Exception {
        KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
        store.load(null, null);
        InputStream in = c.getResources().openRawResource(R.raw.ca_roots);
        try {
            int i = 0;
            for (Certificate cert : CertificateFactory.getInstance("X.509").generateCertificates(in)) {
                store.setCertificateEntry("ca" + i++, cert);
            }
        } finally {
            in.close();
        }
        TrustManagerFactory f = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        f.init(store);
        for (TrustManager t : f.getTrustManagers()) if (t instanceof X509TrustManager) return (X509TrustManager) t;
        throw new IllegalStateException("no trust manager");
    }

    static boolean loggedIn() {
        return token != null;
    }

    static void forgetSession() {
        token = null;
        prefs.edit().remove(SESSION).apply();
        final OkHttpClient h = http;
        // cached pictures belong to the account that saw them
        new Thread(() -> {
            try {
                h.cache().evictAll();
            } catch (IOException ignored) {
                // nothing to clear
            }
        }).start();
    }

    /** keeps the login cookie, and only ever sends it to the chat server */
    private static final class SessionCookie implements CookieJar {
        @Override
        public void saveFromResponse(HttpUrl url, List<Cookie> cookies) {
            if (!isServer(url)) return;
            for (Cookie k : cookies) {
                if (!SESSION.equals(k.name()) || k.value().isEmpty()) continue;
                token = k.value();
                prefs.edit().putString(SESSION, token).apply();
            }
        }

        @Override
        public List<Cookie> loadForRequest(HttpUrl url) {
            String t = token;
            if (t == null || !isServer(url)) return Collections.emptyList();
            return Collections.singletonList(new Cookie.Builder().name(SESSION).value(t).hostOnlyDomain(url.host()).build());
        }
    }

    private static boolean isServer(HttpUrl url) {
        return url.scheme().equals(base.scheme()) && url.host().equals(base.host()) && url.port() == base.port();
    }

    static HttpUrl url(String path) {
        return base.resolve(path);
    }

    static void get(String path, Result r) {
        run(new Request.Builder().url(url(path)).build(), r);
    }

    static void post(String path, JSONObject body, Result r) {
        run(new Request.Builder().url(url(path)).post(RequestBody.create(MediaType.parse("application/json"), body.toString())).build(), r);
    }

    static void upload(HttpUrl url, String mime, byte[] data, Result r) {
        run(new Request.Builder().url(url).post(RequestBody.create(MediaType.parse(mime), data)).build(), r);
    }

    private static void run(Request q, final Result r) {
        http.newCall(q).enqueue(new Callback() {
            @Override
            public void onFailure(Call call, IOException e) {
                Log.w(TAG, "request failed", e);
                finish(null, explain(e));
            }

            @Override
            public void onResponse(Call call, Response res) {
                JSONObject data = null;
                String error = null;
                try {
                    String body = res.body().string();
                    try {
                        data = new JSONObject(body);
                    } catch (JSONException e) {
                        error = "the server sent something odd (" + res.code() + "), try again in a bit";
                    }
                    if (!res.isSuccessful() && data != null) error = data.optString("error", "that didn't work (" + res.code() + ")");
                } catch (IOException e) {
                    error = explain(e);
                } finally {
                    res.close();
                }
                finish(data, error);
            }

            private void finish(JSONObject data, String error) {
                MAIN.post(() -> r.done(data, error));
            }
        });
    }

    static String explain(Throwable e) {
        if (e instanceof javax.net.ssl.SSLException) {
            return "couldn't connect securely. Check that your phone's date and time are right";
        }
        return "can't reach TMC Chatz. Check your internet connection";
    }

    /** a JSON object from "key", value, "key", value… */
    static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return o;
    }
}
