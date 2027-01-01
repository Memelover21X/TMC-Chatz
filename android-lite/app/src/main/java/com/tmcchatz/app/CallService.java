package com.tmcchatz.app;

import android.content.Context;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Runs while you're in a call so Android keeps the app (and its microphone)
 * going when you switch to another app. Shows an "In a call" notification;
 * tapping it brings you back to TMC Chatz.
 */
public class CallService extends Service {
    private static final String CHANNEL = "calls";

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Calls", NotificationManager.IMPORTANCE_LOW));
        String title = intent != null ? intent.getStringExtra("title") : null;
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = PushService.builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_call)
                .setContentTitle("In a call")
                .setContentText(title == null || title.isEmpty() ? "TMC Chatz" : title)
                .setOngoing(true)
                .setContentIntent(open)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(1, n);
        } catch (Exception e) {
            stopSelf(); // not allowed right now (e.g. no mic permission): the call still works in the app
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
