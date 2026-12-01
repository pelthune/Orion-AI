import UIKit
import Network
import SafariServices
import CryptoKit
import Security

/// Connexion à OpenRouter sans copier-coller (méthode PKCE) :
/// la page d'OpenRouter s'ouvre dans l'app, puis revient sur une adresse locale du téléphone, ouverte quelques minutes.
/// Réponse : __nativeOrAuth(message) ; message vide = clé enregistrée.
final class ConnexionOpenRouter: NSObject, SFSafariViewControllerDelegate {
    private weak var bridge: Bridge?
    private var ecoute: NWListener?
    private var navigateur: SFSafariViewController?
    private var secret = "", etat = "", fournisseur = ""
    private var termine = true
    private let echec = "La connexion n'a pas abouti : recommence."

    init(bridge: Bridge) { self.bridge = bridge }

    private static func aleatoire() -> String {
        var b = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, b.count, &b)
        return b64url(Data(b))
    }
    private static func b64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    func demarrer(fournisseur p: String) {
        DispatchQueue.main.async {
            guard p.split(separator: ":").first == "openrouter", Fournisseur.de(p) != nil else { return }
            self.finir(self.echec, fermer: true) // une tentative précédente est abandonnée
            self.fournisseur = p
            self.secret = Self.aleatoire()
            self.etat = Self.aleatoire()
            self.termine = false
            do {
                let params = NWParameters.tcp
                params.requiredInterfaceType = .loopback // accessible seulement depuis ce téléphone (IPv4 et IPv6)
                let l = try NWListener(using: params)
                l.newConnectionHandler = { [weak self] c in self?.recevoir(c) }
                l.stateUpdateHandler = { [weak self] s in
                    guard let self = self else { return }
                    if case .ready = s, let port = l.port?.rawValue { DispatchQueue.main.async { self.ouvrir(port: port) } }
                    if case .failed = s { DispatchQueue.main.async { self.finir(self.echec, fermer: true) } }
                }
                l.start(queue: .main)
                self.ecoute = l
                DispatchQueue.main.asyncAfter(deadline: .now() + 600) { [weak self] in
                    if let self = self, self.ecoute === l { self.finir(self.echec, fermer: true) }
                }
            } catch { self.finir(self.echec, fermer: false) }
        }
    }

    private func ouvrir(port: UInt16) {
        let defi = Self.b64url(Data(SHA256.hash(data: Data(secret.utf8))))
        var c = URLComponents(string: "https://openrouter.ai/auth")!
        c.queryItems = [URLQueryItem(name: "callback_url", value: "http://localhost:\(port)/orion"),
                        URLQueryItem(name: "code_challenge", value: defi),
                        URLQueryItem(name: "code_challenge_method", value: "S256"),
                        URLQueryItem(name: "state", value: etat),
                        URLQueryItem(name: "key_label", value: "Orion AI")]
        guard let url = c.url, let haut = bridge?.host else { finir(echec, fermer: false); return }
        let s = SFSafariViewController(url: url)
        s.delegate = self
        s.dismissButtonStyle = .cancel
        navigateur = s
        haut.present(s, animated: true)
    }

    // L'utilisateur a fermé la page sans aller au bout.
    func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        navigateur = nil
        finir("Connexion annulée.", fermer: false)
    }

    private func recevoir(_ c: NWConnection) {
        c.start(queue: .main)
        c.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data, _, _, _ in
            guard let self = self else { c.cancel(); return }
            let premiere = data.flatMap { String(data: $0, encoding: .utf8) }?.components(separatedBy: "\r\n").first ?? ""
            let mots = premiere.split(separator: " ")
            let u = mots.count > 1 ? URLComponents(string: "http://localhost" + String(mots[1])) : nil
            let q = { (n: String) in u?.queryItems?.first { $0.name == n }?.value }
            guard !self.termine, let u = u, u.path == "/orion", q("state") == self.etat else {
                self.repondre(c, "404 Not Found", "Page inconnue."); return
            }
            guard let code = q("code") else {
                self.repondre(c, "200 OK", "Connexion annulée.")
                self.finir("Connexion refusée sur OpenRouter.", fermer: true); return
            }
            self.termine = true // un seul échange par tentative
            self.echanger(code) { ok in
                self.repondre(c, "200 OK", ok ? "C'est connecté ! Retourne dans Orion AI." : "La connexion n'a pas abouti.")
                self.termine = false
                self.finir(ok ? "" : self.echec, fermer: true)
            }
        }
    }

    private func repondre(_ c: NWConnection, _ statut: String, _ message: String) {
        let page = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Orion AI</title>"
            + "<body style='font-family:sans-serif;background:#04060c;color:#dcefff;text-align:center;padding:60px 20px'><h2>\(message)</h2>"
        let corps = Data(page.utf8)
        let tete = "HTTP/1.1 \(statut)\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: \(corps.count)\r\nConnection: close\r\n\r\n"
        c.send(content: Data(tete.utf8) + corps, completion: .contentProcessed { _ in c.cancel() })
    }

    /// Échange le code reçu contre une clé (preuve PKCE : seul ce téléphone connaît le secret).
    private func echanger(_ code: String, _ fin: @escaping (Bool) -> Void) {
        var req = URLRequest(url: URL(string: "https://openrouter.ai/api/v1/auth/keys")!, timeoutInterval: 30)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["code": code, "code_verifier": secret, "code_challenge_method": "S256"])
        URLSession(configuration: .ephemeral).dataTask(with: req) { [weak self] data, rep, _ in
            DispatchQueue.main.async {
                guard let self = self, (rep as? HTTPURLResponse)?.statusCode == 200,
                      let d = data, let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any],
                      let cle = o["key"] as? String, let f = Fournisseur.de(self.fournisseur) else { fin(false); return }
                Coffre.ecrire(f.cle, cle)
                fin(true)
            }
        }.resume()
    }

    private func finir(_ message: String, fermer: Bool) {
        let avait = ecoute != nil
        ecoute?.cancel(); ecoute = nil
        termine = true
        if fermer, let n = navigateur { navigateur = nil; n.dismiss(animated: true) }
        if avait { bridge?.js("__nativeOrAuth", [message]) }
    }
}
