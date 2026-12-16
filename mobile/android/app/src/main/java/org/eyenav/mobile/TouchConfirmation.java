package org.eyenav.mobile;

/** Touch confirmation is kept separate from gaze highlighting. */
final class TouchConfirmation {
    private String armed;
    private long armedAt;

    String current(long now) {
        if (armed != null && (now < armedAt || now - armedAt > 8000)) clear();
        return armed;
    }

    boolean confirm(String id, long now) {
        if (id != null && id.equals(current(now))) { clear(); return true; }
        armed = id;
        armedAt = now;
        return false;
    }

    void clear() { armed = null; armedAt = 0; }
}
