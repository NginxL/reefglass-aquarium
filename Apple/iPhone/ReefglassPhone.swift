import SwiftUI
import UIKit
import WebKit

@main
struct ReefglassPhone: App {
    var body: some Scene {
        WindowGroup {
            PhoneAquarium()
                .ignoresSafeArea()
                .statusBarHidden()
                .preferredColorScheme(.dark)
        }
    }
}

private struct PhoneAquarium: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> AquariumController { AquariumController() }
    func updateUIViewController(_ uiViewController: AquariumController, context: Context) {}
    static func dismantleUIViewController(_ controller: AquariumController, coordinator: ()) {
        controller.detach()
    }
}

private final class AquariumController: UIViewController, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    private var web: WKWebView!
    private let saveKey = "Reefglass.collection.v2"
    private let reefURL = URL(string: "reefglass://lagoon/index.html")!
    private let privacyURL = URL(string: "https://github.com/opethlike/reefglass-aquarium/blob/main/Aquarium/PrivacyPolicy.txt")!

    func detach() {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "tank")
        NotificationCenter.default.removeObserver(self)
    }

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsInlineMediaPlayback = true
        configuration.websiteDataStore = .nonPersistent()
        configuration.setURLSchemeHandler(AquariumFiles(), forURLScheme: "reefglass")
        configuration.userContentController.add(self, name: "tank")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.03, green: 0.12, blue: 0.15, alpha: 1)
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        view = web
        loadReef()
    }

    private func loadReef() {
        var script = "window.reefPlatform='iphone';"
        if let json = UserDefaults.standard.string(forKey: saveKey) {
            let encoded = Data(json.utf8).base64EncodedString()
            script += "window.savedTank=JSON.parse(atob('\(encoded)'));"
        }
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.load(URLRequest(url: reefURL))
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let notifications = NotificationCenter.default
        notifications.addObserver(self, selector: #selector(pauseReef), name: UIApplication.willResignActiveNotification, object: nil)
        notifications.addObserver(self, selector: #selector(resumeReef), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc private func pauseReef() {
        UIApplication.shared.isIdleTimerDisabled = false
        web.evaluateJavaScript("window.reefPhoneActivity?.(false)")
    }

    @objc private func resumeReef() {
        UIApplication.shared.isIdleTimerDisabled = true
        web.evaluateJavaScript("window.reefPhoneActivity?.(true)")
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = UIApplication.shared.applicationState == .active
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let packet = message.body as? [String: Any] else { return }
        switch packet["type"] as? String {
        case "save":
            if let json = packet["value"] as? String { UserDefaults.standard.set(json, forKey: saveKey) }
        case "privacy":
            showPrivacyPolicy()
        default:
            break
        }
    }

    private func showPrivacyPolicy() {
        guard presentedViewController == nil, view.window != nil else { return }
        let fileURL = Bundle.main.url(forResource: "PrivacyPolicy", withExtension: "txt", subdirectory: "Aquarium")
        let policy = fileURL.flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        let alert = UIAlertController(title: "Privacy Policy", message: policy, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Done", style: .cancel))
        alert.addAction(UIAlertAction(title: "Read Online", style: .default) { [privacyURL] _ in
            UIApplication.shared.open(privacyURL)
        })
        present(alert, animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadReef() }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame, presentedViewController == nil, view.window != nil else { completionHandler(false); return }
        let alert = UIAlertController(title: "Possible predation", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "Add anyway", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}
