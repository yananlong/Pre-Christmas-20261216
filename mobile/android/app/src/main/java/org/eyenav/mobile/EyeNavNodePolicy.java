package org.eyenav.mobile;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Pure rules for what a workflow may see of another app's view tree, and for the choices a
 * workflow may show. Nothing here touches the Android framework.
 *
 * <p>Only an explicit allow-list of fields leaves the native layer: a short, cleaned text and
 * content description, the resource id name, bounds clipped to the screen, a coarse class name
 * and four capability flags. Password fields are dropped entirely and editable fields never
 * expose their text or description.</p>
 */
public final class EyeNavNodePolicy {
    public static final int MAX_NODES = 150;
    public static final int MAX_DEPTH = 25;
    /** Upper bound on tree nodes examined, so a huge tree cannot stall the main thread. */
    public static final int MAX_VISITED = 1500;
    public static final int MAX_TEXT = 80;
    public static final int MAX_VIEW_ID = 80;
    public static final int MAX_CLASS = 40;
    public static final int MAX_CHOICES = 4;
    public static final int MAX_CHOICE_LABEL = 60;
    public static final int MAX_CHOICE_ID = 40;

    /**
     * Packages whose view tree may be read or acted on. Adding an app is a deliberate native
     * change that needs review; the user must additionally approve the app in the overlay.
     */
    private static final Set<String> NODE_PACKAGES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "com.instagram.android",
            "com.deliveroo.orderapp")));

    /** Ids owned by the app's own controls, consent prompt and shell actions. */
    private static final Set<String> RESERVED_IDS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "back", "head", "up", "down", "pause", "stop", "approve", "decline", "ask", "menu-back",
            "practice", "scroll_up", "scroll_down")));
    private static final Pattern CHOICE_ID = Pattern.compile("^[A-Za-z0-9_.:-]{1,40}$");

    private EyeNavNodePolicy() {}

    public static boolean isPackageAllowed(String packageName) {
        return packageName != null && NODE_PACKAGES.contains(packageName);
    }

    /** One view, either raw (as read) or sanitized (as exposed). */
    public static final class Node {
        public final String id;
        public final String className;
        public final String text;
        public final String description;
        public final String viewId;
        public final int left, top, right, bottom;
        public final boolean clickable, scrollable, editable, password, visible, enabled;

        public Node(String id, String className, String text, String description, String viewId,
                    int left, int top, int right, int bottom, boolean clickable, boolean scrollable,
                    boolean editable, boolean password, boolean visible, boolean enabled) {
            this.id = id;
            this.className = className;
            this.text = text;
            this.description = description;
            this.viewId = viewId;
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
            this.clickable = clickable;
            this.scrollable = scrollable;
            this.editable = editable;
            this.password = password;
            this.visible = visible;
            this.enabled = enabled;
        }

        public Node withId(String newId) {
            return new Node(newId, className, text, description, viewId, left, top, right, bottom,
                    clickable, scrollable, editable, password, visible, enabled);
        }

        /** True when a re-read node still describes the same on-screen view as in the snapshot. */
        public boolean sameView(Node other) {
            return other != null && eq(className, other.className) && eq(text, other.text) &&
                    eq(description, other.description) && eq(viewId, other.viewId) &&
                    left == other.left && top == other.top && right == other.right && bottom == other.bottom &&
                    clickable == other.clickable && scrollable == other.scrollable && enabled == other.enabled;
        }

        private static boolean eq(String a, String b) { return a == null ? b == null : a.equals(b); }
    }

    /**
     * Clean one raw node for exposure, or return null when it must not be exposed. The returned
     * node has an empty id; the caller assigns it.
     */
    public static Node sanitize(Node raw, int screenWidth, int screenHeight) {
        if (raw == null || raw.password || !raw.visible) return null;
        int left = Math.max(0, raw.left), top = Math.max(0, raw.top);
        int right = Math.min(Math.max(1, screenWidth), raw.right);
        int bottom = Math.min(Math.max(1, screenHeight), raw.bottom);
        if (right <= left || bottom <= top) return null;
        String className = simpleClassName(raw.className);
        boolean editable = raw.editable || className.endsWith("EditText");
        String text = editable ? "" : clean(raw.text, MAX_TEXT);
        String description = editable ? "" : clean(raw.description, MAX_TEXT);
        String viewId = clean(raw.viewId, MAX_VIEW_ID);
        boolean informative = !text.isEmpty() || !description.isEmpty() || !viewId.isEmpty() ||
                raw.clickable || raw.scrollable || editable;
        if (!informative) return null;
        return new Node("", className, text, description, viewId, left, top, right, bottom,
                raw.clickable, raw.scrollable, editable, false, true, raw.enabled);
    }

    static String simpleClassName(String className) {
        if (className == null) return "";
        int dot = className.lastIndexOf('.');
        String simple = dot >= 0 ? className.substring(dot + 1) : className;
        return simple.length() > MAX_CLASS ? simple.substring(0, MAX_CLASS) : simple;
    }

    /** Replace control characters and runs of whitespace, trim and truncate. */
    static String clean(CharSequence value, int max) {
        if (value == null) return "";
        StringBuilder out = new StringBuilder();
        boolean space = false;
        for (int i = 0; i < value.length() && out.length() < max; i++) {
            char c = value.charAt(i);
            if (Character.isISOControl(c) || Character.isWhitespace(c) || Character.isSpaceChar(c)) {
                space = out.length() > 0;
                continue;
            }
            if (space) { out.append(' '); space = false; if (out.length() >= max) break; }
            out.append(c);
        }
        return out.toString();
    }

    /** A validated workflow choice. */
    public static final class Choice {
        public final String id;
        public final String label;

        Choice(String id, String label) { this.id = id; this.label = label; }
    }

    /** Result of validating a proposed choice list: either choices or an error message. */
    public static final class ChoiceResult {
        public final List<Choice> choices;
        public final String error;

        private ChoiceResult(List<Choice> choices, String error) { this.choices = choices; this.error = error; }
    }

    /**
     * Validate at most {@link #MAX_CHOICES} choices. Anything wrong is rejected, never trimmed to
     * fit, so a workflow cannot silently drop options the user was meant to see.
     */
    public static ChoiceResult validateChoices(List<String> ids, List<String> labels) {
        if (ids == null || labels == null || ids.size() != labels.size()) return fail("Choices must have matching ids and labels.");
        if (ids.size() > MAX_CHOICES) return fail("At most " + MAX_CHOICES + " choices can be shown at a time.");
        List<Choice> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            if (id == null || !CHOICE_ID.matcher(id).matches()) return fail("A choice id is missing or has unsupported characters.");
            String lower = id.toLowerCase(Locale.ROOT);
            if (RESERVED_IDS.contains(lower) || lower.startsWith("answer:") || lower.startsWith("task:")) {
                return fail("The choice id \"" + id + "\" is reserved by Wink Wink, Nudge Nudge.");
            }
            if (!seen.add(lower)) return fail("Choice ids must be unique.");
            String label = clean(labels.get(i), MAX_CHOICE_LABEL);
            if (label.isEmpty()) return fail("Every choice needs a label.");
            result.add(new Choice(id, label));
        }
        return new ChoiceResult(Collections.unmodifiableList(result), null);
    }

    private static ChoiceResult fail(String message) { return new ChoiceResult(null, message); }
}
