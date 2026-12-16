package org.glance.mobile;

import java.util.List;

/**
 * Geometry for the four browsing tiles arranged as a cross: Scroll up at top-centre, Scroll down
 * at bottom-centre, Back at left-middle and Controls at right-middle. The centre of the screen
 * stays clear. Up and down sit inside the gaze-dwell scroll zones (top and bottom 12% of the
 * screen, middle half of the width). Pure Java so it can be unit-tested without Android.
 */
final class CrossLayout {
    /** Fraction of the screen height at which the up and down tile centres sit. */
    static final float UP_CENTER_Y = 0.06f;
    static final float DOWN_CENTER_Y = 0.94f;

    private static final float MARGIN_DP = 8f;
    private static final float SCROLL_WIDTH_DP = 200f;
    private static final float SCROLL_HEIGHT_DP = 56f;
    private static final float SIDE_WIDTH_DP = 112f;
    private static final float SIDE_HEIGHT_DP = 72f;

    /** Position and size of one tile in screen pixels. */
    static final class Box {
        final int x;
        final int y;
        final int width;
        final int height;

        Box(int x, int y, int width, int height) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
        }
    }

    private CrossLayout() {}

    /** True only when the ids are exactly up, back, down and controls, in any order. */
    static boolean isCross(List<String> ids) {
        if (ids == null || ids.size() != 4) return false;
        boolean up = false, back = false, down = false, controls = false;
        for (String id : ids) {
            if ("up".equals(id)) { if (up) return false; up = true; }
            else if ("back".equals(id)) { if (back) return false; back = true; }
            else if ("down".equals(id)) { if (down) return false; down = true; }
            else if ("controls".equals(id)) { if (controls) return false; controls = true; }
            else return false;
        }
        return up && back && down && controls;
    }

    /**
     * Box for a cross tile, or null for an unknown id. {@code unit} is the pixel size of one dp.
     * Every box stays on screen with an 8dp margin whenever the screen is large enough for one.
     */
    static Box place(String id, int screenWidth, int screenHeight, float unit) {
        if (id == null || screenWidth <= 0 || screenHeight <= 0 || unit <= 0) return null;
        int margin = Math.round(MARGIN_DP * unit);
        switch (id) {
            case "up":
            case "down": {
                int width = Math.min(Math.round(SCROLL_WIDTH_DP * unit), screenWidth / 2);
                int height = Math.min(Math.round(SCROLL_HEIGHT_DP * unit), Math.max(1, screenHeight - 2 * margin));
                float centerY = "up".equals(id) ? UP_CENTER_Y : DOWN_CENTER_Y;
                int y = clamp(Math.round(screenHeight * centerY - height / 2f), margin, screenHeight - margin - height);
                return new Box((screenWidth - width) / 2, y, width, height);
            }
            case "back":
            case "controls": {
                int width = Math.min(Math.round(SIDE_WIDTH_DP * unit), screenWidth / 4);
                int height = Math.min(Math.round(SIDE_HEIGHT_DP * unit), Math.max(1, screenHeight - 2 * margin));
                int x = "back".equals(id) ? margin : screenWidth - margin - width;
                return new Box(Math.max(0, x), (screenHeight - height) / 2, width, height);
            }
            default:
                return null;
        }
    }

    private static int clamp(int value, int low, int high) {
        if (high < low) return low;
        return Math.max(low, Math.min(high, value));
    }
}
