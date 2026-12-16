package org.eyenav.mobile;

import static org.junit.Assert.*;

import org.junit.Test;

public class EyeNavNativeActionsTest {
    private static final String APP = "com.instagram.android";

    @Test public void gateRequiresConnectionApprovalAndMatchingForeground() {
        assertNull(EyeNavNativeActions.gate(true, "a", "a", null));
        assertNull(EyeNavNativeActions.gate(true, "a", "a", "a"));
        assertEquals(EyeNavNativeActions.Reason.ACCESSIBILITY_DISCONNECTED, EyeNavNativeActions.gate(false, "a", "a", "a"));
        assertEquals(EyeNavNativeActions.Reason.NOT_APPROVED, EyeNavNativeActions.gate(true, null, "a", "a"));
        assertEquals(EyeNavNativeActions.Reason.NOT_APPROVED, EyeNavNativeActions.gate(true, "", "a", "a"));
        assertEquals(EyeNavNativeActions.Reason.FOREGROUND_MISMATCH, EyeNavNativeActions.gate(true, "a", "b", "a"));
        assertEquals(EyeNavNativeActions.Reason.FOREGROUND_MISMATCH, EyeNavNativeActions.gate(true, "a", null, null));
        assertEquals(EyeNavNativeActions.Reason.FOREGROUND_MISMATCH, EyeNavNativeActions.gate(true, "a", "a", "b"));
    }

    @Test public void nodeGateAlsoNeedsAllowListedPackageAndMatchingWindowRoot() {
        assertNull(EyeNavNativeActions.nodeGate(true, APP, APP, null, APP));
        assertEquals(EyeNavNativeActions.Reason.PACKAGE_NOT_ALLOWED,
                EyeNavNativeActions.nodeGate(true, "com.example.bank", "com.example.bank", null, "com.example.bank"));
        assertEquals(EyeNavNativeActions.Reason.NO_WINDOW, EyeNavNativeActions.nodeGate(true, APP, APP, null, null));
        assertEquals(EyeNavNativeActions.Reason.FOREGROUND_MISMATCH,
                EyeNavNativeActions.nodeGate(true, APP, APP, null, "com.android.systemui"));
        assertEquals(EyeNavNativeActions.Reason.NOT_APPROVED, EyeNavNativeActions.nodeGate(true, null, APP, null, APP));
    }

    @Test public void nodeIdsMustBeCurrentAndInRange() {
        long t = 1000L;
        EyeNavNativeActions.Lookup ok = EyeNavNativeActions.resolveNode("s7n3", true, 7, t, t + 5, 10);
        assertEquals(EyeNavNativeActions.Reason.NONE, ok.reason);
        assertEquals(3, ok.index);
        assertEquals(EyeNavNativeActions.Reason.SNAPSHOT_STALE,
                EyeNavNativeActions.resolveNode("s6n3", true, 7, t, t, 10).reason);
        assertEquals(EyeNavNativeActions.Reason.NODE_NOT_FOUND,
                EyeNavNativeActions.resolveNode("s7n10", true, 7, t, t, 10).reason);
        assertEquals(EyeNavNativeActions.Reason.NO_SNAPSHOT,
                EyeNavNativeActions.resolveNode("s7n1", false, 0, 0, t, 0).reason);
        for (String bad : new String[] {null, "", "n3", "s7", "s7n-1", "s7n3 ", "x7n3", "s99999999999999n1"}) {
            assertEquals(bad, EyeNavNativeActions.Reason.INVALID_REQUEST,
                    EyeNavNativeActions.resolveNode(bad, true, 7, t, t, 10).reason);
        }
    }

    @Test public void snapshotsExpireAndClockGoingBackwardsFailsClosed() {
        long t = 10_000L;
        assertEquals(EyeNavNativeActions.Reason.NONE,
                EyeNavNativeActions.resolveNode("s1n0", true, 1, t, t + EyeNavNativeActions.SNAPSHOT_MAX_AGE_MS, 1).reason);
        assertEquals(EyeNavNativeActions.Reason.SNAPSHOT_STALE,
                EyeNavNativeActions.resolveNode("s1n0", true, 1, t, t + EyeNavNativeActions.SNAPSHOT_MAX_AGE_MS + 1, 1).reason);
        assertEquals(EyeNavNativeActions.Reason.SNAPSHOT_STALE,
                EyeNavNativeActions.resolveNode("s1n0", true, 1, t, t - 1, 1).reason);
    }

    @Test public void wireValuesAndDirectionsAreStrict() {
        assertEquals(EyeNavNativeActions.Effect.CLICK, EyeNavNativeActions.Effect.fromWireValue("click"));
        assertNull(EyeNavNativeActions.Effect.fromWireValue("CLICK"));
        assertNull(EyeNavNativeActions.Effect.fromWireValue("long_click"));
        assertNull(EyeNavNativeActions.Effect.fromWireValue("set_text"));
        assertEquals(EyeNavNativeActions.Effect.SCROLL_UP, EyeNavNativeActions.Effect.fromScrollDirection("up"));
        assertEquals(EyeNavNativeActions.Effect.SCROLL_DOWN, EyeNavNativeActions.Effect.fromScrollDirection("down"));
        assertNull(EyeNavNativeActions.Effect.fromScrollDirection("left"));
        assertTrue(EyeNavNativeActions.Effect.SCROLL_FORWARD.isNodeEffect());
        assertFalse(EyeNavNativeActions.Effect.BACK.isNodeEffect());
    }

    @Test public void nodeEffectsNeedMatchingCapabilityAndAnEnabledNode() {
        EyeNavNodePolicy.Node button = node("Like", true, false, true, false);
        EyeNavNodePolicy.Node list = node("", false, true, true, false);
        EyeNavNodePolicy.Node disabled = node("Like", true, false, false, false);
        assertTrue(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.CLICK, button));
        assertFalse(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.SCROLL_FORWARD, button));
        assertTrue(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.SCROLL_BACKWARD, list));
        assertFalse(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.CLICK, list));
        assertFalse(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.CLICK, disabled));
        assertFalse(EyeNavNativeActions.nodeSupports(EyeNavNativeActions.Effect.BACK, button));
        assertFalse(EyeNavNativeActions.nodeSupports(null, button));
    }

    @Test public void reasonsMapToCallerVisibleStatuses() {
        assertEquals(EyeNavNativeActions.Status.OK, EyeNavNativeActions.statusFor(null));
        assertEquals(EyeNavNativeActions.Status.BLOCKED, EyeNavNativeActions.statusFor(EyeNavNativeActions.Reason.NOT_APPROVED));
        assertEquals(EyeNavNativeActions.Status.STALE, EyeNavNativeActions.statusFor(EyeNavNativeActions.Reason.NODE_CHANGED));
        assertEquals(EyeNavNativeActions.Status.UNSUPPORTED, EyeNavNativeActions.statusFor(EyeNavNativeActions.Reason.ACTION_NOT_SUPPORTED));
        assertEquals(EyeNavNativeActions.Status.ERROR, EyeNavNativeActions.statusFor(EyeNavNativeActions.Reason.DISPATCH_FAILED));
        assertEquals("not_approved", EyeNavNativeActions.Reason.NOT_APPROVED.wireValue());
    }

    private static EyeNavNodePolicy.Node node(String text, boolean clickable, boolean scrollable,
                                              boolean enabled, boolean editable) {
        return new EyeNavNodePolicy.Node("", "Button", text, "", "", 0, 0, 10, 10,
                clickable, scrollable, editable, false, true, enabled);
    }
}
