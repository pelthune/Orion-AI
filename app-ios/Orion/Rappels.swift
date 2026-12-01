import Foundation
import UserNotifications

/// Rappels programmés dans iOS : ils sonnent même quand l'app est fermée.
/// json = [{id, at (ms), title, body, repeat}] ; « repeat » = tous les jours à la même heure.
final class Rappels {
    private let cle = "orion-rappels"
    /// Dernier état connu de l'autorisation (lu à l'avance : la page le demande sans pouvoir attendre).
    private(set) var autorisees = true

    init() { actualiserEtat() }

    func actualiserEtat() {
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] s in
            self?.autorisees = s.authorizationStatus != .denied
        }
    }

    /// Alerte immédiate (l'app est en arrière-plan).
    func maintenant(titre: String, texte: String) {
        let c = UNMutableNotificationContent()
        c.title = titre.isEmpty ? "Orion AI" : titre
        c.body = texte
        c.sound = .default
        let centre = UNUserNotificationCenter.current()
        centre.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            guard ok else { return }
            centre.add(UNNotificationRequest(identifier: "alerte-" + UUID().uuidString, content: c, trigger: nil))
        }
    }

    func programmer(_ json: String) {
        guard let liste = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [[String: Any]] else { return }
        let centre = UNUserNotificationCenter.current()
        centre.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
            // On remplace tous les anciens rappels de l'app par la nouvelle liste.
            let anciens = UserDefaults.standard.stringArray(forKey: self.cle) ?? []
            centre.removePendingNotificationRequests(withIdentifiers: anciens)
            var ids: [String] = []
            let maintenant = Date()
            for r in liste.prefix(60) { // iOS garde au plus 64 rappels en attente
                guard let id = r["id"] as? String, let ms = (r["at"] as? NSNumber)?.doubleValue else { continue }
                let quand = Date(timeIntervalSince1970: ms / 1000)
                let repete = r["repeat"] as? Bool ?? false
                if !repete && quand <= maintenant { continue }
                let c = UNMutableNotificationContent()
                c.title = r["title"] as? String ?? "Orion AI"
                c.body = r["body"] as? String ?? ""
                c.sound = .default
                let comp = Calendar.current.dateComponents(repete ? [.hour, .minute] : [.year, .month, .day, .hour, .minute], from: quand)
                let declencheur = UNCalendarNotificationTrigger(dateMatching: comp, repeats: repete)
                centre.add(UNNotificationRequest(identifier: id, content: c, trigger: declencheur))
                ids.append(id)
            }
            UserDefaults.standard.set(ids, forKey: self.cle)
        }
    }
}
