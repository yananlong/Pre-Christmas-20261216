package org.eyenav.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static volatile boolean foreground;

    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EyeNavBrowserPlugin.class);
        registerPlugin(EyeNavCameraPlugin.class);
        registerPlugin(EyeNavOverlayPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override public void onResume() {
        super.onResume();
        foreground = true;
    }

    @Override public void onPause() {
        foreground = false;
        EyeNavOverlayService.onHostActivityPaused();
        super.onPause();
    }
}
