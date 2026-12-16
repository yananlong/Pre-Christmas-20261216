package org.glance.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class GazeScrollGuardTest {
    @Test public void scrollRequiresBrowsingAnApprovedAppAndNoGestureInFlight() {
        assertTrue(GazeScrollGuard.allows(false, false, true, "up", 1000, -1));
        assertFalse(GazeScrollGuard.allows(true, false, true, "up", 1000, -1));
        assertFalse(GazeScrollGuard.allows(false, true, true, "up", 1000, -1));
        assertFalse(GazeScrollGuard.allows(false, false, false, "up", 1000, -1));
        assertFalse(GazeScrollGuard.allows(false, false, true, "left", 1000, -1));
    }

    @Test public void cooldownAndClockRollbackRejectRepeats() {
        assertFalse(GazeScrollGuard.allows(false, false, true, "down", 1799, 1000));
        assertTrue(GazeScrollGuard.allows(false, false, true, "down", 1800, 1000));
        assertFalse(GazeScrollGuard.allows(false, false, true, "down", 999, 1000));
    }
}
