package com.tmcchatz.app;

import android.app.Application;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

/** Starts Firebase (for notifications) when the app was built with the FCM_* settings. */
public class TMCApplication extends Application {
    static boolean firebaseReady = false;

    @Override
    public void onCreate() {
        super.onCreate();
        if (BuildConfig.FCM_APP_ID.isEmpty() || BuildConfig.FCM_API_KEY.isEmpty()) return;
        try {
            FirebaseOptions options = new FirebaseOptions.Builder()
                    .setApiKey(BuildConfig.FCM_API_KEY)
                    .setApplicationId(BuildConfig.FCM_APP_ID)
                    .setProjectId(BuildConfig.FCM_PROJECT_ID)
                    .setGcmSenderId(BuildConfig.FCM_SENDER_ID)
                    .build();
            if (FirebaseApp.getApps(this).isEmpty()) FirebaseApp.initializeApp(this, options);
            firebaseReady = true;
        } catch (Exception ignored) {
            // bad settings: the app works, just without notifications
        }
    }
}
