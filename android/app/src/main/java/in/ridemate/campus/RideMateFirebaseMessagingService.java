package in.ridemate.campus;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Custom FCM service that extends Capacitor's MessagingService so JS push listeners
 * continue working while closed-app high-priority SOS data messages trigger a
 * WhatsApp-style full-screen lockscreen call alert on Android.
 */
public class RideMateFirebaseMessagingService extends MessagingService {

    public static final String CHANNEL_SOS_CALL = "sos_emergency_call";
    public static final String CHANNEL_GENERAL = "ridemate_general";

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);

        Map<String, String> data = remoteMessage.getData();
        if (data == null || data.isEmpty()) {
            return;
        }

        String type = data.get("type");
        if ("SOS_CALL".equals(type)) {
            showFullScreenSosCallNotification(
                data.getOrDefault("title", "URGENT SOS CALL"),
                data.getOrDefault("body", "A RideMate peer triggered an emergency SOS alert."),
                data.getOrDefault("url", "/trips"),
                data.get("sosEventId")
            );
        }
    }

    public static void ensureNotificationChannels(@NonNull Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager nm =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }

        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        AudioAttributes ringtoneAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        NotificationChannel sosChannel = new NotificationChannel(
            CHANNEL_SOS_CALL,
            "Emergency SOS Calls",
            NotificationManager.IMPORTANCE_HIGH
        );
        sosChannel.setDescription("Full-screen incoming emergency SOS alerts from RideMate peers");
        sosChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        sosChannel.enableVibration(true);
        sosChannel.setVibrationPattern(new long[] { 0, 500, 200, 500, 200, 500 });
        sosChannel.setSound(ringtoneUri, ringtoneAttrs);
        sosChannel.setBypassDnd(true);
        nm.createNotificationChannel(sosChannel);

        NotificationChannel generalChannel = new NotificationChannel(
            CHANNEL_GENERAL,
            "RideMate Trips & Messages",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        generalChannel.setDescription("Seat requests, ride approvals, and trip chat messages");
        generalChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(generalChannel);
    }

    private void showFullScreenSosCallNotification(
        @NonNull String title,
        @NonNull String body,
        @NonNull String targetUrl,
        String sosEventId
    ) {
        ensureNotificationChannels(this);

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        launchIntent.putExtra("ridemate_sos_url", targetUrl);
        if (sosEventId != null) {
            launchIntent.putExtra("ridemate_sos_event_id", sosEventId);
        }

        int requestCode = sosEventId != null ? sosEventId.hashCode() : (int) System.currentTimeMillis();
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(
            this,
            requestCode,
            launchIntent,
            pendingFlags
        );

        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_SOS_CALL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setOngoing(true)
            .setSound(ringtoneUri)
            .setVibrate(new long[] { 0, 500, 200, 500, 200, 500 })
            .setContentIntent(fullScreenPendingIntent)
            .setFullScreenIntent(fullScreenPendingIntent, true);

        NotificationManager nm =
            (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(requestCode, builder.build());
        }
    }
}
