package org.eyenav.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.Point;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.app.NotificationCompat;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** User-started, visible system overlay session. No screenshot of another app is taken. */
public final class EyeNavOverlayService extends Service {
    static final String ACTION_START = "org.eyenav.mobile.overlay.START";
    static final String ACTION_UPDATE = "org.eyenav.mobile.overlay.UPDATE";
    static final String ACTION_STOP = "org.eyenav.mobile.overlay.STOP";
    private static final String CHANNEL_ID = "eyenav_overlay_session";
    private static final int NOTIFICATION_ID = 4107;
    private static volatile EyeNavOverlayService instance;

    static final class Tile {
        final String id;
        final String label;
        Tile(String id, String label) { this.id = id; this.label = label; }
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private static final int QUADRANTS = 4;
    private static final String PRODUCT_NAME = "Wink Wink, Nudge Nudge";
    private static final String WAITING_STATUS =
            "Switch to another app; " + PRODUCT_NAME + " will ask before using it.";
    private static final String BROWSING_STATUS =
            "Scroll up top, Back left, Controls right, Scroll down bottom. Look at the top or bottom edge to scroll.";
    private final List<TileWindow> tileWindows = new ArrayList<>();
    private final List<View> quadrantFrames = new ArrayList<>();
    private WindowManager windowManager;
    private TextView statusView;
    private LinearLayout promptView;
    private WindowManager.LayoutParams promptParams;
    private String launchPackage;
    private String targetPackage;
    private String targetLabel;
    private String pendingTargetPackage;
    private String pendingTargetLabel;
    private String declinedPackage;
    private String lookingId;
    private String armedId;
    private String statusMessage;
    private boolean active;
    private boolean paused = true;
    private boolean targetVerified;
    private boolean updatesAllowed = true;
    private boolean gestureInProgress;
    private boolean choosing;
    private long lastScrollAt = -1;
    private int orientation;
    private final TouchConfirmation touchConfirmation = new TouchConfirmation();
    private List<Tile> tiles = new ArrayList<>();

    private final class TileWindow {
        final Tile tile;
        final TextView view;
        final WindowManager.LayoutParams params;
        TileWindow(Tile tile, TextView view, WindowManager.LayoutParams params) {
            this.tile = tile; this.view = view; this.params = params;
        }
    }

    static boolean isApprovedTarget(String packageName) {
        EyeNavOverlayService service = instance;
        return service != null && EyeNavTargetGuard.canAct(service.active, service.paused,
                service.targetVerified, EyeNavAccessibilityService.isConnected(), packageName,
                service.targetPackage, EyeNavAccessibilityService.getForegroundPackage());
    }

    /** The approved package only while the session is active, unpaused and still in front. */
    static String approvedTargetPackage() {
        EyeNavOverlayService service = instance;
        if (service == null) return null;
        String target = service.targetPackage;
        return isApprovedTarget(target) ? target : null;
    }

    /**
     * Show at most four workflow choices (and no other tiles) for the approved app. Must run on
     * the main thread. An empty list restores the generic controls.
     */
    static boolean setWorkflowChoices(List<EyeNavNodePolicy.Choice> choices, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service == null || choices == null || choices.size() > EyeNavNodePolicy.MAX_CHOICES ||
                Looper.myLooper() != service.main.getLooper() || !isApprovedTarget(expectedPackage)) return false;
        // Never more than four on-screen choices: show only the workflow's choices (the Stop action
        // stays in the session notification) and pause gaze scrolling while they are visible.
        List<Tile> next = new ArrayList<>();
        if (choices.isEmpty()) {
            next = browsingControls();
        } else {
            for (EyeNavNodePolicy.Choice choice : choices) next.add(new Tile(choice.id, choice.label));
        }
        service.choosing = !choices.isEmpty();
        service.tiles = next;
        service.lookingId = null;
        service.armedId = null;
        service.touchConfirmation.clear();
        service.statusMessage = choices.isEmpty()
                ? BROWSING_STATUS
                : "Choose an option. Scrolling is paused. Tap the same tile twice to confirm.";
        service.renderAll();
        return true;
    }

    static boolean isRunning() {
        EyeNavOverlayService service = instance;
        return service != null && service.active;
    }

    static boolean requestStop() {
        EyeNavOverlayService service = instance;
        if (service == null) return false;
        service.main.post(service::stopSession);
        return true;
    }

    static void setGestureInProgress(boolean inProgress, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service != null) {
            Runnable update = () -> {
            service.gestureInProgress = inProgress;
            // A non-touchable application overlay can still block injected
            // touches on Android 12+. Remove our windows for the gesture.
            service.renderAll();
            };
            if (Looper.myLooper() == service.main.getLooper()) update.run();
            else service.main.post(update);
        }
    }

    static void applyUpdate(JSONArray nextTiles, boolean hasTiles, String nextLookingId, boolean hasLookingId,
                            String nextArmedId, boolean hasArmedId) {
        EyeNavOverlayService service = instance;
        if (service == null) return;
        service.main.post(() -> {
            if (!service.active) return;
            if (service.paused && service.pendingTargetPackage != null &&
                    service.pendingTargetPackage.equals(EyeNavAccessibilityService.getForegroundPackage())) {
                if (hasLookingId) service.lookingId = nextLookingId;
                if (hasArmedId) service.armedId = nextArmedId;
                service.renderPrompt();
                return;
            }
            if (service.paused || !service.targetVerified || service.targetPackage == null ||
                    !service.targetPackage.equals(EyeNavAccessibilityService.getForegroundPackage())) return;
            if (service.updatesAllowed) {
                if (hasTiles) service.tiles = parseTiles(nextTiles);
                if (hasLookingId) service.lookingId = nextLookingId;
                if (hasArmedId) service.armedId = nextArmedId;
            } else {
                // After changing apps, accept gaze state only for the fresh native
                // generic controls; never accept stale page actions from the WebView.
                if (hasLookingId) service.lookingId = service.containsTile(nextLookingId) ? nextLookingId : null;
                if (hasArmedId) service.armedId = service.containsTile(nextArmedId) ? nextArmedId : null;
            }
            String touchArm = service.touchConfirmation.current(SystemClock.elapsedRealtime());
            if (touchArm != null) service.armedId = touchArm;
            service.renderTiles();
        });
    }

    static boolean selectGazeTile(String id, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service == null || id == null) return false;
        if (Looper.myLooper() != service.main.getLooper() || service.gestureInProgress || !isApprovedTarget(expectedPackage)) return false;
        Tile match = null;
        for (Tile tile : service.tiles) if (tile.id.equals(id)) { match = tile; break; }
        if (match == null) return false;
        service.armedId = null;
        service.touchConfirmation.clear();
        service.runSelectedTile(match);
        return true;
    }

    static boolean tapTile(String id, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service == null || id == null || Looper.myLooper() != service.main.getLooper() || service.gestureInProgress || !isApprovedTarget(expectedPackage)) return false;
        for (Tile tile : service.tiles) if (tile.id.equals(id)) { service.onTileTap(tile); return true; }
        return false;
    }

    static boolean scrollByGaze(String direction, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service == null || Looper.myLooper() != service.main.getLooper()) return false;
        long now = SystemClock.elapsedRealtime();
        if (!GazeScrollGuard.allows(service.choosing, service.gestureInProgress,
                isApprovedTarget(expectedPackage), direction, now, service.lastScrollAt)) return false;
        service.lastScrollAt = now;
        boolean dispatched = EyeNavAccessibilityService.performSelectedAction("scroll_" + direction, expectedPackage);
        if (!dispatched) service.setStatus("Android did not accept the scroll gesture.");
        return dispatched;
    }

    static boolean selectGazePrompt(String id, String expectedPackage) {
        EyeNavOverlayService service = instance;
        if (service == null || Looper.myLooper() != service.main.getLooper() ||
                !EyeNavTargetGuard.canChoose(service.active, service.paused,
                        EyeNavAccessibilityService.isConnected(), expectedPackage,
                        service.pendingTargetPackage, EyeNavAccessibilityService.getForegroundPackage())) return false;
        if ("approve".equals(id)) service.approvePendingTarget();
        else if ("decline".equals(id)) service.declinePendingTarget();
        else return false;
        return true;
    }

    static void onHeadMotionChanged() {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> {
            service.armedId = null;
            service.touchConfirmation.clear();
            service.lookingId = null;
            service.renderAll();
        });
    }

    static boolean approveCurrentTarget() {
        EyeNavOverlayService service = instance;
        if (service == null) return false;
        service.main.post(service::approvePendingTarget);
        return true;
    }

    static boolean declineCurrentTarget() {
        EyeNavOverlayService service = instance;
        if (service == null) return false;
        service.main.post(service::declinePendingTarget);
        return true;
    }

    static void onAccessibilityConnected(String currentPackage) {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> service.onForegroundPackage(currentPackage));
    }

    static void onAccessibilityDisconnected() {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> {
            service.pauseForUnverifiedTarget(true);
        });
    }

    static void onHostActivityPaused() {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> {
            // Keep an already-created app-switch prompt; the accessibility event
            // may reach the main thread just before Activity.onPause().
            if (service.pendingTargetPackage == null) service.pauseForUnverifiedTarget(false);
        });
    }

    static void onForegroundUnverified() {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> {
            service.pauseForUnverifiedTarget(true);
        });
    }

    static void onForegroundPackageChanged(String packageName) {
        EyeNavOverlayService service = instance;
        if (service != null) service.main.post(() -> service.onForegroundPackage(packageName));
    }

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        orientation = getResources().getConfiguration().orientation;
        createNotificationChannel();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (configuration.orientation != orientation) {
            orientation = configuration.orientation;
            // Both calibration and the overlay's screen coordinates have changed.
            if (active) pauseForUnverifiedTarget();
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSession();
            return START_NOT_STICKY;
        }
        if (ACTION_START.equals(action)) {
            if (!Settings.canDrawOverlays(this)) {
                stopSelf(startId);
                return START_NOT_STICKY;
            }
            try {
                startInForeground();
            } catch (RuntimeException error) {
                stopSelf(startId);
                JSObject failure = new JSObject();
                failure.put("message", "Android could not start the foreground overlay session.");
                EyeNavOverlayPlugin.emit("error", failure);
                return START_NOT_STICKY;
            }
            launchPackage = intent.getStringExtra("launchPackage");
            tiles.clear();
            lookingId = null;
            armedId = null;
            pendingTargetPackage = null;
            pendingTargetLabel = null;
            declinedPackage = null;
            touchConfirmation.clear();
            gestureInProgress = false;
            active = true;
            updatesAllowed = false;
            choosing = false;
            lastScrollAt = -1;
            String foreground = EyeNavAccessibilityService.getForegroundPackage();
            if (EyeNavAccessibilityService.isConnected() && launchPackage != null && launchPackage.equals(foreground)) {
                targetPackage = launchPackage;
                targetLabel = resolveAppLabel(targetPackage);
                targetVerified = false;
                paused = true;
                statusMessage = WAITING_STATUS;
            } else {
                targetPackage = null;
                targetLabel = null;
                targetVerified = false;
                paused = true;
                statusMessage = "Foreground app not verified. Enable Wink Wink, Nudge Nudge's optional Accessibility service, then start a new overlay session.";
            }
            renderAll();
            updateNotification();
            return START_NOT_STICKY;
        }
        return START_NOT_STICKY;
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private void startInForeground() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Wink Wink, Nudge Nudge overlay session", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Shows while the user-started Wink Wink, Nudge Nudge overlay is active.");
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent stopIntent = new Intent(this, EyeNavOverlayService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, NOTIFICATION_ID, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent openIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent openPending = openIntent == null ? null : PendingIntent.getActivity(this, NOTIFICATION_ID + 1,
                openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String text = paused ? "Paused · use Stop to end the session" : "Overlay active for " + safeLabel(targetLabel);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("Wink Wink, Nudge Nudge overlay session")
                .setContentText(text)
                .setContentIntent(openPending)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(new NotificationCompat.Action.Builder(0, "Stop", stopPending).build())
                .build();
    }

    private void updateNotification() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null && active) manager.notify(NOTIFICATION_ID, buildNotification());
    }

    private void renderAll() {
        if (windowManager == null) return;
        renderTiles();
        renderStatus();
        renderPrompt();
    }

    private void setStatus(String message) {
        statusMessage = message;
        renderStatus();
    }

    private void renderTiles() {
        removeTileWindows();
        if (!active || !targetVerified || paused || gestureInProgress || windowManager == null) return;
        int count = Math.min(tiles.size(), QUADRANTS);
        if (count == 0) return;
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) ids.add(tiles.get(i).id);
        // Browsing controls form a cross with a clear centre. Anything else (workflow choices, the
        // Controls submenu) keeps a fixed 2x2 grid: tile i owns quadrant i, matching the JS gaze mapping.
        boolean cross = CrossLayout.isCross(ids);
        int columns = 2, rows = 2;
        Point screen = screenSize();
        int gap = dp(8);
        int cellWidth = Math.min(dp(168), Math.max(dp(56), screen.x / columns - gap * 2));
        int cellHeight = Math.min(dp(72), Math.max(dp(56), screen.y / rows - gap * 2));
        float density = getResources().getDisplayMetrics().density;
        boolean canTouch = !gestureInProgress && targetVerified && !paused && EyeNavAccessibilityService.isConnected() &&
                targetPackage != null && targetPackage.equals(EyeNavAccessibilityService.getForegroundPackage());
        for (int i = 0; i < count; i++) {
            final Tile tile = tiles.get(i);
            int tileWidth = cellWidth, tileHeight = cellHeight, tileX, tileY;
            if (cross) {
                CrossLayout.Box box = CrossLayout.place(tile.id, screen.x, screen.y, density);
                if (box == null) continue;
                tileWidth = box.width;
                tileHeight = box.height;
                tileX = box.x;
                tileY = box.y;
            } else {
                int row = i / columns, column = i % columns;
                if (!addQuadrantFrame(tile.id, column * screen.x / columns, row * screen.y / rows,
                        screen.x / columns, screen.y / rows, gap)) {
                    setStatus("Android did not allow the overlay window.");
                    break;
                }
                tileX = column * screen.x / columns + (screen.x / columns - cellWidth) / 2;
                tileY = row * screen.y / rows + (screen.y / rows - cellHeight) / 2;
            }
            TextView cell = new TextView(this);
            cell.setGravity(Gravity.CENTER);
            cell.setTextColor(Color.WHITE);
            cell.setTextSize(cross ? 16 : 20);
            cell.setPadding(dp(cross ? 6 : 12), dp(cross ? 4 : 12), dp(cross ? 6 : 12), dp(cross ? 4 : 12));
            cell.setText("head".equals(tile.id) ? headLabel() : tile.label);
            cell.setBackground(cellBackground(tile.id));
            cell.setClickable(canTouch);
            cell.setFocusable(false);
            cell.setOnClickListener(v -> onTileTap(tile));
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                    tileWidth, tileHeight, overlayWindowType(),
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL |
                            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN |
                            (canTouch ? 0 : WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE),
                    android.graphics.PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.TOP | Gravity.LEFT;
            params.x = tileX;
            params.y = tileY;
            try {
                windowManager.addView(cell, params);
                tileWindows.add(new TileWindow(tile, cell, params));
            } catch (WindowManager.BadTokenException | SecurityException error) {
                setStatus("Android did not allow the overlay window.");
                break;
            }
        }
    }

    /**
     * A see-through outline filling one quadrant, so the four options read as quadrants. It is
     * never touchable and stays below Android 12's 0.8 opacity limit, so touches reach the app.
     */
    private boolean addQuadrantFrame(String id, int x, int y, int width, int height, int inset) {
        View frame = new View(this);
        boolean armed = id != null && id.equals(armedId);
        boolean looking = id != null && id.equals(lookingId);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(armed ? Color.argb(70, 190, 74, 138) : looking ? Color.argb(60, 28, 137, 112) : Color.argb(18, 22, 28, 32));
        bg.setCornerRadius(dp(24));
        bg.setStroke(dp(armed || looking ? 4 : 2), armed ? Color.rgb(246, 189, 221) : looking ? Color.rgb(139, 231, 205) : Color.argb(150, 255, 255, 255));
        frame.setBackground(bg);
        frame.setFocusable(false);
        frame.setClickable(false);
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                Math.max(1, width - inset * 2), Math.max(1, height - inset * 2), overlayWindowType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE |
                        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL |
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                android.graphics.PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        params.x = x + inset;
        params.y = y + inset;
        params.alpha = 0.7f;
        try {
            windowManager.addView(frame, params);
            quadrantFrames.add(frame);
            return true;
        } catch (WindowManager.BadTokenException | SecurityException error) {
            return false;
        }
    }

    private GradientDrawable cellBackground(String id) {
        boolean armed = id != null && id.equals(armedId);
        boolean looking = id != null && id.equals(lookingId);
        int fill = armed ? Color.argb(226, 190, 74, 138) : looking ? Color.argb(224, 28, 137, 112) : Color.argb(198, 22, 28, 32);
        int stroke = armed ? Color.rgb(246, 189, 221) : looking ? Color.rgb(139, 231, 205) : Color.argb(220, 255, 255, 255);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fill);
        bg.setCornerRadius(dp(20));
        bg.setStroke(dp(2), stroke);
        return bg;
    }

    private String headLabel() { return "Head motion " + (EyeNavControls.headMotionEnabled(this) ? "On" : "Off"); }

    private void renderStatus() {
        if (windowManager == null) return;
        if (statusView != null) {
            try { windowManager.removeViewImmediate(statusView); } catch (RuntimeException ignored) {}
            statusView = null;
        }
        if (!active || gestureInProgress || statusMessage == null || statusMessage.isEmpty()) return;
        statusView = new TextView(this);
        statusView.setText(statusMessage);
        statusView.setTextColor(Color.WHITE);
        statusView.setTextSize(14);
        statusView.setGravity(Gravity.CENTER);
        statusView.setPadding(dp(18), dp(12), dp(18), dp(12));
        statusView.setBackground(pillBackground(Color.argb(230, 32, 36, 41), Color.argb(180, 255, 255, 255)));
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                Math.min(dp(360), Math.max(dp(220), screenSize().x - dp(32))),
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayWindowType(), WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE |
                        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL |
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                android.graphics.PixelFormat.TRANSLUCENT);
        // A non-touchable application overlay must remain translucent enough
        // for Android 12+ to allow touches through to the underlying app.
        params.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        params.y = dp(8);
        int crossStatusY = crossStatusTop();
        if (crossStatusY >= 0) {
            // The Scroll down tile owns the bottom edge in the cross layout; show status under Scroll up.
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            params.y = crossStatusY;
        }
        params.alpha = 0.7f;
        try { windowManager.addView(statusView, params); } catch (RuntimeException ignored) { statusView = null; }
    }

    /** Top offset for the status pill when the cross layout is on screen, otherwise -1. */
    private int crossStatusTop() {
        if (!active || !targetVerified || paused) return -1;
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < Math.min(tiles.size(), QUADRANTS); i++) ids.add(tiles.get(i).id);
        if (!CrossLayout.isCross(ids)) return -1;
        Point screen = screenSize();
        CrossLayout.Box up = CrossLayout.place("up", screen.x, screen.y, getResources().getDisplayMetrics().density);
        return up == null ? -1 : up.y + up.height + dp(8);
    }

    private void renderPrompt() {
        removePrompt();
        if (!active || gestureInProgress || pendingTargetPackage == null || windowManager == null) return;
        String name = safeLabel(pendingTargetLabel);
        promptView = new LinearLayout(this);
        promptView.setOrientation(LinearLayout.VERTICAL);
        promptView.setPadding(dp(20), dp(18), dp(20), dp(18));
        promptView.setBackground(pillBackground(Color.rgb(250, 250, 247), Color.rgb(22, 122, 101)));
        TextView title = new TextView(this);
        title.setText("Use Wink Wink, Nudge Nudge in " + name + "?");
        title.setTextColor(Color.rgb(20, 20, 20));
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        TextView details = new TextView(this);
        details.setText("Paused. No app content was read or captured. Tap a choice, or look left for Use / right for Keep paused and hold and release either eye twice.");
        details.setTextColor(Color.rgb(55, 55, 55));
        details.setTextSize(14);
        details.setGravity(Gravity.CENTER);
        details.setPadding(0, dp(8), 0, dp(12));
        Button accept = new Button(this);
        accept.setText("approve".equals(armedId) ? "Confirm use" : "approve".equals(lookingId) ? "● Use here" : "Use here");
        accept.setOnClickListener(v -> approvePendingTarget());
        Button decline = new Button(this);
        decline.setText("decline".equals(armedId) ? "Confirm pause" : "decline".equals(lookingId) ? "● Keep paused" : "Keep paused");
        decline.setOnClickListener(v -> declinePendingTarget());
        promptView.addView(title);
        promptView.addView(details);
        LinearLayout choices = new LinearLayout(this);
        choices.setOrientation(LinearLayout.HORIZONTAL);
        choices.addView(accept, new LinearLayout.LayoutParams(0, -2, 1));
        choices.addView(decline, new LinearLayout.LayoutParams(0, -2, 1));
        promptView.addView(choices);
        promptParams = new WindowManager.LayoutParams(
                Math.min(dp(360), Math.max(dp(240), screenSize().x - dp(32))),
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayWindowType(), WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL |
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN |
                        WindowManager.LayoutParams.FLAG_DIM_BEHIND,
                android.graphics.PixelFormat.TRANSLUCENT);
        promptParams.gravity = Gravity.CENTER;
        promptParams.dimAmount = 0.28f;
        try { windowManager.addView(promptView, promptParams); } catch (RuntimeException ignored) { promptView = null; }
    }

    private void onTileTap(Tile tile) {
        if (paused || !targetVerified || !EyeNavAccessibilityService.isConnected() ||
                !targetPackage.equals(EyeNavAccessibilityService.getForegroundPackage())) {
            pauseForUnverifiedTarget();
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (touchConfirmation.confirm(tile.id, now)) {
            armedId = null;
            renderTiles();
            runSelectedTile(tile);
        } else {
            armedId = tile.id;
            lookingId = tile.id;
            statusMessage = "Selected " + tile.label + ". Tap the same tile again within 8 seconds to run it.";
            renderAll();
        }
    }

    private void runSelectedTile(Tile tile) {
        String id = tile.id.toLowerCase();
        if ("controls".equals(id)) { setChoiceMode(true); return; }
        if ("close".equals(id)) { setChoiceMode(false); return; }
        if ("head".equals(id)) {
            EyeNavControls.setHeadMotionEnabled(this, !EyeNavControls.headMotionEnabled(this));
            statusMessage = headLabel() + ". No navigation was sent.";
            renderStatus();
            return;
        }
        if ("stop".equals(id)) { stopSession(); return; }
        if ("pause".equals(id)) {
            EyeNavAccessibilityService.clearNodeSnapshot();
            paused = true;
            statusMessage = "Session paused by the user.";
            tiles.clear();
            EyeNavGazeService.stop(this);
            renderAll();
            updateNotification();
            EyeNavOverlayPlugin.emit("sessionPaused", new JSObject());
            return;
        }
        String action = "up".equals(id) ? "scroll_up" : "down".equals(id) ? "scroll_down" : id;
        if ("scroll_up".equals(action) || "scroll_down".equals(action) || "back".equals(action)) {
            boolean accepted = EyeNavAccessibilityService.performSelectedAction(action, targetPackage);
            if (!accepted) {
                pauseForUnverifiedTarget();
                return;
            }
            statusMessage = tile.label + " sent to " + safeLabel(targetLabel) + ".";
            if ("back".equals(action)) setChoiceMode(false);
            else renderStatus();
        } else {
            JSObject data = new JSObject();
            data.put("id", tile.id);
            data.put("label", tile.label);
            data.put("targetPackage", targetPackage);
            EyeNavOverlayPlugin.emit("select", data);
            statusMessage = "Choice sent to Wink Wink, Nudge Nudge; no action was sent to the target app.";
            renderStatus();
        }
    }

    private void setChoiceMode(boolean next) {
        choosing = next;
        lookingId = null; armedId = null; touchConfirmation.clear();
        tiles = next ? choiceControls() : browsingControls();
        statusMessage = next ? "Controls open. Scrolling is paused until Close." :
                BROWSING_STATUS;
        renderAll();
        JSObject data = new JSObject();
        data.put("mode", next ? "choices" : "browsing");
        data.put("packageName", targetPackage);
        EyeNavOverlayPlugin.emit("modeChanged", data);
    }

    private void onForegroundPackage(String packageName) {
        if (!active) return;
        if (packageName == null || packageName.isEmpty()) {
            pauseForUnverifiedTarget();
            return;
        }
        if (!packageName.equals(EyeNavAccessibilityService.getForegroundPackage())) return;
        if (declinedPackage != null) {
            if (declinedPackage.equals(packageName)) return;
            declinedPackage = null;
        }
        if (packageName.equals(getPackageName())) {
            onOwnAppForeground();
            return;
        }
        if (targetPackage == null) {
            if (launchPackage != null && launchPackage.equals(packageName)) {
                targetPackage = packageName;
                targetLabel = resolveAppLabel(packageName);
                targetVerified = false;
                paused = true;
                statusMessage = WAITING_STATUS;
                renderAll();
                updateNotification();
            } else {
                showTargetChange(null, packageName);
            }
            return;
        }
        if (targetPackage.equals(packageName)) {
            // Returning to an approved app never resumes a paused session by itself.
            if (!paused && targetVerified) return;
            if (pendingTargetPackage == null) return;
        }
        if (pendingTargetPackage != null && pendingTargetPackage.equals(packageName)) return;
        showTargetChange(targetPackage, packageName);
    }

    /**
     * The app itself came to the front. There is nothing to approve here, so never show the
     * app-switch prompt for it (it would block the app's own buttons). Drop any approval or
     * pending prompt, stay paused, and wait for the user to switch to another app.
     */
    private void onOwnAppForeground() {
        String own = getPackageName();
        boolean hadSession = targetVerified || pendingTargetPackage != null;
        if (!hadSession && paused && own.equals(targetPackage) && tiles.isEmpty() && !choosing &&
                WAITING_STATUS.equals(statusMessage)) return;
        EyeNavAccessibilityService.clearNodeSnapshot();
        paused = true;
        targetVerified = false;
        updatesAllowed = false;
        targetPackage = own;
        targetLabel = resolveAppLabel(own);
        pendingTargetPackage = null;
        pendingTargetLabel = null;
        tiles.clear();
        lookingId = null;
        armedId = null;
        touchConfirmation.clear();
        choosing = false;
        lastScrollAt = -1;
        statusMessage = WAITING_STATUS;
        renderAll();
        updateNotification();
        if (hadSession) {
            JSObject data = new JSObject();
            data.put("appName", PRODUCT_NAME);
            data.put("paused", true);
            data.put("staleActionsDiscarded", true);
            EyeNavOverlayPlugin.emit("targetChanged", data);
        }
    }

    private void showTargetChange(String fromPackage, String toPackage) {
        EyeNavAccessibilityService.clearNodeSnapshot();
        paused = true;
        targetVerified = false;
        updatesAllowed = false;
        pendingTargetPackage = toPackage;
        pendingTargetLabel = resolveAppLabel(toPackage);
        tiles.clear();
        lookingId = null;
        armedId = null;
        touchConfirmation.clear();
        choosing = false;
        lastScrollAt = -1;
        statusMessage = "Paused after app switch. Review the prompt before continuing.";
        renderAll();
        updateNotification();
        JSObject data = new JSObject();
        if (fromPackage != null) data.put("fromPackage", fromPackage);
        data.put("toPackage", toPackage);
        data.put("appName", safeLabel(pendingTargetLabel));
        data.put("paused", true);
        data.put("staleActionsDiscarded", true);
        EyeNavOverlayPlugin.emit("targetChanged", data);
    }

    private void approvePendingTarget() {
        EyeNavAccessibilityService.clearNodeSnapshot();
        if (pendingTargetPackage == null || !EyeNavAccessibilityService.isConnected()) {
            pauseForUnverifiedTarget();
            return;
        }
        String current = EyeNavAccessibilityService.getForegroundPackage();
        if (current == null || !pendingTargetPackage.equals(current)) {
            if (current == null) pauseForUnverifiedTarget();
            else showTargetChange(targetPackage, current);
            return;
        }
        targetPackage = pendingTargetPackage;
        targetLabel = pendingTargetLabel;
        declinedPackage = null;
        pendingTargetPackage = null;
        pendingTargetLabel = null;
        targetVerified = true;
        paused = false;
        updatesAllowed = false; // Old WebView state is never accepted for a newly approved app.
        lookingId = null;
        armedId = null;
        touchConfirmation.clear();
        choosing = false;
        lastScrollAt = -1;
        statusMessage = BROWSING_STATUS;
        tiles = browsingControls();
        removePrompt();
        renderAll();
        updateNotification();
        JSObject data = new JSObject();
        data.put("packageName", targetPackage);
        data.put("appName", safeLabel(targetLabel));
        data.put("freshTaskRequired", true);
        data.put("mode", "browsing");
        EyeNavOverlayPlugin.emit("targetApproved", data);
    }

    private void declinePendingTarget() {
        EyeNavAccessibilityService.clearNodeSnapshot();
        if (pendingTargetPackage == null) return;
        String declinedPackage = pendingTargetPackage;
        String declinedLabel = pendingTargetLabel;
        this.declinedPackage = declinedPackage;
        pendingTargetPackage = null;
        pendingTargetLabel = null;
        paused = true;
        targetVerified = false;
        tiles.clear();
        EyeNavGazeService.stop(this);
        lookingId = null;
        armedId = null;
        touchConfirmation.clear();
        statusMessage = "Session remains paused. Stop Wink Wink, Nudge Nudge or return to Wink Wink, Nudge Nudge and start a new session.";
        renderAll();
        updateNotification();
        JSObject data = new JSObject();
        data.put("packageName", declinedPackage);
        data.put("appName", safeLabel(declinedLabel));
        data.put("paused", true);
        EyeNavOverlayPlugin.emit("targetDeclined", data);
    }

    private void pauseForUnverifiedTarget() { pauseForUnverifiedTarget(true); }

    private void pauseForUnverifiedTarget(boolean report) {
        EyeNavAccessibilityService.clearNodeSnapshot();
        if (!active) return;
        if (report) EyeNavGazeService.stop(this);
        paused = true;
        targetVerified = false;
        updatesAllowed = false;
        tiles.clear();
        lookingId = null;
        armedId = null;
        touchConfirmation.clear();
        pendingTargetPackage = null;
        pendingTargetLabel = null;
        statusMessage = "Foreground app cannot be verified. Wink Wink, Nudge Nudge is paused and will not send actions.";
        renderAll();
        updateNotification();
        if (report) {
            JSObject data = new JSObject();
            data.put("reason", "Foreground app could not be verified. The session is paused.");
            EyeNavOverlayPlugin.emit("targetUnverified", data);
        }
    }

    private void stopSession() {
        active = false;
        EyeNavAccessibilityService.clearNodeSnapshot();
        EyeNavGazeService.stop(this);
        removeTileWindows();
        removePrompt();
        if (statusView != null) {
            try { windowManager.removeView(statusView); } catch (RuntimeException ignored) {}
            statusView = null;
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
        EyeNavOverlayPlugin.emit("dismiss", new JSObject());
    }

    private void removeTileWindows() {
        if (windowManager == null) return;
        for (TileWindow window : tileWindows) {
            try { windowManager.removeViewImmediate(window.view); } catch (RuntimeException ignored) {}
        }
        tileWindows.clear();
        for (View frame : quadrantFrames) {
            try { windowManager.removeViewImmediate(frame); } catch (RuntimeException ignored) {}
        }
        quadrantFrames.clear();
    }

    private void removePrompt() {
        if (promptView != null && windowManager != null) {
            try { windowManager.removeViewImmediate(promptView); } catch (RuntimeException ignored) {}
        }
        promptView = null;
        promptParams = null;
    }

    private String resolveAppLabel(String packageName) {
        if (packageName == null || packageName.isEmpty()) return "Unknown app";
        try {
            return getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(packageName, 0)).toString();
        } catch (Exception ignored) {
            return packageName;
        }
    }

    private static String safeLabel(String value) { return value == null || value.isEmpty() ? "unknown app" : value; }

    private Point screenSize() {
        Point result = new Point();
        if (windowManager != null) {
            Display display = windowManager.getDefaultDisplay();
            if (display != null) display.getRealSize(result);
        }
        if (result.x <= 0 || result.y <= 0) {
            result.x = getResources().getDisplayMetrics().widthPixels;
            result.y = getResources().getDisplayMetrics().heightPixels;
        }
        return result;
    }

    private int overlayWindowType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private GradientDrawable pillBackground(int color, int stroke) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(color);
        bg.setCornerRadius(dp(18));
        bg.setStroke(dp(1), stroke);
        return bg;
    }

    private static List<Tile> parseTiles(String json) {
        if (json == null || json.isEmpty()) return new ArrayList<>();
        try { return parseTiles(new JSONArray(json)); } catch (Exception ignored) { return new ArrayList<>(); }
    }

    private static List<Tile> parseTiles(JSONArray values) {
        List<Tile> parsed = new ArrayList<>();
        if (values == null) return parsed;
        for (int i = 0; i < Math.min(values.length(), 4); i++) {
            JSONObject item = values.optJSONObject(i);
            if (item == null) continue;
            String id = item.optString("id", "").trim();
            String label = item.optString("label", "").trim();
            if (id.isEmpty() || label.isEmpty()) continue;
            parsed.add(new Tile(id.substring(0, Math.min(id.length(), 80)), label.substring(0, Math.min(label.length(), 120))));
        }
        return parsed;
    }

    /** Four browsing controls over any approved app, drawn as a cross (see CrossLayout). */
    private static List<Tile> browsingControls() {
        List<Tile> controls = new ArrayList<>();
        controls.add(new Tile("up", "Scroll up"));
        controls.add(new Tile("back", "Back"));
        controls.add(new Tile("down", "Scroll down"));
        controls.add(new Tile("controls", "Controls"));
        return controls;
    }

    private static List<Tile> choiceControls() {
        List<Tile> controls = new ArrayList<>();
        controls.add(new Tile("back", "Back"));
        controls.add(new Tile("head", "Head motion"));
        controls.add(new Tile("pause", "Pause"));
        controls.add(new Tile("close", "Close controls"));
        return controls;
    }

    private boolean containsTile(String id) {
        if (id == null) return false;
        for (Tile tile : tiles) if (tile.id.equals(id)) return true;
        return false;
    }

    @Override public void onDestroy() {
        active = false;
        EyeNavAccessibilityService.clearNodeSnapshot();
        removeTileWindows();
        removePrompt();
        if (statusView != null && windowManager != null) {
            try { windowManager.removeView(statusView); } catch (RuntimeException ignored) {}
            statusView = null;
        }
        if (instance == this) instance = null;
        super.onDestroy();
    }
}
