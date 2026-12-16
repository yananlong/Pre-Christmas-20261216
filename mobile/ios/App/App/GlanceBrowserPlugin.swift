import Capacitor
import UIKit
import WebKit

// The website is hosted in its own WKWebView: it has no Capacitor message
// handlers and cannot call the app bridge or read the model key.
@objc(GlanceBrowserPlugin)
public final class GlanceBrowserPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate, WKUIDelegate {
    public let identifier = "GlanceBrowserPlugin"
    public let jsName = "GlanceBrowser"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "frame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "navigate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "back", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "evaluate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise)
    ]
    private var browser: WKWebView?
    private var lifecycleObservers: [NSObjectProtocol] = []

    deinit {
        lifecycleObservers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    private func observeLifecycle() {
        guard lifecycleObservers.isEmpty else { return }
        let center = NotificationCenter.default
        lifecycleObservers.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.browser?.isHidden = true
            self?.notifyListeners("suspend", data: [:])
        })
        lifecycleObservers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("resume", data: [:])
        })
    }

    private func ensureBrowser() -> WKWebView? {
        if let browser = browser { return browser }
        guard let shell = bridge?.webView, let parent = shell.superview else { return nil }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isHidden = true
        view.isOpaque = true
        view.backgroundColor = .systemBackground
        view.translatesAutoresizingMaskIntoConstraints = true
        parent.insertSubview(view, aboveSubview: shell)
        browser = view
        observeLifecycle()
        view.load(URLRequest(url: URL(string: "https://www.wikipedia.org/")!))
        return view
    }

    private func matching(_ call: CAPPluginCall, _ view: WKWebView) -> Bool {
        guard let expected = call.getString("expectedUrl"),
              let current = view.url?.absoluteString,
              https(expected) != nil else { return false }
        return expected == current
    }
    private func https(_ text: String) -> URL? {
        guard let parts = URLComponents(string: text), parts.scheme?.lowercased() == "https",
              parts.host != nil, parts.user == nil, parts.password == nil else { return nil }
        return parts.url
    }

    @objc public func frame(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let shell = self.bridge?.webView, let parent = shell.superview, let view = self.ensureBrowser() else { call.reject("Browser unavailable"); return }
            let x = call.getDouble("x") ?? 0
            let y = call.getDouble("y") ?? 0
            let width = call.getDouble("width") ?? 0
            let height = call.getDouble("height") ?? 0
            guard [x, y, width, height].allSatisfy({ $0.isFinite }), width >= 0, height >= 0 else { call.reject("Invalid browser frame"); return }
            let cssRect = CGRect(x: CGFloat(x), y: CGFloat(y), width: CGFloat(width), height: CGFloat(height))
            let converted = shell.convert(cssRect, to: parent).intersection(parent.bounds)
            view.frame = converted.isNull || converted.isInfinite ? .zero : converted
            view.isHidden = !(call.getBool("visible") ?? false)
            call.resolve()
        }
    }

    @objc public func navigate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.ensureBrowser(), self.matching(call, view) else { call.reject("Page changed; start again"); return }
            guard let url = self.https(call.getString("url") ?? "") else { call.reject("Only HTTPS addresses are supported"); return }
            view.load(URLRequest(url: url)); call.resolve()
        }
    }

    @objc public func back(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.ensureBrowser(), self.matching(call, view) else { call.reject("Page changed; start again"); return }
            if view.canGoBack { view.goBack() }; call.resolve()
        }
    }

    @objc public func evaluate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.ensureBrowser(), self.matching(call, view) else { call.reject("Page changed; start again"); return }
            guard let script = call.getString("script") else { call.reject("No action provided"); return }
            guard script.utf8.count <= 16_384 else { call.reject("Action is too long"); return }
            view.evaluateJavaScript(script) { value, error in
                if let error = error { call.reject(error.localizedDescription); return }
                guard let result = value as? [String: Any] else { call.reject("The page did not return an action result"); return }
                call.resolve(["result": result])
            }
        }
    }

    @objc public func snapshot(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.ensureBrowser(), !view.isHidden, let url = view.url?.absoluteString,
                  self.https(url) != nil, !view.isLoading, view.bounds.width > 1, view.bounds.height > 1 else { call.reject("Wait for an HTTPS page to finish loading"); return }
            let config = WKSnapshotConfiguration()
            config.snapshotWidth = NSNumber(value: min(Double(view.bounds.width), 1280))
            view.takeSnapshot(with: config) { image, error in
                guard error == nil, view.url?.absoluteString == url,
                      let data = image?.jpegData(compressionQuality: 0.72) else { call.reject("Page changed or screenshot failed"); return }
                guard data.count <= 12 * 1024 * 1024 else { call.reject("Page screenshot is too large"); return }
                call.resolve(["url": url, "image": "data:image/jpeg;base64," + data.base64EncodedString()])
            }
        }
    }

    public func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url, https(url.absoluteString) != nil else { decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }
    public func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard let url = navigationResponse.response.url, https(url.absoluteString) != nil else { decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }
    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url?.absoluteString { notifyListeners("page", data: ["url": url]) }
    }
    public func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                        for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url, https(url.absoluteString) != nil {
            webView.load(navigationAction.request)
        }
        return nil
    }
    public func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                        initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                        decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // Gaze uses the app's local shell; arbitrary websites do not get its camera.
        decisionHandler(.deny)
    }
}

final class GlanceViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GlanceBrowserPlugin())
    }
}
