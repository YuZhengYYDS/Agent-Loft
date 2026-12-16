import AppKit
import WebKit
import UniformTypeIdentifiers

@MainActor
final class Loft: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1350, height: 860),
                                  styleMask: [.titled, .closable, .resizable, .miniaturizable],
                                  backing: .buffered, defer: false)
    private let web = WKWebView()
    private let status = NSTextField(wrappingLabelWithString: "")
    private let spinner = NSProgressIndicator()
    private lazy var retry = NSButton(title: "重新连接", target: self, action: #selector(connect))
    private var service: LocalService?
    private var connecting = false
    private var downloads: [ObjectIdentifier: URL] = [:]

    func applicationDidFinishLaunching(_ notification: Notification) {
        makeMenus()
        window.title = "Agent Loft"
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 940, height: 660)
        window.tabbingMode = .disallowed
        if let screen = window.screen ?? NSScreen.main {
            let area = screen.visibleFrame.insetBy(dx: 12, dy: 12)
            let size = NSSize(width: min(area.width, window.frame.width),
                              height: min(area.height, window.frame.height))
            window.setFrame(NSRect(origin: area.origin, size: size), display: false)
        }
        window.center()
        window.setFrameAutosaveName("AgentLoftMain")
        let content = window.contentView!
        let icon = NSImageView(image: NSApp.applicationIconImage)
        icon.imageScaling = .scaleProportionallyUpOrDown
        icon.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        icon.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        let title = NSTextField(labelWithString: "Agent Loft")
        title.font = .systemFont(ofSize: 25, weight: .semibold)
        status.alignment = .center
        status.textColor = .secondaryLabelColor
        status.maximumNumberOfLines = 8
        spinner.style = .spinning
        spinner.controlSize = .small
        let stack = NSStackView(views: [icon, title, status, spinner, retry])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: content.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: content.centerYAnchor),
            status.widthAnchor.constraint(equalToConstant: 440),
            icon.widthAnchor.constraint(equalToConstant: 90),
            icon.heightAnchor.constraint(equalToConstant: 90),
        ])
        web.frame = content.bounds
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        content.addSubview(web)
        connect()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }

    private func makeMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = bar.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            return submenu
        }
        func add(_ menu: NSMenu, _ title: String, _ selector: String, _ key: String = "",
                 _ modifiers: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil) {
            let item = menu.addItem(withTitle: title, action: NSSelectorFromString(selector), keyEquivalent: key)
            item.keyEquivalentModifierMask = modifiers
            item.target = target
        }
        let app = menu("Agent Loft")
        add(app, "关于 Agent Loft", "orderFrontStandardAboutPanel:")
        app.addItem(.separator())
        add(app, "隐藏 Agent Loft", "hide:", "h")
        add(app, "隐藏其他", "hideOtherApplications:", "h", [.command, .option])
        add(app, "全部显示", "unhideAllApplications:")
        app.addItem(.separator())
        add(app, "退出 Agent Loft", "terminate:", "q")
        let edit = menu("编辑")
        add(edit, "撤销", "undo:", "z")
        add(edit, "重做", "redo:", "z", [.command, .shift])
        edit.addItem(.separator())
        add(edit, "剪切", "cut:", "x")
        add(edit, "拷贝", "copy:", "c")
        add(edit, "粘贴", "paste:", "v")
        add(edit, "全选", "selectAll:", "a")
        let view = menu("显示")
        add(view, "重新连接", "connect", "r", target: self)
        add(view, "在浏览器中打开", "openBrowser", target: self)
        view.addItem(.separator())
        add(view, "切换全屏", "toggleFullScreen:", "f", [.command, .control])
        let windows = menu("窗口")
        add(windows, "最小化", "performMiniaturize:", "m")
        add(windows, "缩放", "performZoom:")
        add(windows, "关闭窗口", "performClose:", "w")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    @objc private func openBrowser() {
        if let service { NSWorkspace.shared.open(service.url) }
    }

    @objc private func connect() {
        guard !connecting else { return }
        connecting = true
        web.isHidden = true
        status.stringValue = "正在连接本机服务…"
        spinner.isHidden = false
        spinner.startAnimation(nil)
        retry.isHidden = true
        guard let directory = Bundle.main.resourceURL?.appendingPathComponent("Backend") else {
            disconnected("应用缺少本地服务组件。请重新构建 Agent Loft。")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try LocalService.start(in: directory) }
            DispatchQueue.main.async {
                switch result {
                case .success(let local):
                    self.service = local
                    self.web.load(URLRequest(url: local.url, cachePolicy: .reloadIgnoringLocalCacheData,
                                             timeoutInterval: 15))
                case .failure(let error):
                    self.disconnected(error.localizedDescription)
                }
            }
        }
    }

    private func disconnected(_ reason: String) {
        connecting = false
        web.isHidden = true
        spinner.stopAnimation(nil)
        spinner.isHidden = true
        status.stringValue = reason
        retry.isHidden = false
        window.defaultButtonCell = retry.cell as? NSButtonCell
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard service?.isPage(webView.url) == true else { return }
        connecting = false
        spinner.stopAnimation(nil)
        window.defaultButtonCell = nil
        web.isHidden = false
        window.makeFirstResponder(web)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        let err = error as NSError
        // Exporting a blob can interrupt provisional navigation.
        if err.domain == NSURLErrorDomain && err.code == NSURLErrorCancelled { return }
        if err.domain == "WebKitErrorDomain" && err.code == 102 { return }
        disconnected("无法打开协作空间。\n" + error.localizedDescription)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        disconnected("窗口内容已停止响应，请重新连接本机服务。")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let service, let url = action.request.url else { return decisionHandler(.cancel) }
        if action.sourceFrame.isMainFrame && service.isPage(web.url) && service.isExport(url) {
            return decisionHandler(.download)
        }
        if action.targetFrame?.isMainFrame == true && service.isPage(url) {
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated && url.scheme == "https" && url.host != nil {
            NSWorkspace.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard response.isForMainFrame, service?.isPage(response.response.url) == true,
              (response.response as? HTTPURLResponse)?.statusCode == 200,
              response.response.mimeType == "text/html" else {
            decisionHandler(.cancel)
            disconnected("本机服务返回了意外的页面，请重新连接。")
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    // WebKit needs a fresh path immediately. Stage the blob privately, then let
    // the native save panel handle naming and overwrite confirmation.
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard service?.isExport(download.originalRequest?.url) == true else {
            return completionHandler(nil)
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false,
                                                    attributes: [.posixPermissions: 0o700])
            let file = folder.appendingPathComponent(LocalService.exportName(suggestedFilename))
            downloads[ObjectIdentifier(download)] = file
            completionHandler(file)
        } catch {
            completionHandler(nil)
            showError(error)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        do {
            let markdown = try Data(contentsOf: file)
            let panel = NSSavePanel()
            panel.title = "导出任务记录"
            panel.nameFieldStringValue = file.lastPathComponent
            panel.allowedContentTypes = [UTType(filenameExtension: "md") ?? .plainText]
            panel.canCreateDirectories = true
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, let url = panel.url else { return }
                do { try markdown.write(to: url, options: .atomic) } catch { self.showError(error) }
            }
        } catch { showError(error) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
            showError(error)
        }
    }

    private func showError(_ error: Error) {
        NSAlert(error: error).beginSheetModal(for: window)
    }
}

@main
enum AgentLoftApp {
    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = Loft()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
