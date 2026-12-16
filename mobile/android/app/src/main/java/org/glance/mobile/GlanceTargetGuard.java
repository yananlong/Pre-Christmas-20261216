package org.glance.mobile;

/** Checks against the latest package event, without reading another app's content. */
final class GlanceTargetGuard {
    static boolean canAct(boolean active, boolean paused, boolean verified, boolean connected,
                          String expected, String approved, String observed) {
        return active && !paused && verified && connected && expected != null &&
                expected.equals(approved) && expected.equals(observed);
    }

    static boolean canChoose(boolean active, boolean paused, boolean connected,
                             String expected, String pending, String observed) {
        return active && paused && connected && expected != null &&
                expected.equals(pending) && expected.equals(observed);
    }
}
