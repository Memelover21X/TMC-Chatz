package com.tmcchatz.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.graphics.drawable.Icon;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** Receives notifications from the chat server (via Firebase) and shows them. */
public class PushService extends FirebaseMessagingService {
    static final String MESSAGES = "messages";
    static final String RINGING = "ringing";

    @Override
    public void onNewToken(String token) {
        getSharedPreferences("tmc", Context.MODE_PRIVATE).edit().putString("fcmToken", token).apply();
    }

    /** a notification builder: with its channel on Android 8+, or the older way on Android 7 */
    @SuppressWarnings("deprecation")
    static Notification.Builder builder(Context ctx, String channel) {
        if (Build.VERSION.SDK_INT >= 26) return new Notification.Builder(ctx, channel);
        Notification.Builder b = new Notification.Builder(ctx);
        if (!"calls".equals(channel)) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        return b;
    }

    @SuppressWarnings("deprecation")
    private Notification.Action replyAction(PendingIntent replyIntent, RemoteInput input) {
        Notification.Action.Builder a = Build.VERSION.SDK_INT >= 23
                ? new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_notify), "Reply", replyIntent)
                : new Notification.Action.Builder(R.drawable.ic_notify, "Reply", replyIntent);
        a.addRemoteInput(input);
        if (Build.VERSION.SDK_INT >= 24) a.setAllowGeneratedReplies(true);
        return a.build();
    }

    static void createChannels(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT < 26) return; // Android 7 has no notification channels
        nm.createNotificationChannel(new NotificationChannel(MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH));
        NotificationChannel ring = new NotificationChannel(RINGING, "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
        ring.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        ring.setVibrationPattern(new long[] {0, 400, 200, 400, 200, 400});
        nm.createNotificationChannel(ring);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> d = message.getData();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        createChannels(this);
        boolean call = "call".equals(d.get("kind"));
        String tag = d.get("tag") == null ? "tmc" : d.get("tag");
        String title = d.get("title") == null ? "TMC Chatz" : d.get("title");
        String body = d.get("body") == null ? "" : d.get("body");

        Intent open = new Intent(this, MainActivity.class)
                .putExtra("open", d.get("url"))
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(this, tag.hashCode(), open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder nb = builder(this, call ? RINGING : MESSAGES)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(tap)
                .setCategory(call ? Notification.CATEGORY_CALL : Notification.CATEGORY_MESSAGE)
                .setTimeoutAfter(call ? 45_000 : 0);
        // messages: a Reply box right in the notification
        if ("message".equals(d.get("kind")) && tag.matches("^(dm|g|ch|t):.+|^globals$")) {
            Intent reply = new Intent(this, ReplyReceiver.class)
                    .putExtra("channel", tag).putExtra("tag", tag).putExtra("title", title);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent replyIntent = PendingIntent.getBroadcast(this, ("reply:" + tag).hashCode(), reply, flags);
            RemoteInput input = new RemoteInput.Builder(ReplyReceiver.KEY).setLabel("Reply to " + title).build();
            nb.addAction(replyAction(replyIntent, input));
        }
        ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).notify(tag, 1, nb.build());
    }
}
