package org.glance.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class TouchConfirmationTest {
    @Test public void onlyASecondTapOnTheSameControlWithinTheWindowConfirms() {
        TouchConfirmation confirmation = new TouchConfirmation();
        assertFalse(confirmation.confirm("back", 100));
        assertFalse(confirmation.confirm("up", 200));
        assertTrue(confirmation.confirm("up", 300));
        assertFalse(confirmation.confirm("up", 400));
        assertFalse(confirmation.confirm("up", 8401));
    }

    @Test public void clearingOrClockRollbackDiscardsAnArm() {
        TouchConfirmation confirmation = new TouchConfirmation();
        confirmation.confirm("back", 1000);
        confirmation.clear();
        assertFalse(confirmation.confirm("back", 1200));
        assertFalse(confirmation.confirm("back", 1100));
    }
}
