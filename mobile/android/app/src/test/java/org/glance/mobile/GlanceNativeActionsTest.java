package org.glance.mobile;

import static org.junit.Assert.*;

import org.junit.Test;

public class GlanceNativeActionsTest {
    private static final String APP = "com.instagram.android";

    @Test public void gateRequiresConnectionApprovalAndMatchingForeground() {
        assertNull(GlanceNativeActions.gate(true, "a", "a", null));
        assertNull(GlanceNativeActions.gate(true, "a", "a", "a"));
        assertEquals(GlanceNativeActions.Reason.ACCESSIBILITY_DISCONNECTED, GlanceNativeActions.gate(false, "a", "a", "a"));
        assertEquals(GlanceNativeActions.Reason.NOT_APPROVED, GlanceNativeActions.gate(true, null, "a", "a"));
        assertEquals(GlanceNativeActions.Reason.NOT_APPROVED, GlanceNativeActions.gate(true, "", "a", "a"));
        assertEquals(GlanceNativeActions.Reason.FOREGROUND_MISMATCH, GlanceNativeActions.gate(true, "a", "b", "a"));
        assertEquals(GlanceNativeActions.Reason.FOREGROUND_MISMATCH, GlanceNativeActions.gate(true, "a", null, null));
        assertEquals(GlanceNativeActions.Reason.FOREGROUND_MISMATCH, GlanceNativeActions.gate(true, "a", "a", "b"));
    }

    @Test public void nodeGateAlsoNeedsAllowListedPackageAndMatchingWindowRoot() {
        assertNull(GlanceNativeActions.nodeGate(true, APP, APP, null, APP));
        assertEquals(GlanceNativeActions.Reason.PACKAGE_NOT_ALLOWED,
                GlanceNativeActions.nodeGate(true, "com.example.bank", "com.example.bank", null, "com.example.bank"));
        assertEquals(GlanceNativeActions.Reason.NO_WINDOW, GlanceNativeActions.nodeGate(true, APP, APP, null, null));
        assertEquals(GlanceNativeActions.Reason.FOREGROUND_MISMATCH,
                GlanceNativeActions.nodeGate(true, APP, APP, null, "com.android.systemui"));
        assertEquals(GlanceNativeActions.Reason.NOT_APPROVED, GlanceNativeActions.nodeGate(true, null, APP, null, APP));
    }

    @Test public void nodeIdsMustBeCurrentAndInRange() {
        long t = 1000L;
        GlanceNativeActions.Lookup ok = GlanceNativeActions.resolveNode("s7n3", true, 7, t, t + 5, 10);
        assertEquals(GlanceNativeActions.Reason.NONE, ok.reason);
        assertEquals(3, ok.index);
        assertEquals(GlanceNativeActions.Reason.SNAPSHOT_STALE,
                GlanceNativeActions.resolveNode("s6n3", true, 7, t, t, 10).reason);
        assertEquals(GlanceNativeActions.Reason.NODE_NOT_FOUND,
                GlanceNativeActions.resolveNode("s7n10", true, 7, t, t, 10).reason);
        assertEquals(GlanceNativeActions.Reason.NO_SNAPSHOT,
                GlanceNativeActions.resolveNode("s7n1", false, 0, 0, t, 0).reason);
        for (String bad : new String[] {null, "", "n3", "s7", "s7n-1", "s7n3 ", "x7n3", "s99999999999999n1"}) {
            assertEquals(bad, GlanceNativeActions.Reason.INVALID_REQUEST,
                    GlanceNativeActions.resolveNode(bad, true, 7, t, t, 10).reason);
        }
    }

    @Test public void snapshotsExpireAndClockGoingBackwardsFailsClosed() {
        long t = 10_000L;
        assertEquals(GlanceNativeActions.Reason.NONE,
                GlanceNativeActions.resolveNode("s1n0", true, 1, t, t + GlanceNativeActions.SNAPSHOT_MAX_AGE_MS, 1).reason);
        assertEquals(GlanceNativeActions.Reason.SNAPSHOT_STALE,
                GlanceNativeActions.resolveNode("s1n0", true, 1, t, t + GlanceNativeActions.SNAPSHOT_MAX_AGE_MS + 1, 1).reason);
        assertEquals(GlanceNativeActions.Reason.SNAPSHOT_STALE,
                GlanceNativeActions.resolveNode("s1n0", true, 1, t, t - 1, 1).reason);
    }

    @Test public void wireValuesAndDirectionsAreStrict() {
        assertEquals(GlanceNativeActions.Effect.CLICK, GlanceNativeActions.Effect.fromWireValue("click"));
        assertNull(GlanceNativeActions.Effect.fromWireValue("CLICK"));
        assertNull(GlanceNativeActions.Effect.fromWireValue("long_click"));
        assertNull(GlanceNativeActions.Effect.fromWireValue("set_text"));
        assertEquals(GlanceNativeActions.Effect.SCROLL_UP, GlanceNativeActions.Effect.fromScrollDirection("up"));
        assertEquals(GlanceNativeActions.Effect.SCROLL_DOWN, GlanceNativeActions.Effect.fromScrollDirection("down"));
        assertNull(GlanceNativeActions.Effect.fromScrollDirection("left"));
        assertTrue(GlanceNativeActions.Effect.SCROLL_FORWARD.isNodeEffect());
        assertFalse(GlanceNativeActions.Effect.BACK.isNodeEffect());
    }

    @Test public void nodeEffectsNeedMatchingCapabilityAndAnEnabledNode() {
        GlanceNodePolicy.Node button = node("Like", true, false, true, false);
        GlanceNodePolicy.Node list = node("", false, true, true, false);
        GlanceNodePolicy.Node disabled = node("Like", true, false, false, false);
        assertTrue(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.CLICK, button));
        assertFalse(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.SCROLL_FORWARD, button));
        assertTrue(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.SCROLL_BACKWARD, list));
        assertFalse(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.CLICK, list));
        assertFalse(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.CLICK, disabled));
        assertFalse(GlanceNativeActions.nodeSupports(GlanceNativeActions.Effect.BACK, button));
        assertFalse(GlanceNativeActions.nodeSupports(null, button));
    }

    @Test public void reasonsMapToCallerVisibleStatuses() {
        assertEquals(GlanceNativeActions.Status.OK, GlanceNativeActions.statusFor(null));
        assertEquals(GlanceNativeActions.Status.BLOCKED, GlanceNativeActions.statusFor(GlanceNativeActions.Reason.NOT_APPROVED));
        assertEquals(GlanceNativeActions.Status.STALE, GlanceNativeActions.statusFor(GlanceNativeActions.Reason.NODE_CHANGED));
        assertEquals(GlanceNativeActions.Status.UNSUPPORTED, GlanceNativeActions.statusFor(GlanceNativeActions.Reason.ACTION_NOT_SUPPORTED));
        assertEquals(GlanceNativeActions.Status.ERROR, GlanceNativeActions.statusFor(GlanceNativeActions.Reason.DISPATCH_FAILED));
        assertEquals("not_approved", GlanceNativeActions.Reason.NOT_APPROVED.wireValue());
    }

    private static GlanceNodePolicy.Node node(String text, boolean clickable, boolean scrollable,
                                              boolean enabled, boolean editable) {
        return new GlanceNodePolicy.Node("", "Button", text, "", "", 0, 0, 10, 10,
                clickable, scrollable, editable, false, true, enabled);
    }
}
