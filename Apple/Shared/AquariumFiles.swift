import Foundation
import WebKit

// Give the bundled page and its textures one origin without running a server.
final class AquariumFiles: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.resourceURL!.appendingPathComponent("Aquarium").resolvingSymlinksInPath().standardizedFileURL
    let types = ["html":"text/html","js":"application/javascript","css":"text/css","webp":"image/webp"]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "lagoon" else { task.didFailWithError(URLError(.badURL)); return }
        let file = root.appendingPathComponent(String(url.path.dropFirst())).resolvingSymlinksInPath().standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let type = types[file.pathExtension] else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        do {
            let data = try Data(contentsOf:file)
            task.didReceive(URLResponse(url:url,mimeType:type,expectedContentLength:data.count,textEncodingName:type.hasPrefix("text/") ? "utf-8" : nil))
            task.didReceive(data)
            task.didFinish()
        } catch { task.didFailWithError(error) }
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
