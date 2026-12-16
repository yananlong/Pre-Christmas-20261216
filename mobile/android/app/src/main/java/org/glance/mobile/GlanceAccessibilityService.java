package org.glance.mobile;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Point;
import android.view.Display;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;

/**
 * Optional, user-enabled bridge for verifying the foreground package and sending
 * gestures that the user explicitly selects. It never reads a view tree or takes
 * a screenshot.
 */
public final class GlanceAccessibilityService extends AccessibilityService {
    private static volatile GlanceAccessibilityService instance;
    private static volatile String foregroundPackage;

    public static boolean isConnected() { return instance != null; }
    public static String getForegroundPackage() { return foregroundPackage; }

    @Override protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        GlanceOverlayService.onAccessibilityConnected(foregroundPackage);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence packageName = event.getPackageName();
        if (packageName == null || packageName.length() == 0) {
            foregroundPackage = null;
            GlanceOverlayService.onForegroundUnverified();
            return;
        }
        // Our own overlay windows can generate events while a different app is
        // visible. They are not evidence that Glance's activity is foreground.
        if (getPackageName().contentEquals(packageName) && !MainActivity.foreground) return;
        foregroundPackage = packageName.toString();
        GlanceOverlayService.onForegroundPackageChanged(foregroundPackage);
    }

    @Override public void onInterrupt() {
        foregroundPackage = null;
        GlanceOverlayService.onForegroundUnverified();
    }

    @Override public boolean onUnbind(android.content.Intent intent) {
        foregroundPackage = null;
        if (instance == this) instance = null;
        GlanceOverlayService.onAccessibilityDisconnected();
        return super.onUnbind(intent);
    }

    @Override public void onDestroy() {
        foregroundPackage = null;
        if (instance == this) instance = null;
        GlanceOverlayService.onAccessibilityDisconnected();
        super.onDestroy();
    }

    /** Send only an explicitly selected, coarse gesture to the still-approved app. */
    public static boolean performSelectedAction(String action, String expectedPackage) {
        GlanceAccessibilityService service = instance;
        if (service == null || expectedPackage == null || !expectedPackage.equals(foregroundPackage) ||
                !GlanceOverlayService.isApprovedTarget(expectedPackage)) return false;
        if ("back".equals(action)) return service.performGlobalAction(GLOBAL_ACTION_BACK);
        WindowManager windowManager = (WindowManager) service.getSystemService(WINDOW_SERVICE);
        if (windowManager == null) return false;
        Display display = windowManager.getDefaultDisplay();
        if (display == null) return false;
        Point size = new Point();
        display.getRealSize(size);
        int width = Math.max(1, size.x), height = Math.max(1, size.y);
        float startX, startY, endX, endY;
        if ("scroll_up".equals(action) || "up".equals(action)) {
            startX = endX = width * 0.5f;
            startY = height * 0.34f;
            endY = height * 0.68f;
        } else if ("scroll_down".equals(action) || "down".equals(action)) {
            startX = endX = width * 0.5f;
            startY = height * 0.68f;
            endY = height * 0.34f;
        } else {
            return false;
        }
        Path path = new Path();
        path.moveTo(startX, startY);
        path.lineTo(endX, endY);
        GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(
                path, 0, 320);
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        GlanceOverlayService.setGestureInProgress(true, expectedPackage);
        boolean dispatched = service.dispatchGesture(gesture, new AccessibilityService.GestureResultCallback() {
            @Override public void onCompleted(GestureDescription completedGesture) {
                GlanceOverlayService.setGestureInProgress(false, expectedPackage);
            }
            @Override public void onCancelled(GestureDescription cancelledGesture) {
                GlanceOverlayService.setGestureInProgress(false, expectedPackage);
            }
        }, null);
        if (!dispatched) GlanceOverlayService.setGestureInProgress(false, expectedPackage);
        return dispatched;
    }
}
