package org.eyenav.mobile;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Point;
import android.graphics.Rect;
import android.os.SystemClock;
import android.view.Display;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Optional, user-enabled bridge for verifying the foreground package, sending the gestures the
 * user explicitly selects, and giving a workflow a coarse, allow-listed view of the approved
 * foreground app. It subscribes only to window-state events. The view tree is read on demand,
 * only for an allow-listed package the user approved in an active overlay session, and the
 * held node references are dropped on any app switch, pause or stop. It never takes a screenshot,
 * never reads password fields and never exposes the text of editable fields.
 */
public final class EyeNavAccessibilityService extends AccessibilityService {
    private static volatile EyeNavAccessibilityService instance;
    private static volatile String foregroundPackage;
    private static final Object SNAPSHOT_LOCK = new Object();
    private static long snapshotGeneration;
    private static Held held;
    private Set<String> imePackages;
    private long imePackagesAtMs;

    /** Nodes exposed by the latest snapshot, with the live references needed to act on them. */
    private static final class Held {
        final long generation;
        final String packageName;
        final long takenAtMs;
        final List<EyeNavNodePolicy.Node> nodes;
        final List<AccessibilityNodeInfo> infos;

        Held(long generation, String packageName, long takenAtMs, List<EyeNavNodePolicy.Node> nodes,
             List<AccessibilityNodeInfo> infos) {
            this.generation = generation;
            this.packageName = packageName;
            this.takenAtMs = takenAtMs;
            this.nodes = nodes;
            this.infos = infos;
        }
    }

    public static boolean isConnected() { return instance != null; }
    public static String getForegroundPackage() { return foregroundPackage; }

    @Override protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        EyeNavOverlayService.onAccessibilityConnected(foregroundPackage);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence packageName = event.getPackageName();
        if (packageName == null || packageName.length() == 0) {
            foregroundPackage = null;
            clearNodeSnapshot();
            EyeNavOverlayService.onForegroundUnverified();
            return;
        }
        // Our own overlay windows can generate events while a different app is
        // visible. They are not evidence that the app's activity is foreground.
        if (getPackageName().contentEquals(packageName) && !MainActivity.foreground) return;
        String next = packageName.toString();
        // A keyboard window opens over the real foreground app while typing. It is not an app
        // switch, so leave the foreground package (and any approval) untouched.
        if (ForegroundEventFilter.isKeyboardEvent(next, enabledKeyboardPackages())) return;
        if (!next.equals(foregroundPackage)) clearNodeSnapshot();
        foregroundPackage = next;
        EyeNavOverlayService.onForegroundPackageChanged(foregroundPackage);
    }

    /** Packages of enabled input methods, recomputed at most every 30 s; never null. */
    private Set<String> enabledKeyboardPackages() {
        long now = SystemClock.elapsedRealtime();
        Set<String> cached = imePackages;
        if (!ForegroundEventFilter.imeCacheStale(cached, imePackagesAtMs, now)) return cached;
        Set<String> next = new HashSet<>();
        try {
            InputMethodManager manager = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            List<InputMethodInfo> methods = manager == null ? null : manager.getEnabledInputMethodList();
            if (methods != null) {
                for (InputMethodInfo method : methods) {
                    if (method != null && method.getPackageName() != null) next.add(method.getPackageName());
                }
            }
        } catch (RuntimeException ignored) {
            // Keep the previous set if there is one; otherwise treat no package as a keyboard.
            if (cached != null) next = cached;
        }
        imePackages = next;
        imePackagesAtMs = now;
        return next;
    }

    @Override public void onInterrupt() {
        foregroundPackage = null;
        clearNodeSnapshot();
        EyeNavOverlayService.onForegroundUnverified();
    }

    @Override public boolean onUnbind(android.content.Intent intent) {
        foregroundPackage = null;
        clearNodeSnapshot();
        if (instance == this) instance = null;
        EyeNavOverlayService.onAccessibilityDisconnected();
        return super.onUnbind(intent);
    }

    @Override public void onDestroy() {
        foregroundPackage = null;
        clearNodeSnapshot();
        if (instance == this) instance = null;
        EyeNavOverlayService.onAccessibilityDisconnected();
        super.onDestroy();
    }

    /** Send only an explicitly selected, coarse gesture to the still-approved app. */
    public static boolean performSelectedAction(String action, String expectedPackage) {
        EyeNavAccessibilityService service = instance;
        if (service == null || expectedPackage == null || !expectedPackage.equals(foregroundPackage) ||
                !EyeNavOverlayService.isApprovedTarget(expectedPackage)) return false;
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
        EyeNavOverlayService.setGestureInProgress(true, expectedPackage);
        boolean dispatched = service.dispatchGesture(gesture, new AccessibilityService.GestureResultCallback() {
            @Override public void onCompleted(GestureDescription completedGesture) {
                EyeNavOverlayService.setGestureInProgress(false, expectedPackage);
            }
            @Override public void onCancelled(GestureDescription cancelledGesture) {
                EyeNavOverlayService.setGestureInProgress(false, expectedPackage);
            }
        }, null);
        if (!dispatched) EyeNavOverlayService.setGestureInProgress(false, expectedPackage);
        return dispatched;
    }
    /** Drop every held node reference; ids from earlier snapshots then fail as stale. */
    public static void clearNodeSnapshot() {
        synchronized (SNAPSHOT_LOCK) { discardHeld(); }
    }

    private static void discardHeld() {
        Held old = held;
        held = null;
        if (old == null) return;
        for (AccessibilityNodeInfo info : old.infos) recycleQuietly(info);
    }

    @SuppressWarnings("deprecation")
    private static void recycleQuietly(AccessibilityNodeInfo info) {
        if (info == null) return;
        try { info.recycle(); } catch (RuntimeException ignored) {}
    }

    static JSObject result(EyeNavNativeActions.Reason reason, String effect, String id) {
        JSObject out = new JSObject();
        out.put("status", EyeNavNativeActions.statusFor(reason).wireValue());
        out.put("reason", (reason == null ? EyeNavNativeActions.Reason.NONE : reason).wireValue());
        if (effect != null) out.put("effect", effect);
        if (id != null) out.put("id", id);
        return out;
    }

    private static Point screenSize(AccessibilityService service) {
        Point size = new Point();
        WindowManager windowManager = (WindowManager) service.getSystemService(WINDOW_SERVICE);
        Display display = windowManager == null ? null : windowManager.getDefaultDisplay();
        if (display != null) display.getRealSize(size);
        if (size.x <= 0 || size.y <= 0) {
            size.x = service.getResources().getDisplayMetrics().widthPixels;
            size.y = service.getResources().getDisplayMetrics().heightPixels;
        }
        return size;
    }

    private static String packageOf(AccessibilityNodeInfo node) {
        CharSequence name = node == null ? null : node.getPackageName();
        return name == null ? null : name.toString();
    }

    private static EyeNavNodePolicy.Node toRaw(AccessibilityNodeInfo node) {
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        CharSequence className = node.getClassName();
        CharSequence text = node.getText();
        CharSequence description = node.getContentDescription();
        String viewId = node.getViewIdResourceName();
        return new EyeNavNodePolicy.Node("", className == null ? "" : className.toString(),
                text == null ? "" : text.toString(), description == null ? "" : description.toString(),
                viewId == null ? "" : viewId, bounds.left, bounds.top, bounds.right, bounds.bottom,
                node.isClickable(), node.isScrollable(), node.isEditable(), node.isPassword(),
                node.isVisibleToUser(), node.isEnabled());
    }

    private static final class Walk {
        final long generation;
        final String packageName;
        final int width, height;
        final List<EyeNavNodePolicy.Node> nodes = new ArrayList<>();
        final List<AccessibilityNodeInfo> infos = new ArrayList<>();
        int visited;
        boolean truncated;

        Walk(long generation, String packageName, int width, int height) {
            this.generation = generation;
            this.packageName = packageName;
            this.width = width;
            this.height = height;
        }
    }

    /** Returns true when the node is retained in the walk; the caller recycles it otherwise. */
    private static boolean collect(AccessibilityNodeInfo node, int depth, Walk walk) {
        if (walk.visited >= EyeNavNodePolicy.MAX_VISITED || walk.nodes.size() >= EyeNavNodePolicy.MAX_NODES) {
            walk.truncated = true;
            return false;
        }
        walk.visited++;
        if (!walk.packageName.equals(packageOf(node))) return false;
        EyeNavNodePolicy.Node raw = toRaw(node);
        // Neither a password field nor an invisible view has children worth reading.
        if (raw.password || !raw.visible) return false;
        boolean kept = false;
        EyeNavNodePolicy.Node clean = EyeNavNodePolicy.sanitize(raw, walk.width, walk.height);
        if (clean != null) {
            walk.nodes.add(clean.withId(EyeNavNativeActions.nodeId(walk.generation, walk.nodes.size())));
            walk.infos.add(node);
            kept = true;
        }
        if (depth >= EyeNavNodePolicy.MAX_DEPTH) {
            if (node.getChildCount() > 0) walk.truncated = true;
            return kept;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            if (!collect(child, depth + 1, walk)) recycleQuietly(child);
        }
        return kept;
    }

    /**
     * Read a coarse, allow-listed snapshot of the approved foreground app. Must run on the main
     * thread (the overlay state it consults is main-thread owned). Always returns a result object;
     * a refusal carries a status and reason and no nodes.
     */
    public static JSObject getForegroundSnapshot(String expectedPackage) {
        synchronized (SNAPSHOT_LOCK) {
            discardHeld();
            EyeNavAccessibilityService service = instance;
            if (service == null) return result(EyeNavNativeActions.Reason.ACCESSIBILITY_DISCONNECTED, null, null);
            String approved = EyeNavOverlayService.approvedTargetPackage();
            AccessibilityNodeInfo root = service.getRootInActiveWindow();
            EyeNavNativeActions.Reason refusal = EyeNavNativeActions.nodeGate(true, approved,
                    foregroundPackage, expectedPackage, packageOf(root));
            if (refusal != null) {
                recycleQuietly(root);
                return result(refusal, null, null);
            }
            Point screen = screenSize(service);
            Walk walk = new Walk(++snapshotGeneration, approved, screen.x, screen.y);
            if (!collect(root, 0, walk)) recycleQuietly(root);
            // The foreground or approval may have changed while the tree was read.
            if (!approved.equals(foregroundPackage) || !approved.equals(EyeNavOverlayService.approvedTargetPackage())) {
                for (AccessibilityNodeInfo info : walk.infos) recycleQuietly(info);
                return result(EyeNavNativeActions.Reason.FOREGROUND_MISMATCH, null, null);
            }
            long now = SystemClock.elapsedRealtime();
            held = new Held(walk.generation, approved, now, walk.nodes, walk.infos);

            JSObject out = result(EyeNavNativeActions.Reason.NONE, null, null);
            out.put("packageName", approved);
            out.put("snapshotId", "s" + walk.generation);
            out.put("takenAt", now);
            out.put("maxAgeMs", EyeNavNativeActions.SNAPSHOT_MAX_AGE_MS);
            out.put("truncated", walk.truncated);
            JSObject size = new JSObject();
            size.put("width", screen.x);
            size.put("height", screen.y);
            out.put("screen", size);
            JSArray nodes = new JSArray();
            for (EyeNavNodePolicy.Node node : walk.nodes) {
                JSObject item = new JSObject();
                item.put("id", node.id);
                item.put("role", node.className);
                item.put("text", node.text);
                item.put("description", node.description);
                item.put("viewId", node.viewId);
                JSObject box = new JSObject();
                box.put("left", node.left);
                box.put("top", node.top);
                box.put("right", node.right);
                box.put("bottom", node.bottom);
                item.put("bounds", box);
                item.put("clickable", node.clickable);
                item.put("scrollable", node.scrollable);
                item.put("editable", node.editable);
                item.put("enabled", node.enabled);
                nodes.put(item);
            }
            out.put("nodes", nodes);
            return out;
        }
    }

    /**
     * Click or scroll one node from the latest snapshot. The node must still look the same as when
     * it was read, and the snapshot is discarded afterwards because the screen has likely changed.
     */
    public static JSObject performNodeAction(String id, String actionValue, String expectedPackage) {
        EyeNavNativeActions.Effect effect = EyeNavNativeActions.Effect.fromWireValue(actionValue);
        if (effect == null || !effect.isNodeEffect()) {
            return result(EyeNavNativeActions.Reason.INVALID_REQUEST, actionValue, id);
        }
        synchronized (SNAPSHOT_LOCK) {
            EyeNavAccessibilityService service = instance;
            if (service == null) return result(EyeNavNativeActions.Reason.ACCESSIBILITY_DISCONNECTED, effect.wireValue, id);
            String approved = EyeNavOverlayService.approvedTargetPackage();
            AccessibilityNodeInfo root = service.getRootInActiveWindow();
            EyeNavNativeActions.Reason refusal = EyeNavNativeActions.nodeGate(true, approved,
                    foregroundPackage, expectedPackage, packageOf(root));
            recycleQuietly(root);
            if (refusal != null) return result(refusal, effect.wireValue, id);

            Held snapshot = held;
            if (snapshot != null && !approved.equals(snapshot.packageName)) {
                discardHeld();
                snapshot = null;
            }
            EyeNavNativeActions.Lookup lookup = EyeNavNativeActions.resolveNode(id, snapshot != null,
                    snapshot == null ? 0L : snapshot.generation, snapshot == null ? 0L : snapshot.takenAtMs,
                    SystemClock.elapsedRealtime(), snapshot == null ? 0 : snapshot.nodes.size());
            if (lookup.reason != EyeNavNativeActions.Reason.NONE) {
                if (lookup.reason == EyeNavNativeActions.Reason.SNAPSHOT_STALE) discardHeld();
                return result(lookup.reason, effect.wireValue, id);
            }
            EyeNavNodePolicy.Node expected = snapshot.nodes.get(lookup.index);
            AccessibilityNodeInfo info = snapshot.infos.get(lookup.index);
            if (!EyeNavNativeActions.nodeSupports(effect, expected)) {
                return result(EyeNavNativeActions.Reason.ACTION_NOT_SUPPORTED, effect.wireValue, id);
            }
            if (!info.refresh() || !approved.equals(packageOf(info))) {
                discardHeld();
                return result(EyeNavNativeActions.Reason.NODE_NOT_FOUND, effect.wireValue, id);
            }
            Point screen = screenSize(service);
            EyeNavNodePolicy.Node current = EyeNavNodePolicy.sanitize(toRaw(info), screen.x, screen.y);
            if (current == null || !expected.sameView(current)) {
                discardHeld();
                return result(EyeNavNativeActions.Reason.NODE_CHANGED, effect.wireValue, id);
            }
            int action = effect == EyeNavNativeActions.Effect.CLICK ? AccessibilityNodeInfo.ACTION_CLICK
                    : effect == EyeNavNativeActions.Effect.SCROLL_FORWARD ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                    : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
            boolean performed;
            try { performed = info.performAction(action); } catch (RuntimeException error) { performed = false; }
            discardHeld();
            return result(performed ? EyeNavNativeActions.Reason.NONE : EyeNavNativeActions.Reason.DISPATCH_FAILED,
                    effect.wireValue, id);
        }
    }

    /** Global Back or a coarse scroll gesture, gated the same way as the overlay's own controls. */
    public static JSObject performCoarseAction(EyeNavNativeActions.Effect effect, String expectedPackage) {
        if (effect == null || effect.isNodeEffect()) return result(EyeNavNativeActions.Reason.INVALID_REQUEST, null, null);
        String approved = EyeNavOverlayService.approvedTargetPackage();
        EyeNavNativeActions.Reason refusal = EyeNavNativeActions.gate(isConnected(), approved,
                foregroundPackage, expectedPackage);
        if (refusal != null) return result(refusal, effect.wireValue, null);
        boolean sent = performSelectedAction(effect.wireValue, approved);
        if (sent) clearNodeSnapshot(); // The screen has changed; node ids from before are stale.
        return result(sent ? EyeNavNativeActions.Reason.NONE : EyeNavNativeActions.Reason.DISPATCH_FAILED,
                effect.wireValue, null);
    }
}
