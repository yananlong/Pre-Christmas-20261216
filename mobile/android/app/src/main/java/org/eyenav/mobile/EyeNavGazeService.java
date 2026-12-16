package org.eyenav.mobile;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * Declares the user-started camera foreground session while the existing WebView
 * tracker is active. It does not open a second camera or process frames itself.
 */
public final class EyeNavGazeService extends Service {
    private static final String ACTION_START = "org.eyenav.mobile.gaze.START";
    private static final String ACTION_STOP = "org.eyenav.mobile.gaze.STOP";
    private static final String CHANNEL_ID = "eyenav_gaze_session";
    private static final int NOTIFICATION_ID = 4108;
    private static volatile boolean running;
    private static volatile boolean starting;

    static boolean isRunning() { return running; }
    static boolean isActive() { return running || starting; }

    static synchronized boolean start(Context context) {
        if (!MainActivity.foreground || context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        if (running || starting) return true;
        Intent intent = new Intent(context, EyeNavGazeService.class).setAction(ACTION_START);
        try {
            starting = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent);
            else context.startService(intent);
            return true;
        } catch (RuntimeException error) {
            starting = false;
            return false;
        }
    }

    static synchronized void stop(Context context) {
        starting = false;
        context.stopService(new Intent(context, EyeNavGazeService.class).setAction(ACTION_STOP));
    }

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            running = false;
            starting = false;
            stopSelf(startId);
            EyeNavOverlayPlugin.emit("cameraStopped", new com.getcapacitor.JSObject());
            return START_NOT_STICKY;
        }
        if (!ACTION_START.equals(intent.getAction())) return START_NOT_STICKY;
        starting = false;
        if (!MainActivity.foreground || checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            running = false;
            starting = false;
            stopSelf(startId);
            JSObjectMessage.emit("Android requires Wink Wink, Nudge Nudge to be visible and camera permission granted before it can keep gaze tracking active.");
            return START_NOT_STICKY;
        }
        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            running = true;
        } catch (RuntimeException error) {
            running = false;
            starting = false;
            stopSelf(startId);
            JSObjectMessage.emit("Android could not start the camera foreground session.");
        }
        return START_NOT_STICKY;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Wink Wink, Nudge Nudge gaze tracking", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Visible while Wink Wink, Nudge Nudge's user-started gaze tracker uses the camera.");
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent stopIntent = new Intent(this, EyeNavGazeService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, NOTIFICATION_ID, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Wink Wink, Nudge Nudge gaze tracking active")
                .setContentText("The front camera is used on-device. Stop tracking from Wink Wink, Nudge Nudge or here.")
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(new NotificationCompat.Action.Builder(0, "Stop gaze", stopPending).build())
                .build();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onDestroy() {
        running = false;
        starting = false;
        super.onDestroy();
    }

    private static final class JSObjectMessage {
        static void emit(String message) {
            com.getcapacitor.JSObject data = new com.getcapacitor.JSObject();
            data.put("message", message);
            EyeNavOverlayPlugin.emit("cameraUnavailable", data);
        }
    }
}
