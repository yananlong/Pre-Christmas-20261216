package org.glance.mobile;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.*;

public class CrossLayoutTest {
    private static final int[][] SCREENS = {{1080, 2400}, {720, 1280}, {1440, 3120}, {2400, 1080}, {1280, 720}};
    private static final float[] UNITS = {2.0f, 2.625f, 3.0f, 3.5f};

    @Test public void isCrossAcceptsTheFourIdsInAnyOrder() {
        assertTrue(CrossLayout.isCross(Arrays.asList("up", "back", "down", "controls")));
        assertTrue(CrossLayout.isCross(Arrays.asList("controls", "down", "back", "up")));
    }

    @Test public void isCrossRejectsEverythingElse() {
        assertFalse(CrossLayout.isCross(null));
        assertFalse(CrossLayout.isCross(Collections.<String>emptyList()));
        assertFalse(CrossLayout.isCross(Arrays.asList("up", "back", "down")));
        assertFalse(CrossLayout.isCross(Arrays.asList("up", "back", "down", "controls", "head")));
        assertFalse(CrossLayout.isCross(Arrays.asList("up", "up", "down", "controls")));
        assertFalse(CrossLayout.isCross(Arrays.asList("back", "head", "pause", "close")));
        assertFalse(CrossLayout.isCross(Arrays.asList("up", "back", "down", null)));
        assertFalse(CrossLayout.isCross(Arrays.asList("UP", "back", "down", "controls")));
    }

    @Test public void unknownIdHasNoBox() {
        assertNull(CrossLayout.place("head", 1080, 2400, 3f));
        assertNull(CrossLayout.place(null, 1080, 2400, 3f));
        assertNull(CrossLayout.place("up", 0, 2400, 3f));
    }

    @Test public void upAndDownSitInsideTheGazeScrollZones() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            if (s[1] / u < 300) continue; // shorter than any real phone in landscape (about 360dp)
            CrossLayout.Box up = CrossLayout.place("up", s[0], s[1], u);
            CrossLayout.Box down = CrossLayout.place("down", s[0], s[1], u);
            double upCenterY = (up.y + up.height / 2.0) / s[1];
            double downCenterY = (down.y + down.height / 2.0) / s[1];
            assertTrue("up centre y " + upCenterY, upCenterY < 0.12);
            assertTrue("down centre y " + downCenterY, downCenterY > 0.88);
            for (CrossLayout.Box box : new CrossLayout.Box[] {up, down}) {
                assertTrue(box.x >= 0.25 * s[0]);
                assertTrue(box.x + box.width <= 0.75 * s[0] + 1);
                assertEquals(s[0] / 2.0, box.x + box.width / 2.0, 1.0);
            }
        }
    }

    @Test public void portraitPhoneUpAndDownCentresAreSixAndNinetyFourPercent() {
        CrossLayout.Box up = CrossLayout.place("up", 1080, 2400, 3f);
        CrossLayout.Box down = CrossLayout.place("down", 1080, 2400, 3f);
        assertEquals(0.06, (up.y + up.height / 2.0) / 2400, 0.002);
        assertEquals(0.94, (down.y + down.height / 2.0) / 2400, 0.002);
        assertEquals(540, up.width); // 200dp would be 600px, capped at half of 1080
        assertEquals(168, up.height);
    }

    @Test public void backAndControlsSitAtTheEdgesVerticallyCentred() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            CrossLayout.Box back = CrossLayout.place("back", s[0], s[1], u);
            CrossLayout.Box controls = CrossLayout.place("controls", s[0], s[1], u);
            int margin = Math.round(8 * u);
            assertEquals(margin, back.x);
            assertEquals(s[0] - margin, controls.x + controls.width);
            assertEquals(s[1] / 2.0, back.y + back.height / 2.0, 1.0);
            assertEquals(s[1] / 2.0, controls.y + controls.height / 2.0, 1.0);
            assertTrue(back.width <= s[0] / 4);
            assertTrue(controls.width <= s[0] / 4);
        }
    }

    @Test public void layoutIsLeftRightSymmetric() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            CrossLayout.Box back = CrossLayout.place("back", s[0], s[1], u);
            CrossLayout.Box controls = CrossLayout.place("controls", s[0], s[1], u);
            assertEquals(back.width, controls.width);
            assertEquals(back.height, controls.height);
            assertEquals(back.y, controls.y);
            assertEquals(back.x, s[0] - (controls.x + controls.width));
        }
    }

    @Test public void upAndDownAreMirroredVertically() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            CrossLayout.Box up = CrossLayout.place("up", s[0], s[1], u);
            CrossLayout.Box down = CrossLayout.place("down", s[0], s[1], u);
            assertEquals(up.width, down.width);
            assertEquals(up.height, down.height);
            assertEquals(up.y, s[1] - (down.y + down.height), 1);
        }
    }

    @Test public void everyTileStaysOnScreenWithTheMargin() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            int margin = Math.round(8 * u);
            for (String id : new String[] {"up", "back", "down", "controls"}) {
                CrossLayout.Box b = CrossLayout.place(id, s[0], s[1], u);
                assertTrue(id, b.x >= margin || id.equals("up") || id.equals("down"));
                assertTrue(id, b.x >= 0 && b.y >= margin);
                assertTrue(id, b.x + b.width <= s[0] - margin || id.equals("up") || id.equals("down"));
                assertTrue(id, b.y + b.height <= s[1] - margin);
                assertTrue(id, b.width > 0 && b.height > 0);
            }
        }
    }

    @Test public void tilesDoNotOverlapAndTheCentreStaysClear() {
        for (int[] s : SCREENS) for (float u : UNITS) {
            CrossLayout.Box[] boxes = new CrossLayout.Box[4];
            String[] ids = {"up", "back", "down", "controls"};
            for (int i = 0; i < 4; i++) boxes[i] = CrossLayout.place(ids[i], s[0], s[1], u);
            for (int i = 0; i < 4; i++) {
                for (int j = i + 1; j < 4; j++) assertFalse(ids[i] + "/" + ids[j], overlaps(boxes[i], boxes[j]));
                int cx = s[0] / 2, cy = s[1] / 2;
                CrossLayout.Box b = boxes[i];
                assertFalse(ids[i] + " covers centre",
                        cx >= b.x && cx < b.x + b.width && cy >= b.y && cy < b.y + b.height);
            }
        }
    }

    @Test public void narrowScreensNeverExceedHalfOrQuarterWidth() {
        CrossLayout.Box up = CrossLayout.place("up", 300, 600, 3f);
        CrossLayout.Box back = CrossLayout.place("back", 300, 600, 3f);
        assertTrue(up.width <= 150);
        assertTrue(back.width <= 75);
    }

    private static boolean overlaps(CrossLayout.Box a, CrossLayout.Box b) {
        return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    }
}
