package org.glance.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static volatile boolean foreground;

    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GlanceBrowserPlugin.class);
        registerPlugin(GlanceCameraPlugin.class);
        registerPlugin(GlanceOverlayPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override public void onResume() {
        super.onResume();
        foreground = true;
    }

    @Override public void onPause() {
        foreground = false;
        GlanceOverlayService.onHostActivityPaused();
        super.onPause();
    }
}
