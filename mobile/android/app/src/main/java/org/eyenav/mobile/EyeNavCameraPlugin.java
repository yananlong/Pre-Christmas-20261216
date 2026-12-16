package org.eyenav.mobile;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Requests only the camera permission when the user starts eye setup. */
@CapacitorPlugin(name = "EyeNavCamera", permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
})
public final class EyeNavCameraPlugin extends Plugin {
    @PluginMethod public void request(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) resolvePermission(call);
        else requestPermissionForAlias("camera", call, "cameraResult");
    }

    @PermissionCallback private void cameraResult(PluginCall call) { resolvePermission(call); }

    private void resolvePermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("camera") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName()));
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Android could not open app settings on this device.");
            return;
        }
        getActivity().startActivity(intent);
        call.resolve();
    }
}
