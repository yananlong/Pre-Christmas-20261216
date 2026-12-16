package org.eyenav.mobile;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.view.PixelCopy;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;
import java.io.ByteArrayOutputStream;

// Separate WebView with no JavaScript interface or Capacitor bridge. Websites
// cannot reach the API key or privileged functions in the local app shell.
@CapacitorPlugin(name = "EyeNavBrowser")
public class EyeNavBrowserPlugin extends Plugin {
    private WebView browser;
    private boolean browserVisible;
    private boolean activityPaused;

    private boolean isHttps(String text) {
        try {
            Uri uri = Uri.parse(text);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
        } catch (Exception ignored) { return false; }
    }
    private boolean matches(PluginCall call) {
        String expected = call.getString("expectedUrl");
        return expected == null || expected.equals(browser.getUrl());
    }
    private WebView ensureBrowser() {
        if (browser != null) return browser;
        browser = new WebView(getContext());
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false);
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isHttps(request.getUrl().toString());
            }
            @Override public void onReceivedSslError(WebView view, android.webkit.SslErrorHandler handler,
                                                     android.net.http.SslError error) {
                handler.cancel();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (isHttps(url)) { JSObject info = new JSObject(); info.put("url", url); notifyListeners("page", info); }
            }
        });
        browser.setOverScrollMode(View.OVER_SCROLL_NEVER);
        browser.setVisibility(View.INVISIBLE);
        FrameLayout parent = getActivity().findViewById(android.R.id.content);
        parent.addView(browser, new FrameLayout.LayoutParams(1, 1));
        browser.loadUrl("https://www.wikipedia.org/");
        return browser;
    }
    private int boundedPx(float logical, float density, int min, int max) {
        if (Float.isNaN(logical) || Float.isInfinite(logical)) return min;
        double pixels = (double) logical * density;
        if (pixels <= min) return min;
        if (pixels >= max) return max;
        return (int) Math.round(pixels);
    }
    @PluginMethod public void frame(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView view = ensureBrowser();
            float density = getContext().getResources().getDisplayMetrics().density;
            int[] shellPosition = new int[2], parentPosition = new int[2];
            getBridge().getWebView().getLocationInWindow(shellPosition);
            ViewGroup parent = (ViewGroup) view.getParent();
            parent.getLocationInWindow(parentPosition);
            int maxWidth = Math.max(1, parent.getWidth());
            int maxHeight = Math.max(1, parent.getHeight());
            int width = boundedPx(call.getFloat("width", 0f), density, 1, maxWidth);
            int height = boundedPx(call.getFloat("height", 0f), density, 1, maxHeight);
            FrameLayout.LayoutParams layout = new FrameLayout.LayoutParams(width, height);
            int x = boundedPx(call.getFloat("x", 0f), density, -maxWidth, maxWidth);
            int y = boundedPx(call.getFloat("y", 0f), density, -maxHeight, maxHeight);
            layout.leftMargin = shellPosition[0] - parentPosition[0] + x;
            layout.topMargin = shellPosition[1] - parentPosition[1] + y;
            view.setLayoutParams(layout);
            browserVisible = call.getBoolean("visible", false);
            view.setVisibility(browserVisible && !activityPaused ? View.VISIBLE : View.INVISIBLE);
            call.resolve();
        });
    }
    @PluginMethod public void navigate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView view = ensureBrowser();
            if (!matches(call)) { call.reject("Page changed; start again"); return; }
            String url = call.getString("url", "");
            if (!isHttps(url)) { call.reject("Only HTTPS addresses are supported"); return; }
            view.loadUrl(url); call.resolve();
        });
    }
    @PluginMethod public void back(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView view = ensureBrowser();
            if (!matches(call)) { call.reject("Page changed; start again"); return; }
            if (view.canGoBack()) view.goBack();
            call.resolve();
        });
    }
    @PluginMethod public void evaluate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView view = ensureBrowser();
            if (!matches(call)) { call.reject("Page changed; start again"); return; }
            String script = call.getString("script");
            if (script == null) { call.reject("No action provided"); return; }
            view.evaluateJavascript(script, value -> {
                try { JSObject result = new JSObject(); result.put("result", new JSONObject(value)); call.resolve(result); }
                catch (Exception e) { call.reject("The page did not return an action result"); }
            });
        });
    }
    private void resolveImage(PluginCall call, Bitmap image, String url) {
        if (browser == null || !url.equals(browser.getUrl())) { image.recycle(); call.reject("Page changed during screenshot"); return; }
        int width = image.getWidth(), height = image.getHeight();
        if (width > 1280) {
            Bitmap scaled = Bitmap.createScaledBitmap(image, 1280, Math.max(1, height * 1280 / width), true);
            image.recycle(); image = scaled;
        }
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        boolean compressed = image.compress(Bitmap.CompressFormat.JPEG, 72, bytes);
        image.recycle();
        if (!compressed) { call.reject("Could not encode the browser screenshot"); return; }
        JSObject result = new JSObject();
        result.put("url", url);
        result.put("image", "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
        call.resolve(result);
    }
    @PluginMethod public void snapshot(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView view = ensureBrowser(); String url = view.getUrl();
            if (!view.isShown() || url == null || !isHttps(url) || view.getProgress() < 100 || view.getWidth() < 2 || view.getHeight() < 2) {
                call.reject("Wait for an HTTPS page to finish loading"); return;
            }
            Bitmap image = Bitmap.createBitmap(view.getWidth(), view.getHeight(), Bitmap.Config.ARGB_8888);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                int[] pos = new int[2]; view.getLocationInWindow(pos);
                Rect rect = new Rect(pos[0], pos[1], pos[0] + view.getWidth(), pos[1] + view.getHeight());
                try {
                    PixelCopy.request(getActivity().getWindow(), rect, image, status -> {
                        if (status == PixelCopy.SUCCESS) resolveImage(call, image, url);
                        else { image.recycle(); call.reject("Could not capture the browser"); }
                    }, new android.os.Handler(android.os.Looper.getMainLooper()));
                } catch (RuntimeException error) {
                    image.recycle(); call.reject("Could not capture the browser");
                }
            } else {
                view.draw(new Canvas(image)); resolveImage(call, image, url);
            }
        });
    }
    @Override protected void handleOnPause() {
        activityPaused = true;
        if (browser != null) {
            browser.setVisibility(View.INVISIBLE);
            browser.onPause();
        }
        super.handleOnPause();
    }
    @Override protected void handleOnResume() {
        super.handleOnResume();
        activityPaused = false;
        if (browser != null) {
            browser.onResume();
            browser.setVisibility(browserVisible ? View.VISIBLE : View.INVISIBLE);
        }
    }
    @Override protected void handleOnDestroy() {
        if (browser != null) {
            ViewGroup parent = (ViewGroup) browser.getParent();
            if (parent != null) parent.removeView(browser);
            browser.stopLoading();
            browser.destroy();
            browser = null;
            browserVisible = false;
        }
        super.handleOnDestroy();
    }
}
