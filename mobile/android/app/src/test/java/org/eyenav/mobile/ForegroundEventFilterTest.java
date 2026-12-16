package org.eyenav.mobile;

import org.junit.Test;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

import static org.junit.Assert.*;

public class ForegroundEventFilterTest {
    private static Set<String> imes() {
        Set<String> set = new HashSet<>();
        set.add("com.google.android.inputmethod.latin");
        set.add("com.samsung.android.honeyboard");
        return set;
    }

    @Test public void keyboardPackagesAreIgnored() {
        assertTrue(ForegroundEventFilter.isKeyboardEvent("com.google.android.inputmethod.latin", imes()));
        assertTrue(ForegroundEventFilter.isKeyboardEvent("com.samsung.android.honeyboard", imes()));
    }

    @Test public void otherPackagesAreNotKeyboards() {
        assertFalse(ForegroundEventFilter.isKeyboardEvent("com.instagram.android", imes()));
        assertFalse(ForegroundEventFilter.isKeyboardEvent("org.eyenav.mobile", imes()));
    }

    @Test public void nullAndEmptyInputsAreSafe() {
        assertFalse(ForegroundEventFilter.isKeyboardEvent(null, imes()));
        assertFalse(ForegroundEventFilter.isKeyboardEvent("com.instagram.android", null));
        assertFalse(ForegroundEventFilter.isKeyboardEvent("com.instagram.android", Collections.<String>emptySet()));
    }

    @Test public void cacheIsStaleWhenMissingOldOrClockWentBack() {
        assertTrue(ForegroundEventFilter.imeCacheStale(null, 1000, 1001));
        assertFalse(ForegroundEventFilter.imeCacheStale(imes(), 1000, 1000 + ForegroundEventFilter.IME_CACHE_MS - 1));
        assertTrue(ForegroundEventFilter.imeCacheStale(imes(), 1000, 1000 + ForegroundEventFilter.IME_CACHE_MS));
        assertTrue(ForegroundEventFilter.imeCacheStale(imes(), 5000, 4000));
    }
}
