package com.tmcchatz.classic;

import android.app.Activity;
import android.app.Application;
import android.os.Bundle;

/** Starts everything, and keeps the chat connected only while the app is on screen. */
public class App extends Application implements Application.ActivityLifecycleCallbacks {
    private int onScreen;

    @Override
    public void onCreate() {
        super.onCreate();
        Net.init(this);
        registerActivityLifecycleCallbacks(this);
    }

    @Override
    public void onActivityStarted(Activity a) {
        if (++onScreen == 1) Chat.get().setVisible(true);
    }

    @Override
    public void onActivityStopped(Activity a) {
        if (--onScreen == 0) Chat.get().setVisible(false);
    }

    @Override public void onActivityCreated(Activity a, Bundle b) { }
    @Override public void onActivityResumed(Activity a) { }
    @Override public void onActivityPaused(Activity a) { }
    @Override public void onActivitySaveInstanceState(Activity a, Bundle b) { }
    @Override public void onActivityDestroyed(Activity a) { }
}
