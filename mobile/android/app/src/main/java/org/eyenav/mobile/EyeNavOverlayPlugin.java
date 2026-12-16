package org.eyenav.mobile;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Android bridge for the user-started cross-app overlay. */
@CapacitorPlugin(name = "EyeNavOverlay")
public final class EyeNavOverlayPlugin extends Plugin {
    private static volatile EyeNavOverlayPlugin instance;

    @Override public void load() {
        super.load();
        instance = this;
    }

    static void emit(String event, JSObject data) {
        EyeNavOverlayPlugin plugin = instance;
        if (plugin == null || plugin.getBridge() == null) return;
        plugin.getBridge().executeOnMainThread(() -> {
            if (instance == plugin) plugin.notifyListeners(event, data, true);
        });
    }

    private JSObject permissionState() {
        JSObject state = new JSObject();
        state.put("overlayGranted", Settings.canDrawOverlays(getContext()));
        state.put("accessibilityEnabled", EyeNavAccessibilityService.isConnected());
        state.put("headMotionEnabled", EyeNavControls.headMotionEnabled(getContext()));
        String foreground = EyeNavAccessibilityService.getForegroundPackage();
        state.put("foregroundVerified", foreground != null && !foreground.isEmpty());
        return state;
    }

    @PluginMethod public void getPermissions(PluginCall call) {
        call.resolve(permissionState());
    }

    @PluginMethod public void setHeadMotion(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("Choose whether head motion is on or off."); return; }
        EyeNavControls.setHeadMotionEnabled(getContext(), enabled);
        call.resolve();
    }

    @PluginMethod public void requestOverlayPermission(PluginCall call) {
        if (Settings.canDrawOverlays(getContext())) {
            call.resolve(permissionState());
            return;
        }
        Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName()));
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Android does not provide the overlay permission screen on this device.");
            return;
        }
        startActivityForResult(call, intent, "overlayPermissionResult");
    }

    @ActivityCallback private void overlayPermissionResult(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve(permissionState());
    }

    @PluginMethod public void openAccessibilitySettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Android does not provide Accessibility settings on this device.");
            return;
        }
        startActivityForResult(call, intent, "accessibilitySettingsResult");
    }

    @ActivityCallback private void accessibilitySettingsResult(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve(permissionState());
    }

    @PluginMethod public void show(PluginCall call) {
        if (!Settings.canDrawOverlays(getContext())) {
            call.reject("Allow Wink Wink, Nudge Nudge to display over other apps before starting the overlay.");
            return;
        }
        JSONArray tiles = getTiles(call);
        boolean cameraActive = call.getBoolean("cameraActive", false);
        Intent intent = new Intent(getContext(), EyeNavOverlayService.class)
                .setAction(EyeNavOverlayService.ACTION_START)
                .putExtra("launchPackage", getContext().getPackageName())
                .putExtra("tiles", tiles.toString())
                .putExtra("lookingId", call.getString("lookingId"))
                .putExtra("armedId", call.getString("armedId"));
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) getContext().startForegroundService(intent);
            else getContext().startService(intent);
            boolean cameraStarted = !cameraActive || EyeNavGazeService.start(getActivity());
            if (!cameraActive && EyeNavGazeService.isActive()) EyeNavGazeService.stop(getContext());
            if (cameraActive && !cameraStarted) emitCameraUnavailable("The camera foreground session could not start. Gaze may stop when Wink Wink, Nudge Nudge is hidden.");
            JSObject result = new JSObject();
            result.put("shown", true);
            result.put("cameraRequested", cameraActive);
            result.put("cameraStarted", cameraStarted);
            result.put("permissions", permissionState());
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject("Could not start the foreground overlay session. Return to Wink Wink, Nudge Nudge and try again.", error);
        }
    }

    @PluginMethod public void update(PluginCall call) {
        if (!EyeNavOverlayService.isRunning()) { call.resolve(); return; }
        boolean hasTiles = call.getData().has("tiles");
        boolean hasLookingId = call.getData().has("lookingId");
        boolean hasArmedId = call.getData().has("armedId");
        EyeNavOverlayService.applyUpdate(hasTiles ? getTiles(call) : null, hasTiles,
                call.getString("lookingId"), hasLookingId,
                call.getString("armedId"), hasArmedId);
        if (call.getData().has("cameraActive")) {
            boolean cameraActive = call.getBoolean("cameraActive", false);
            if (cameraActive && !EyeNavGazeService.isActive()) {
                if (!EyeNavGazeService.start(getActivity())) emitCameraUnavailable("Start eye tracking while Wink Wink, Nudge Nudge is visible before using background gaze.");
            } else if (!cameraActive && EyeNavGazeService.isActive()) {
                EyeNavGazeService.stop(getContext());
            }
        }
        call.resolve();
    }

    @PluginMethod public void hide(PluginCall call) {
        EyeNavOverlayService.requestStop();
        call.resolve();
    }

    @PluginMethod public void select(PluginCall call) {
        String id = call.getString("id");
        String expectedPackage = call.getString("expectedPackage");
        if (id == null || id.isEmpty() || expectedPackage == null || expectedPackage.isEmpty()) {
            call.reject("An action and approved foreground app are required.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!EyeNavOverlayService.selectGazeTile(id, expectedPackage)) {
                call.reject("The action is stale or the foreground app is not approved.");
                return;
            }
            JSObject result = new JSObject();
            result.put("selected", true);
            call.resolve(result);
        });
    }

    @PluginMethod public void selectPrompt(PluginCall call) {
        String id = call.getString("id");
        String expected = call.getString("expectedPackage");
        getActivity().runOnUiThread(() -> {
            if (!EyeNavOverlayService.selectGazePrompt(id, expected)) {
                call.reject("The consent prompt is stale or the foreground app changed.");
            } else call.resolve();
        });
    }

    @PluginMethod public void tap(PluginCall call) {
        String id = call.getString("id");
        String expected = call.getString("expectedPackage");
        getActivity().runOnUiThread(() -> {
            if (!EyeNavOverlayService.tapTile(id, expected)) {
                call.reject("The control is stale or the reported app is not approved.");
            } else call.resolve();
        });
    }

    @PluginMethod public void scrollGaze(PluginCall call) {
        String direction = call.getString("direction");
        String expected = call.getString("expectedPackage");
        getActivity().runOnUiThread(() -> {
            if (!EyeNavOverlayService.scrollByGaze(direction, expected)) {
                call.reject("Scrolling is paused, unavailable or the reported app changed.");
            } else call.resolve();
        });
    }

    @PluginMethod public void approveTarget(PluginCall call) {
        if (!EyeNavOverlayService.approveCurrentTarget()) {
            call.reject("There is no paused overlay session to approve.");
            return;
        }
        call.resolve();
    }

    @PluginMethod public void declineTarget(PluginCall call) {
        if (!EyeNavOverlayService.declineCurrentTarget()) {
            call.reject("There is no paused overlay session to decline.");
            return;
        }
        call.resolve();
    }

    // Workflow capabilities. Every method acts only on the app the user approved in the active
    // overlay session and resolves with { status, reason, ... } instead of rejecting on a policy
    // refusal, so a workflow can react to a paused or switched app. Overlay state is main-thread
    // owned, so each call hops to the main thread.

    private void onMain(PluginCall call, Runnable work) {
        android.app.Activity activity = getActivity();
        if (activity == null) { call.reject("Wink Wink, Nudge Nudge is not visible."); return; }
        activity.runOnUiThread(work);
    }

    @PluginMethod public void getForegroundSnapshot(PluginCall call) {
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(EyeNavAccessibilityService.getForegroundSnapshot(expected)));
    }

    @PluginMethod public void performNodeAction(PluginCall call) {
        String id = call.getString("id");
        String action = call.getString("action");
        if (id == null || action == null) { call.reject("A node id and action are required."); return; }
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(EyeNavAccessibilityService.performNodeAction(id, action, expected)));
    }

    @PluginMethod public void scroll(PluginCall call) {
        EyeNavNativeActions.Effect effect = EyeNavNativeActions.Effect.fromScrollDirection(call.getString("direction"));
        if (effect == null) { call.reject("Scroll direction must be \"up\" or \"down\"."); return; }
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(EyeNavAccessibilityService.performCoarseAction(effect, expected)));
    }

    @PluginMethod public void back(PluginCall call) {
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(EyeNavAccessibilityService.performCoarseAction(EyeNavNativeActions.Effect.BACK, expected)));
    }

    @PluginMethod public void setChoices(PluginCall call) {
        JSArray values = call.getArray("choices");
        if (values == null) { call.reject("A list of choices is required."); return; }
        List<String> ids = new ArrayList<>(), labels = new ArrayList<>();
        for (int i = 0; i < values.length(); i++) {
            JSONObject item = values.optJSONObject(i);
            Object id = item == null ? null : item.opt("id");
            Object label = item == null ? null : item.opt("label");
            if (!(id instanceof String) || !(label instanceof String)) { call.reject("Each choice needs a string id and label."); return; }
            ids.add((String) id);
            labels.add((String) label);
        }
        EyeNavNodePolicy.ChoiceResult checked = EyeNavNodePolicy.validateChoices(ids, labels);
        if (checked.error != null) { call.reject(checked.error); return; }
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(applyChoices(checked.choices, expected)));
    }

    @PluginMethod public void clearChoices(PluginCall call) {
        String expected = call.getString("expectedPackage");
        onMain(call, () -> call.resolve(applyChoices(new ArrayList<EyeNavNodePolicy.Choice>(), expected)));
    }

    private JSObject applyChoices(List<EyeNavNodePolicy.Choice> choices, String expected) {
        boolean shown = EyeNavOverlayService.setWorkflowChoices(choices, expected);
        JSObject out = EyeNavAccessibilityService.result(shown ? EyeNavNativeActions.Reason.NONE
                : EyeNavNativeActions.Reason.NOT_APPROVED, null, null);
        out.put("count", shown ? choices.size() : 0);
        return out;
    }

    private JSONArray getTiles(PluginCall call) {
        JSArray values = call.getArray("tiles");
        return values == null ? new JSONArray() : values;
    }

    private void emitCameraUnavailable(String message) {
        JSObject data = new JSObject();
        data.put("message", message);
        emit("cameraUnavailable", data);
    }

    @Override protected void handleOnDestroy() {
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }
}
