package org.glance.mobile;

import java.util.Set;

/** Decides which window-state events may change the foreground app. Pure Java. */
final class ForegroundEventFilter {
    /** Recompute the set of enabled keyboard packages at most this often. */
    static final long IME_CACHE_MS = 30_000L;

    private ForegroundEventFilter() {}

    /**
     * True when the event comes from an enabled input method (keyboard). Its window opens over
     * the real foreground app while typing, so it must not change the foreground package.
     */
    static boolean isKeyboardEvent(String eventPackage, Set<String> imePackages) {
        return eventPackage != null && imePackages != null && imePackages.contains(eventPackage);
    }

    /** True when the cached set is missing or older than {@link #IME_CACHE_MS} (or the clock went back). */
    static boolean imeCacheStale(Set<String> cached, long cachedAtMs, long nowMs) {
        return cached == null || nowMs < cachedAtMs || nowMs - cachedAtMs >= IME_CACHE_MS;
    }
}
