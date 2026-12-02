import Cocoa
import WebKit

final class ReefApp: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let saveURL: URL
    var desktopMode = false
    var drifting = false
    var waterSound = false
    var desktopAfterFullScreen = false
    var editorFrame = NSRect.zero
    var statusItem: NSStatusItem?
    var fishCatalog: [[String:String]] = []
    var closing = false
    var writeErrorShown = false
    init(saveURL: URL) { self.saveURL = saveURL; super.init() }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        var bootstrap = "window.savedTank=null;"
        if FileManager.default.fileExists(atPath: saveURL.path) {
            do {
                let data = try Data(contentsOf: saveURL)
                guard (try JSONSerialization.jsonObject(with: data)) is [String: Any] else {
                    throw CocoaError(.fileReadCorruptFile)
                }
                bootstrap = "window.savedTank=JSON.parse(atob('" + data.base64EncodedString() + "'));"
            } catch {
                bootstrap += "window.tankReadError=true;"
                try? FileManager.default.copyItem(at: saveURL, to: saveURL.deletingLastPathComponent().appendingPathComponent("unreadable-" + UUID().uuidString + ".json"))
            }
        }
        config.userContentController.addUserScript(WKUserScript(source: bootstrap, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.add(self, name: "tank")
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(AquariumFiles(), forURLScheme: "reefglass")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = NSColor(red: 0.05, green: 0.10, blue: 0.12, alpha: 1)
        let visible = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 800)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1280,visible.width*0.93), height: min(780,visible.height*0.90)),
                          styleMask: [.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView], backing: .buffered, defer: false)
        window.title = "Reefglass"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 620, height: 430)
        window.collectionBehavior = [.fullScreenPrimary]
        window.appearance = NSAppearance(named: .darkAqua)
        window.contentView = web
        window.delegate = self
        window.center()
        installMenu()
        web.load(URLRequest(url: URL(string: "reefglass://lagoon/index.html")!))
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func installMenu() {
        let menu = NSMenu()
        let appItem = NSMenuItem()
        menu.addItem(appItem)
        let appMenu = NSMenu()
        appItem.submenu = appMenu
        appMenu.addItem(withTitle: "About Reefglass", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Reefglass", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Reefglass", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let viewItem = NSMenuItem()
        menu.addItem(viewItem)
        let view = NSMenu(title: "View")
        viewItem.submenu = view
        let full = view.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        full.keyEquivalentModifierMask = [.control,.command]
        view.addItem(withTitle: "Minimize", action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        NSApp.mainMenu = menu
    }
    @objc func returnToWindow() { setDesktop(false) }
    @objc func toggleDrift() {
        web.callAsyncJavaScript("window.reefSetDrift(on)",arguments:["on":!drifting],in:nil,in:.page,completionHandler:nil)
    }
    @objc func toggleWaterSound() {
        web.callAsyncJavaScript("return await window.reefSetWaterSound(on)",arguments:["on":!waterSound],in:nil,in:.page,completionHandler:nil)
    }
    func updateDriftMenu() {
        let menu=statusItem?.menu
        menu?.item(withTitle:"Drifting Reef")?.state=drifting ? .on : .off
        for title in ["Add Fish","Add Invertebrate"] { menu?.item(withTitle:title)?.isHidden=drifting }
    }
    @objc func menuAddFish(_ sender: NSMenuItem) {
        guard let selection = sender.representedObject as? [String:String] else { return }
        web.callAsyncJavaScript("window.reefAddFish(type,stage)", arguments:selection, in:nil, in:.page, completionHandler:nil)
    }
    func setDesktop(_ on: Bool) {
        guard desktopMode != on else { return }
        if on && window.styleMask.contains(.fullScreen) {
            desktopAfterFullScreen = true
            window.toggleFullScreen(nil)
            return
        }
        let screen = window.screen ?? NSScreen.main
        desktopMode = on
        if on {
            editorFrame = window.frame
            window.styleMask = [.borderless]
            window.hasShadow = false
            window.ignoresMouseEvents = true
            window.collectionBehavior = [.canJoinAllSpaces,.stationary,.ignoresCycle]
            window.level = NSWindow.Level(rawValue:Int(CGWindowLevelForKey(.desktopWindow)) + 1)
            if let frame = screen?.frame { window.setFrame(frame,display:true) }
            window.orderFrontRegardless()
            let item = NSStatusBar.system.statusItem(withLength:NSStatusItem.squareLength)
            item.button?.image = NSImage(systemSymbolName:"fish",accessibilityDescription:"Reefglass aquarium")
            item.button?.toolTip = "Reefglass aquarium"
            let menu = NSMenu()
            menu.addItem(withTitle:"Drifting Reef",action:#selector(toggleDrift),keyEquivalent:"").target=self
            let sound=menu.addItem(withTitle:"Ocean Waves",action:#selector(toggleWaterSound),keyEquivalent:"")
            sound.target=self;sound.state=waterSound ? .on : .off
            menu.addItem(.separator())
            for (group,title) in [("fish","Add Fish"),("invertebrate","Add Invertebrate")] {
                let category = NSMenu(title:title)
                menu.addItem(withTitle:title,action:nil,keyEquivalent:"").submenu = category
                for stage in (group == "fish" ? ["young","mature"] : ["mature"]) {
                    let choices = group == "fish" ? NSMenu(title:stage.capitalized) : category
                    if group == "fish" {
                        category.addItem(withTitle:stage.capitalized,action:nil,keyEquivalent:"").submenu = choices
                    }
                    for entry in fishCatalog where entry["group"] == group {
                        guard let name = entry["name"], let type = entry["type"] else {continue}
                        let choice = choices.addItem(withTitle:name,action:#selector(menuAddFish(_:)),keyEquivalent:"")
                        choice.target = self
                        choice.representedObject = ["type":type,"stage":stage]
                    }
                }
            }
            menu.addItem(withTitle:"Open Aquarium Window",action:#selector(returnToWindow),keyEquivalent:"").target = self
            menu.addItem(.separator())
            menu.addItem(withTitle:"Quit Reefglass",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
            item.menu = menu
            statusItem = item
            updateDriftMenu()
        } else {
            if let item = statusItem { NSStatusBar.system.removeStatusItem(item); statusItem = nil }
            window.ignoresMouseEvents = false
            window.level = .normal
            window.collectionBehavior = [.fullScreenPrimary]
            window.styleMask = [.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView]
            window.titleVisibility = .hidden
            window.titlebarAppearsTransparent = true
            window.hasShadow = true
            window.setFrame(editorFrame,display:true)
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        if #available(macOS 14.0, *) {
            web.configuration.preferences.inactiveSchedulingPolicy = on ? .none : .throttle
        }
        web.evaluateJavaScript("window.desktopChanged(" + (on ? "true" : "false") + ")")
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if desktopMode { returnToWindow() }
        else { window?.makeKeyAndOrderFront(nil) }
        return true
    }
    func applicationDidChangeScreenParameters(_ notification: Notification) {
        if desktopMode, let frame = (window.screen ?? NSScreen.main)?.frame {
            window.setFrame(frame,display:true)
        }
    }
    func write(_ json: String) {
        do {
            try FileManager.default.createDirectory(at: saveURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data(json.utf8).write(to: saveURL, options: .atomic)
        } catch {
            NSLog("Reefglass save failed: %@", error.localizedDescription)
            if !writeErrorShown {
                web.evaluateJavaScript("notify('The tank could not be saved to disk.',8000)")
                writeErrorShown = true
            }
        }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let packet = message.body as? [String: Any], let type = packet["type"] as? String else { return }
        switch type {
        case "save":
            if let json = packet["value"] as? String { write(json) }
        case "catalog":
            fishCatalog = packet["value"] as? [[String:String]] ?? []
        case "drift":
            drifting=packet["value"] as? Bool ?? false
            updateDriftMenu()
        case "desktop": setDesktop(packet["value"] as? Bool ?? false)
        case "waterSound":
            waterSound=packet["value"] as? Bool ?? false
            statusItem?.menu?.item(withTitle:"Ocean Waves")?.state=waterSound ? .on : .off
        case "fullscreen": if !desktopMode {window.toggleFullScreen(nil)}
        case "immersive":
            let hide = packet["value"] as? Bool ?? false
            for button in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton] {
                window.standardWindowButton(button)?.isHidden = hide
            }
        default: break
        }
    }
    func windowDidEnterFullScreen(_ notification: Notification) { web.evaluateJavaScript("window.fullscreenChanged?.(true)") }
    func windowDidExitFullScreen(_ notification: Notification) {
        web.evaluateJavaScript("window.fullscreenChanged?.(false)")
        if desktopAfterFullScreen {
            desktopAfterFullScreen = false
            DispatchQueue.main.async { self.setDesktop(true) }
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard !closing, let view = web else { return .terminateNow }
        closing = true
        var answered = false
        func finish() {
            guard !answered else { return }
            answered = true
            sender.reply(toApplicationShouldTerminate: true)
        }
        view.evaluateJavaScript("window.reefSnapshot?.()") { value, _ in
            if let json = value as? String { self.write(json) }
            finish()
        }
        DispatchQueue.main.asyncAfter(deadline: .now()+1.5) { finish() }
        return .terminateLater
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        #if VERIFY
        fputs("Aquarium navigation failed: " + error.localizedDescription + "\n",stderr)
        exit(1)
        #else
        NSAlert(error:error).beginSheetModal(for:window)
        #endif
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame else { completionHandler(false); return }
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Possible predation"
        alert.informativeText = message
        alert.addButton(withTitle: "Cancel").keyEquivalent = "\u{1b}"
        alert.addButton(withTitle: "Add anyway")
        NSApp.activate(ignoringOtherApps: true)
        completionHandler(alert.runModal() == .alertSecondButtonReturn)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if VERIFY
        runReefVerification(self)
        #endif
    }
}

let fm = FileManager.default
let store = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Reefglass/tank.json")
#if VERIFY
let delegate = ReefApp(saveURL:URL(fileURLWithPath:ProcessInfo.processInfo.environment["REEF_TEST_DIR"]!).appendingPathComponent("tank.json"))
#else
let delegate = ReefApp(saveURL: store)
#endif
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
