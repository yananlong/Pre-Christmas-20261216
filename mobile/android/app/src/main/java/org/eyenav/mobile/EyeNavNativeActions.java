package org.eyenav.mobile;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure, fail-closed decision logic for the shared Android capability that lets a workflow
 * module observe and act on the single approved foreground app. It holds no Android objects so
 * it can be unit tested on the JVM. The Accessibility service supplies the live facts and
 * performs the platform call only when these checks pass.
 *
 * <p>Foreground freshness is deliberately not judged by the age of the last window-state event:
 * an app can stay in front for minutes without emitting one. Callers instead pass the package
 * the service just read from the live window root, and node actions are bound to a snapshot
 * generation that expires.</p>
 */
public final class EyeNavNativeActions {
    /** A node id from a snapshot is usable for this long. */
    public static final long SNAPSHOT_MAX_AGE_MS = 30_000L;

    private static final Pattern NODE_ID = Pattern.compile("^s([0-9]{1,12})n([0-9]{1,6})$");

    private EyeNavNativeActions() {}

    public enum Effect {
        BACK("back"),
        SCROLL_UP("scroll_up"),
        SCROLL_DOWN("scroll_down"),
        CLICK("click"),
        SCROLL_FORWARD("scroll_forward"),
        SCROLL_BACKWARD("scroll_backward");

        public final String wireValue;

        Effect(String wireValue) { this.wireValue = wireValue; }

        public boolean isNodeEffect() {
            return this == CLICK || this == SCROLL_FORWARD || this == SCROLL_BACKWARD;
        }

        public static Effect fromWireValue(String value) {
            if (value == null) return null;
            for (Effect effect : values()) if (effect.wireValue.equals(value)) return effect;
            return null;
        }

        /** The overlay's existing coarse scroll gestures; only "up" and "down" are accepted. */
        public static Effect fromScrollDirection(String direction) {
            if ("up".equals(direction)) return SCROLL_UP;
            if ("down".equals(direction)) return SCROLL_DOWN;
            return null;
        }
    }

    public enum Status {
        OK, BLOCKED, STALE, UNSUPPORTED, ERROR;

        public String wireValue() { return name().toLowerCase(Locale.ROOT); }
    }

    public enum Reason {
        NONE,
        INVALID_REQUEST,
        ACCESSIBILITY_DISCONNECTED,
        NOT_APPROVED,
        FOREGROUND_MISMATCH,
        PACKAGE_NOT_ALLOWED,
        NO_WINDOW,
        NO_SNAPSHOT,
        SNAPSHOT_STALE,
        NODE_NOT_FOUND,
        NODE_CHANGED,
        ACTION_NOT_SUPPORTED,
        DISPATCH_FAILED;

        public String wireValue() { return name().toLowerCase(Locale.ROOT); }
    }

    /** Maps a refusal reason to the status the JS side sees. */
    public static Status statusFor(Reason reason) {
        if (reason == null || reason == Reason.NONE) return Status.OK;
        switch (reason) {
            case SNAPSHOT_STALE:
            case NODE_CHANGED:
            case NODE_NOT_FOUND:
            case NO_SNAPSHOT:
                return Status.STALE;
            case ACTION_NOT_SUPPORTED:
            case INVALID_REQUEST:
                return Status.UNSUPPORTED;
            case DISPATCH_FAILED:
                return Status.ERROR;
            default:
                return Status.BLOCKED;
        }
    }

    /**
     * Gate for every observation or action.
     *
     * @param connected         the Accessibility service is connected
     * @param approvedPackage   the package the user approved for this active, unpaused session,
     *                          or null when nothing is approved
     * @param foregroundPackage the package last reported by Android as foreground
     * @param expectedPackage   the package the caller believes it is acting on; null means "the
     *                          approved package"
     * @return null when allowed, otherwise the reason
     */
    public static Reason gate(boolean connected, String approvedPackage, String foregroundPackage,
                              String expectedPackage) {
        if (!connected) return Reason.ACCESSIBILITY_DISCONNECTED;
        if (approvedPackage == null || approvedPackage.isEmpty()) return Reason.NOT_APPROVED;
        if (expectedPackage != null && !expectedPackage.equals(approvedPackage)) return Reason.FOREGROUND_MISMATCH;
        if (!approvedPackage.equals(foregroundPackage)) return Reason.FOREGROUND_MISMATCH;
        return null;
    }

    /** Extra gate for reading or acting on a view tree: the package must be allow-listed. */
    public static Reason nodeGate(boolean connected, String approvedPackage, String foregroundPackage,
                                  String expectedPackage, String rootPackage) {
        Reason base = gate(connected, approvedPackage, foregroundPackage, expectedPackage);
        if (base != null) return base;
        if (!EyeNavNodePolicy.isPackageAllowed(approvedPackage)) return Reason.PACKAGE_NOT_ALLOWED;
        if (rootPackage == null || rootPackage.isEmpty()) return Reason.NO_WINDOW;
        if (!approvedPackage.equals(rootPackage)) return Reason.FOREGROUND_MISMATCH;
        return null;
    }

    public static String nodeId(long generation, int index) {
        return "s" + generation + "n" + index;
    }

    /** Result of resolving a node id against the held snapshot. */
    public static final class Lookup {
        public final Reason reason;
        public final int index;

        private Lookup(Reason reason, int index) { this.reason = reason; this.index = index; }
    }

    /** Resolve a node id to an index in the held snapshot, or explain why not. */
    public static Lookup resolveNode(String id, boolean haveSnapshot, long heldGeneration,
                                     long takenAtMs, long nowMs, int nodeCount) {
        if (id == null) return new Lookup(Reason.INVALID_REQUEST, -1);
        Matcher match = NODE_ID.matcher(id);
        if (!match.matches()) return new Lookup(Reason.INVALID_REQUEST, -1);
        if (!haveSnapshot) return new Lookup(Reason.NO_SNAPSHOT, -1);
        long generation;
        int index;
        try {
            generation = Long.parseLong(match.group(1));
            index = Integer.parseInt(match.group(2));
        } catch (NumberFormatException error) {
            return new Lookup(Reason.INVALID_REQUEST, -1);
        }
        if (generation != heldGeneration) return new Lookup(Reason.SNAPSHOT_STALE, -1);
        if (nowMs < takenAtMs || nowMs - takenAtMs > SNAPSHOT_MAX_AGE_MS) return new Lookup(Reason.SNAPSHOT_STALE, -1);
        if (index < 0 || index >= nodeCount) return new Lookup(Reason.NODE_NOT_FOUND, -1);
        return new Lookup(Reason.NONE, index);
    }

    /** Whether the snapshot node advertises the capability needed for the node effect. */
    public static boolean nodeSupports(Effect effect, EyeNavNodePolicy.Node node) {
        if (effect == null || node == null || !effect.isNodeEffect() || !node.enabled) return false;
        if (effect == Effect.CLICK) return node.clickable;
        return node.scrollable;
    }
}
