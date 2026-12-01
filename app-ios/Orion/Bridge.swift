import UIKit
import Security

/// Fournisseur d'IA : nom de la clé dans le coffre, seul serveur autorisé à la recevoir, en-tête utilisé.
struct Fournisseur {
    let cle: String
    let hote: String
    let entete: String
    let prefixe: String

    /// « anthropic:ab12cd » désigne la clé Anthropic du profil ab12cd : chaque profil a ses propres clés.
    static func de(_ p: String) -> Fournisseur? {
        let parts = p.split(separator: ":", maxSplits: 1).map(String.init)
        let base = parts.first ?? ""
        var suffixe = ""
        if parts.count == 2 {
            guard parts[1].range(of: "^[A-Za-z0-9]{1,24}$", options: .regularExpression) != nil else { return nil }
            suffixe = "_" + parts[1]
        }
        switch base {
        case "anthropic": return Fournisseur(cle: "anthropic_api_key" + suffixe, hote: "api.anthropic.com", entete: "x-api-key", prefixe: "")
        case "gemini": return Fournisseur(cle: "gemini_api_key" + suffixe, hote: "generativelanguage.googleapis.com", entete: "x-goog-api-key", prefixe: "")
        case "openrouter": return Fournisseur(cle: "openrouter_api_key" + suffixe, hote: "openrouter.ai", entete: "Authorization", prefixe: "Bearer ")
        // Offres gratuites au format compatible OpenAI. « geminilibre » réutilise la clé Google.
        case "geminilibre": return Fournisseur(cle: "gemini_api_key" + suffixe, hote: "generativelanguage.googleapis.com", entete: "Authorization", prefixe: "Bearer ")
        case "groq": return Fournisseur(cle: "groq_api_key" + suffixe, hote: "api.groq.com", entete: "Authorization", prefixe: "Bearer ")
        case "mistral": return Fournisseur(cle: "mistral_api_key" + suffixe, hote: "api.mistral.ai", entete: "Authorization", prefixe: "Bearer ")
        case "cohere": return Fournisseur(cle: "cohere_api_key" + suffixe, hote: "api.cohere.ai", entete: "Authorization", prefixe: "Bearer ")
        case "nvidia": return Fournisseur(cle: "nvidia_api_key" + suffixe, hote: "integrate.api.nvidia.com", entete: "Authorization", prefixe: "Bearer ")
        default: return nil
        }
    }

    /// Seuls serveurs que l'app a le droit de contacter : les fournisseurs d'IA et les projets Supabase (synchro).
    static func hoteAutorise(_ h: String) -> Bool {
        let h = h.lowercased()
        let fixes = ["api.anthropic.com", "generativelanguage.googleapis.com", "openrouter.ai", "api.groq.com", "api.mistral.ai", "api.cohere.ai", "integrate.api.nvidia.com"]
        return fixes.contains(h) || h.range(of: "^[a-z0-9-]{1,63}\\.supabase\\.co$", options: .regularExpression) != nil
    }

    /// Refuse un mauvais copier-coller, et surtout la clé d'un AUTRE fournisseur (elle partirait au mauvais serveur).
    static func cleValide(_ base: String, _ k: String) -> Bool {
        func re(_ motif: String) -> Bool { k.range(of: motif, options: .regularExpression) != nil }
        switch base {
        case "anthropic": return re("^sk-ant-[A-Za-z0-9_\\-]{20,300}$")
        case "openrouter": return re("^sk-or-[A-Za-z0-9_\\-]{20,300}$")
        case "groq": return re("^gsk_[A-Za-z0-9]{20,300}$")
        case "nvidia": return re("^nvapi-[A-Za-z0-9_\\-]{20,300}$")
        default: break
        }
        if ["sk-ant-", "sk-or-", "gsk_", "nvapi-"].contains(where: { k.hasPrefix($0) }) { return false }
        if base.hasPrefix("gemini") { return re("^[A-Za-z0-9_.\\-]{30,300}$") }
        return !k.hasPrefix("AIza") && re("^[A-Za-z0-9_.\\-]{20,300}$")
    }
}

/// Coffre des clés API : trousseau d'Apple, lisible seulement par cette app et sur ce téléphone.
enum Coffre {
    private static let service = "app.lesysteme.cles"
    private static func requete(_ nom: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: nom]
    }
    static func lire(_ nom: String) -> String {
        var q = requete(nom)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var res: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &res) == errSecSuccess, let d = res as? Data else { return "" }
        return String(data: d, encoding: .utf8) ?? ""
    }
    static func ecrire(_ nom: String, _ valeur: String) {
        SecItemDelete(requete(nom) as CFDictionary)
        if valeur.isEmpty { return }
        var q = requete(nom)
        q[kSecValueData as String] = Data(valeur.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
}

/// Reçoit les appels de la page et les répartit entre les services du téléphone.
final class Bridge: NSObject, URLSessionTaskDelegate {
    weak var host: WebViewController?
    private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
    private lazy var agenda = Agenda(bridge: self)
    private lazy var voix = Voix(bridge: self)
    private lazy var rappels = Rappels()
    private lazy var openRouter = ConnexionOpenRouter(bridge: self)

    init(host: WebViewController) { self.host = host }

    func js(_ fn: String, _ args: [Any]) { host?.callJS(fn, args) }

    // Appels qui répondent tout de suite.
    func handleSync(_ m: String, _ a: [Any]) -> String {
        let s = { (i: Int) -> String in a.count > i ? (a[i] as? String ?? "") : "" }
        switch m {
        case "hasKey":
            guard let f = Fournisseur.de(s(0)) else { return "0" }
            return Coffre.lire(f.cle).isEmpty ? "0" : "1"
        case "setKey":
            if let f = Fournisseur.de(s(0)) { Coffre.ecrire(f.cle, s(1).trimmingCharacters(in: .whitespacesAndNewlines)) }
            return ""
        case "clearKey":
            if let f = Fournisseur.de(s(0)) { Coffre.ecrire(f.cle, "") }
            return ""
        case "collerCle":
            // La clé passe du presse-papiers au coffre sans jamais être montrée à la page.
            guard let f = Fournisseur.de(s(0)) else { return "format" }
            let k = (UIPasteboard.general.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if k.isEmpty { return "vide" }
            let base = s(0).split(separator: ":").first.map(String.init) ?? ""
            if !Fournisseur.cleValide(base, k) { return "format" }
            Coffre.ecrire(f.cle, k)
            return "ok"
        case "voices":
            return voix.listeJSON()
        case "etatNotifs":
            rappels.actualiserEtat()
            return "{\"notif\":\(rappels.autorisees ? "true" : "false"),\"exact\":true}"
        default:
            return ""
        }
    }

    // Appels qui répondent plus tard (fonctions window.__native… de la page).
    func handle(_ m: String, _ a: [Any]) {
        let s = { (i: Int) -> String in a.count > i ? (a[i] as? String ?? "") : "" }
        let d = { (i: Int) -> Double in a.count > i ? ((a[i] as? NSNumber)?.doubleValue ?? 0) : 0 }
        switch m {
        case "http": http(id: s(0), methode: s(1), url: s(2), entetesJSON: s(3), corps: s(4), fournisseur: s(5))
        case "openUrl":
            if let u = URL(string: s(0)), u.scheme == "https" { DispatchQueue.main.async { UIApplication.shared.open(u) } }
        case "setReminders": rappels.programmer(s(0))
        case "notifier": rappels.maintenant(titre: s(0), texte: s(1))
        case "reglagesNotifs":
            if let u = URL(string: UIApplication.openSettingsURLString) { DispatchQueue.main.async { UIApplication.shared.open(u) } }
        case "speak": voix.parler(id: s(0), texte: s(1), nom: s(2), vitesse: d(3), hauteur: d(4))
        case "stopSpeak": voix.taire()
        case "startListening": voix.ecouter()
        case "stopListening": voix.arreterEcoute()
        case "calList": agenda.lister(id: s(0), debut: d(1), fin: d(2))
        case "calInsert": agenda.ajouter(id: s(0), json: s(1))
        case "calUpdate": agenda.modifier(id: s(0), evenement: s(1), json: s(2))
        case "calDelete": agenda.supprimer(id: s(0), evenement: s(1))
        case "orConnect": openRouter.demarrer(fournisseur: s(0))
        default: break
        }
    }

    // MARK: réseau

    /// Requête vers un serveur autorisé. Si une clé est demandée, elle est ajoutée ici : la page ne la voit jamais,
    /// et elle n'est envoyée qu'au serveur officiel de ce fournisseur. Réponse : __nativeHttp(id, statut, texte).
    private func http(id: String, methode: String, url: String, entetesJSON: String, corps: String, fournisseur: String) {
        func fini(_ statut: Int, _ texte: String) { js("__nativeHttp", [id, statut, texte]) }
        guard let u = URL(string: url), u.scheme == "https", let hote = u.host, Fournisseur.hoteAutorise(hote) else {
            fini(-1, "serveur non autorisé"); return
        }
        var req = URLRequest(url: u, timeoutInterval: 180)
        req.httpMethod = methode.isEmpty ? "GET" : methode
        if let d = entetesJSON.data(using: .utf8), let h = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] {
            for (k, v) in h { req.setValue("\(v)", forHTTPHeaderField: k) }
        }
        if !fournisseur.isEmpty {
            guard let f = Fournisseur.de(fournisseur) else { fini(-1, "fournisseur inconnu"); return }
            guard f.hote == hote.lowercased() else { fini(-1, "clé réservée à " + f.hote); return }
            let cle = Coffre.lire(f.cle)
            if cle.isEmpty { fini(-2, "no_key"); return }
            req.setValue(f.prefixe + cle, forHTTPHeaderField: f.entete)
        }
        if !corps.isEmpty { req.httpBody = Data(corps.utf8) }
        session.dataTask(with: req) { data, rep, err in
            if err != nil { fini(-1, err!.localizedDescription); return }
            let statut = (rep as? HTTPURLResponse)?.statusCode ?? -1
            fini(statut, data.flatMap { String(data: $0, encoding: .utf8) } ?? "")
        }.resume()
    }

    // Aucune redirection : une clé ne doit jamais suivre vers un autre serveur.
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
