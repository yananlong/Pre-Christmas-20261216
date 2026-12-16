package org.glance.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class GlanceTargetGuardTest {
    @Test public void actionsRequireTheApprovedAndLastObservedPackage() {
        assertTrue(GlanceTargetGuard.canAct(true, false, true, true, "a", "a", "a"));
        assertFalse(GlanceTargetGuard.canAct(true, false, true, true, "a", "a", "b"));
        assertFalse(GlanceTargetGuard.canAct(true, true, true, true, "a", "a", "a"));
        assertFalse(GlanceTargetGuard.canAct(true, false, false, true, "a", "a", "a"));
        assertFalse(GlanceTargetGuard.canAct(true, false, true, false, "a", "a", "a"));
        assertFalse(GlanceTargetGuard.canAct(true, false, true, true, null, "a", "a"));
    }

    @Test public void consentMustStillMatchThePendingAndLastObservedPackage() {
        assertTrue(GlanceTargetGuard.canChoose(true, true, true, "b", "b", "b"));
        assertFalse(GlanceTargetGuard.canChoose(true, true, true, "a", "b", "b"));
        assertFalse(GlanceTargetGuard.canChoose(true, true, true, "b", "b", "c"));
        assertFalse(GlanceTargetGuard.canChoose(true, false, true, "b", "b", "b"));
        assertFalse(GlanceTargetGuard.canChoose(true, true, false, "b", "b", "b"));
        assertFalse(GlanceTargetGuard.canChoose(false, true, true, "b", "b", "b"));
    }
}
