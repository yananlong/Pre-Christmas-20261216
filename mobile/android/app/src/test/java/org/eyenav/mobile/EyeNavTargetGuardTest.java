package org.eyenav.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class EyeNavTargetGuardTest {
    @Test public void actionsRequireTheApprovedAndLastObservedPackage() {
        assertTrue(EyeNavTargetGuard.canAct(true, false, true, true, "a", "a", "a"));
        assertFalse(EyeNavTargetGuard.canAct(true, false, true, true, "a", "a", "b"));
        assertFalse(EyeNavTargetGuard.canAct(true, true, true, true, "a", "a", "a"));
        assertFalse(EyeNavTargetGuard.canAct(true, false, false, true, "a", "a", "a"));
        assertFalse(EyeNavTargetGuard.canAct(true, false, true, false, "a", "a", "a"));
        assertFalse(EyeNavTargetGuard.canAct(true, false, true, true, null, "a", "a"));
    }

    @Test public void consentMustStillMatchThePendingAndLastObservedPackage() {
        assertTrue(EyeNavTargetGuard.canChoose(true, true, true, "b", "b", "b"));
        assertFalse(EyeNavTargetGuard.canChoose(true, true, true, "a", "b", "b"));
        assertFalse(EyeNavTargetGuard.canChoose(true, true, true, "b", "b", "c"));
        assertFalse(EyeNavTargetGuard.canChoose(true, false, true, "b", "b", "b"));
        assertFalse(EyeNavTargetGuard.canChoose(true, true, false, "b", "b", "b"));
        assertFalse(EyeNavTargetGuard.canChoose(false, true, true, "b", "b", "b"));
    }
}
