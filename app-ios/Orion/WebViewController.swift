import UIKit
import WebKit

/// Affiche la page d'Orion AI et relie ses appels (window.SystemeNative) au code du téléphone.
final class WebViewController: UIViewController, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private(set) var web: WKWebView!
    private var bridge: Bridge!

    /// Script injecté avant la page : il crée window.SystemeNative, attendu par native.js.
    /// Les appels qui doivent répondre tout de suite passent par prompt() (seul moyen synchrone dans WebKit),
    /// les autres par un message ; les réponses reviennent par les fonctions window.__native….
    private static let shim = """
    (function(){
      if (window.SystemeNative) return;
      var sync = function(m, a){ var r = prompt("orion-sync:" + JSON.stringify({m: m, a: a})); return r == null ? "" : r; };
      var post = function(m, a){ window.webkit.messageHandlers.orion.postMessage({m: m, a: a}); };
      window.SystemeNative = {
        ios: true,
        hasKey: function(p){ return sync("hasKey", [p]) === "1"; },
        setKey: function(p, k){ sync("setKey", [p, k]); },
        clearKey: function(p){ sync("clearKey", [p]); },
        collerCle: function(p){ return sync("collerCle", [p]); },
        http: function(id, m, url, h, b, kp){ post("http", [id, m, url, h, b, kp]); },
        openUrl: function(u){ post("openUrl", [u]); },
        setReminders: function(j){ post("setReminders", [j]); },
        voices: function(){ return sync("voices", []); },
        speak: function(id, t, v, r, p){ post("speak", [id, t, v, r, p]); },
        stopSpeak: function(){ post("stopSpeak", []); },
        startListening: function(){ post("startListening", []); },
        stopListening: function(){ post("stopListening", []); },
        calList: function(id, a, b){ post("calList", [id, a, b]); },
        calInsert: function(id, j){ post("calInsert", [id, j]); },
        calUpdate: function(id, e, j){ post("calUpdate", [id, e, j]); },
        calDelete: function(id, e){ post("calDelete", [id, e]); },
        connecterOpenRouter: function(p){ post("orConnect", [p]); },
        notifier: function(t, b){ post("notifier", [t, b]); },
        etatNotifs: function(){ return sync("etatNotifs", []); },
        reglagesNotifs: function(k){ post("reglagesNotifs", [k]); },
        minimize: function(){}, quit: function(){}
      };
    })();
    """

    override func viewDidLoad() {
        super.viewDidLoad()
        let fond = UIColor(red: 4 / 255, green: 6 / 255, blue: 12 / 255, alpha: 1)
        view.backgroundColor = fond

        let config = WKWebViewConfiguration()
        let uc = WKUserContentController()
        uc.addUserScript(WKUserScript(source: Self.shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        uc.add(WeakHandler(self), name: "orion")
        config.userContentController = uc
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = fond
        web.scrollView.backgroundColor = fond
        web.allowsBackForwardNavigationGestures = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // La page reste dans la zone sûre (sous l'heure, au-dessus de la barre d'accueil).
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: g.topAnchor),
            web.bottomAnchor.constraint(equalTo: g.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        bridge = Bridge(host: self)

        guard let dossier = Bundle.main.url(forResource: "www", withExtension: nil) else {
            web.loadHTMLString("<body style='background:#04060c;color:#fff;font-family:sans-serif;padding:40px'>Dossier www manquant : lance prepare.sh avant de compiler.</body>", baseURL: nil)
            return
        }
        web.loadFileURL(dossier.appendingPathComponent("index.html"), allowingReadAccessTo: dossier)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    /// Appelle window.<fn>(…args) dans la page. Les arguments sont encodés en JSON (texte, nombres, booléens).
    func callJS(_ fn: String, _ args: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: args), let json = String(data: data, encoding: .utf8) else { return }
        let code = "window.\(fn) && window.\(fn).apply(null, \(json));"
        DispatchQueue.main.async { self.web.evaluateJavaScript(code, completionHandler: nil) }
    }

    // MARK: appels de la page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let body = message.body as? [String: Any], let m = body["m"] as? String else { return }
        bridge.handle(m, body["a"] as? [Any] ?? [])
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        if prompt.hasPrefix("orion-sync:"), frame.isMainFrame, frame.request.url?.isFileURL == true,
           let data = prompt.dropFirst("orion-sync:".count).data(using: .utf8),
           let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let m = o["m"] as? String {
            completionHandler(bridge.handleSync(m, o["a"] as? [Any] ?? []))
            return
        }
        completionHandler(nil)
    }

    // Boîtes de dialogue classiques de la page (alert / confirm).
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // MARK: navigation : la fenêtre n'affiche que la page d'Orion AI, les liens https s'ouvrent dehors.

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.isFileURL || url.absoluteString == "about:blank" { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        if url.scheme == "https" { UIApplication.shared.open(url) }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    // Si WebKit s'arrête (manque de mémoire), on recharge la page plutôt que de laisser un écran vide.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

/// Évite que la page garde l'écran en mémoire pour toujours (cycle de références avec WebKit).
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var cible: WKScriptMessageHandler?
    init(_ cible: WKScriptMessageHandler) { self.cible = cible }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        cible?.userContentController(c, didReceive: message)
    }
}
