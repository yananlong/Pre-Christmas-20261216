package org.glance.mobile;

import android.content.Context;
import com.getcapacitor.JSObject;

/** The switch changes focus assistance only; it never dispatches a gesture. */
final class GlanceControls {
    private static final String PREFS = "glance_controls";
    private static final String HEAD_MOTION = "head_motion";

    static boolean headMotionEnabled(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(HEAD_MOTION, false);
    }

    static void setHeadMotionEnabled(Context context, boolean enabled) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(HEAD_MOTION, enabled).apply();
        GlanceOverlayService.onHeadMotionChanged();
        JSObject data = new JSObject();
        data.put("enabled", enabled);
        GlanceOverlayPlugin.emit("headMotionChanged", data);
    }
}
