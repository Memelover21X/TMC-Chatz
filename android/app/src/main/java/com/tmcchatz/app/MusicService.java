package com.tmcchatz.app;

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
 * Runs while Tunes is playing so Android keeps the music going when you switch
 * to another app or turn the screen off. Shows a "Playing on TMC Chatz"
 * notification; tapping it brings you back to the app.
 */
public class MusicService extends Service {
    private static final String CHANNEL = "music";

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Music (Tunes)", NotificationManager.IMPORTANCE_LOW));
        String title = intent != null ? intent.getStringExtra("title") : null;
        PendingIntent open = PendingIntent.getActivity(this, 2,
                new Intent(this, MainActivity.class).putExtra("open", "#tunes").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle("Playing on TMC Chatz")
                .setContentText(title == null || title.isEmpty() ? "Tunes" : title)
                .setOngoing(true)
                .setContentIntent(open)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(3, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(3, n);
        } catch (Exception e) {
            stopSelf(); // not allowed right now: the music still plays while the app is open
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
