import WebKit

#if canImport(UIKit)
typealias PreviewBitmap = UIImage
#else
typealias PreviewBitmap = NSImage
#endif

/// Keep a single ephemeral page alive, and only while a visible preview needs it.
@MainActor
final class PreviewRenderer: NSObject, WKNavigationDelegate {
    private static var occupied = false
    private let request: PreviewRequest
    private let page: WKWebView
    private var completion: CheckedContinuation<PreviewBitmap?, Never>?
    private var timeout: Task<Void, Never>?
    private var loading = true

    static func image(for request: PreviewRequest) async -> PreviewBitmap? {
        guard request.isValid else { return nil }
        let deadline = ContinuousClock.now.advanced(by: .seconds(10))
        guard await claim(until: deadline) else { return nil }
        defer { occupied = false }
        let library = await Task.detached(priority: .utility) { request.librarySource() }.value
        guard let library, !Task.isCancelled else { return nil }
        return await PreviewRenderer(request, library: library).run(until: deadline)
    }

    private static func claim(until deadline: ContinuousClock.Instant) async -> Bool {
        while occupied {
            guard ContinuousClock.now < deadline, !Task.isCancelled else { return false }
            try? await Task.sleep(for: .milliseconds(50))
        }
        guard !Task.isCancelled, ContinuousClock.now < deadline else { return false }
        occupied = true
        return true
    }

    private init(_ request: PreviewRequest, library: String) {
        self.request = request
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let engine = WKUserScript(source: library, injectionTime: .atDocumentEnd,
                                  forMainFrameOnly: true, in: .defaultClient)
        config.userContentController.addUserScript(engine)
        page = WKWebView(frame: CGRect(x: 0, y: 0, width: 1024, height: 1024), configuration: config)
        super.init()
        page.navigationDelegate = self
    }

    private func run(until deadline: ContinuousClock.Instant) async -> PreviewBitmap? {
        await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                completion = continuation
                timeout = Task {
                    try? await Task.sleep(until: deadline, clock: .continuous)
                    if !Task.isCancelled { finish(nil) }
                }
                page.loadHTMLString(PreviewScript.page, baseURL: nil)
            }
        } onCancel: {
            Task { @MainActor in self.finish(nil) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard loading, action.targetFrame?.isMainFrame == true,
              action.request.url?.absoluteString == "about:blank" else { return .cancel }
        loading = false
        return .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let script = PreviewScript.render(request.kind)
        webView.callAsyncJavaScript(script, arguments: request.arguments,
                                    in: nil, in: .defaultClient) { [weak self] result in
            self?.capture(try? result.get())
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        finish(nil)
    }

    private func capture(_ value: Any?) {
        guard completion != nil, let size = value as? [Double], size.count == 2,
              size.allSatisfy({ (25...1024).contains($0) }) else {
            finish(nil)
            return
        }
        let settings = WKSnapshotConfiguration()
        settings.rect = CGRect(x: 0, y: 0, width: size[0], height: size[1])
        settings.afterScreenUpdates = true
        page.takeSnapshot(with: settings) { [weak self] image, _ in
            self?.finish(image)
        }
    }

    private func finish(_ image: PreviewBitmap?) {
        guard let completion else { return }
        self.completion = nil
        timeout?.cancel()
        page.navigationDelegate = nil
        page.stopLoading()
        completion.resume(returning: image)
    }
}
