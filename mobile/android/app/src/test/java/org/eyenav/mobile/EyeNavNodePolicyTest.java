package org.eyenav.mobile;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.Collections;

import org.junit.Test;

public class EyeNavNodePolicyTest {
    private static EyeNavNodePolicy.Node raw(String cls, String text, String desc, String viewId,
                                             int l, int t, int r, int b, boolean clickable,
                                             boolean scrollable, boolean editable, boolean password,
                                             boolean visible) {
        return new EyeNavNodePolicy.Node("", cls, text, desc, viewId, l, t, r, b, clickable, scrollable,
                editable, password, visible, true);
    }

    @Test public void onlyWorkflowPackagesAreAllowListed() {
        assertTrue(EyeNavNodePolicy.isPackageAllowed("com.instagram.android"));
        assertTrue(EyeNavNodePolicy.isPackageAllowed("com.deliveroo.orderapp"));
        assertFalse(EyeNavNodePolicy.isPackageAllowed("org.eyenav.mobile"));
        assertFalse(EyeNavNodePolicy.isPackageAllowed("com.example.bank"));
        assertFalse(EyeNavNodePolicy.isPackageAllowed(null));
        assertFalse(EyeNavNodePolicy.isPackageAllowed(""));
    }

    @Test public void passwordFieldsAreDroppedEntirely() {
        assertNull(EyeNavNodePolicy.sanitize(raw("android.widget.EditText", "hunter2", "Password", "id/pw",
                0, 0, 100, 40, true, false, true, true, true), 1080, 2400));
    }

    @Test public void editableFieldsNeverExposeTextOrDescription() {
        EyeNavNodePolicy.Node field = EyeNavNodePolicy.sanitize(raw("android.widget.EditText", "my secret",
                "Card number", "id/search", 0, 0, 100, 40, true, false, true, false, true), 1080, 2400);
        assertNotNull(field);
        assertEquals("", field.text);
        assertEquals("", field.description);
        assertTrue(field.editable);
        assertEquals("EditText", field.className);
        // A class named EditText is treated as editable even if the platform flag is unset.
        EyeNavNodePolicy.Node byClass = EyeNavNodePolicy.sanitize(raw("android.widget.EditText", "typed text", "",
                "", 0, 0, 100, 40, true, false, false, false, true), 1080, 2400);
        assertNotNull(byClass);
        assertEquals("", byClass.text);
        assertTrue(byClass.editable);
    }

    @Test public void invisibleOffscreenAndEmptyBoundsAreDropped() {
        assertNull(EyeNavNodePolicy.sanitize(raw("android.view.View", "x", "", "", 0, 0, 10, 10, true, false, false, false, false), 100, 100));
        assertNull(EyeNavNodePolicy.sanitize(raw("android.view.View", "x", "", "", 200, 200, 300, 300, true, false, false, false, true), 100, 100));
        assertNull(EyeNavNodePolicy.sanitize(raw("android.view.View", "x", "", "", 5, 5, 5, 20, true, false, false, false, true), 100, 100));
    }

    @Test public void boundsAreClippedToTheScreen() {
        EyeNavNodePolicy.Node node = EyeNavNodePolicy.sanitize(raw("android.widget.TextView", "x", "", "",
                -20, -5, 500, 150, false, false, false, false, true), 100, 120);
        assertNotNull(node);
        assertEquals(0, node.left);
        assertEquals(0, node.top);
        assertEquals(100, node.right);
        assertEquals(120, node.bottom);
    }

    @Test public void uninformativeContainersAreDropped() {
        assertNull(EyeNavNodePolicy.sanitize(raw("android.widget.FrameLayout", "", "", "", 0, 0, 10, 10,
                false, false, false, false, true), 100, 100));
        assertNotNull(EyeNavNodePolicy.sanitize(raw("android.widget.FrameLayout", "", "", "", 0, 0, 10, 10,
                true, false, false, false, true), 100, 100));
        assertNotNull(EyeNavNodePolicy.sanitize(raw("android.widget.FrameLayout", "", "", "pkg:id/row", 0, 0, 10, 10,
                false, false, false, false, true), 100, 100));
    }

    @Test public void textIsCleanedCollapsedAndTruncated() {
        StringBuilder longText = new StringBuilder();
        for (int i = 0; i < 300; i++) longText.append('a');
        EyeNavNodePolicy.Node node = EyeNavNodePolicy.sanitize(raw("android.widget.TextView",
                "  Hello\u0000\n\t   world  ", longText.toString(), "", 0, 0, 10, 10,
                false, false, false, false, true), 100, 100);
        assertEquals("Hello world", node.text);
        assertEquals(EyeNavNodePolicy.MAX_TEXT, node.description.length());
        assertEquals("", EyeNavNodePolicy.clean(null, 10));
        assertEquals("a b", EyeNavNodePolicy.clean("\n a\r\n b \t", 10));
    }

    @Test public void sameViewDetectsContentOrBoundsDrift() {
        EyeNavNodePolicy.Node a = EyeNavNodePolicy.sanitize(raw("android.widget.Button", "Like", "", "pkg:id/like",
                0, 0, 10, 10, true, false, false, false, true), 100, 100).withId("s1n0");
        EyeNavNodePolicy.Node same = EyeNavNodePolicy.sanitize(raw("android.widget.Button", "Like", "", "pkg:id/like",
                0, 0, 10, 10, true, false, false, false, true), 100, 100);
        EyeNavNodePolicy.Node moved = EyeNavNodePolicy.sanitize(raw("android.widget.Button", "Like", "", "pkg:id/like",
                0, 5, 10, 15, true, false, false, false, true), 100, 100);
        EyeNavNodePolicy.Node renamed = EyeNavNodePolicy.sanitize(raw("android.widget.Button", "Unlike", "", "pkg:id/like",
                0, 0, 10, 10, true, false, false, false, true), 100, 100);
        assertEquals("s1n0", a.id);
        assertTrue(a.sameView(same));
        assertFalse(a.sameView(moved));
        assertFalse(a.sameView(renamed));
        assertFalse(a.sameView(null));
    }

    @Test public void atMostFourValidatedChoicesAreAccepted() {
        EyeNavNodePolicy.ChoiceResult ok = EyeNavNodePolicy.validateChoices(
                Arrays.asList("a", "b:2", "c.3", "d-4"), Arrays.asList(" One ", "Two", "Three", "Four"));
        assertNull(ok.error);
        assertEquals(4, ok.choices.size());
        assertEquals("One", ok.choices.get(0).label);
        assertNull(EyeNavNodePolicy.validateChoices(Collections.<String>emptyList(), Collections.<String>emptyList()).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(Arrays.asList("a", "b", "c", "d", "e"),
                Arrays.asList("1", "2", "3", "4", "5")).error);
    }

    @Test public void choicesCannotImpersonateEyeNavControlsOrRepeat() {
        for (String reserved : new String[] {"back", "Back", "STOP", "pause", "head", "up", "down", "approve", "decline",
                "answer:yes", "task:run", "scroll_up"}) {
            assertNotNull(reserved, EyeNavNodePolicy.validateChoices(Collections.singletonList(reserved),
                    Collections.singletonList("x")).error);
        }
        assertNotNull(EyeNavNodePolicy.validateChoices(Arrays.asList("a", "A"), Arrays.asList("x", "y")).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(Collections.singletonList("a b"), Collections.singletonList("x")).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(Collections.singletonList(""), Collections.singletonList("x")).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(Collections.singletonList("a"), Collections.singletonList("  ")).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(Arrays.asList("a", "b"), Collections.singletonList("x")).error);
        assertNotNull(EyeNavNodePolicy.validateChoices(null, null).error);
    }
}
