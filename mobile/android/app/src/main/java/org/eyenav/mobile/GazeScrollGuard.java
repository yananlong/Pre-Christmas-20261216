package org.eyenav.mobile;

/** Native-side second gate: choice overlays, unapproved apps and rapid repeats cannot scroll. */
final class GazeScrollGuard {
    static boolean allows(boolean choosing, boolean gestureInProgress, boolean approved,
                          String direction, long now, long lastScrollAt) {
        if (choosing || gestureInProgress || !approved ||
                !("up".equals(direction) || "down".equals(direction))) return false;
        return lastScrollAt < 0 || (now >= lastScrollAt && now - lastScrollAt >= 800);
    }
}
