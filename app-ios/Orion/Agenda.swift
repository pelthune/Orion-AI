import EventKit

/// Agenda du téléphone (comptes Google ajoutés dans Réglages › Calendrier compris).
/// Réponses : __nativeCal(id, ok, json) ; "permission" si l'accès est refusé.
final class Agenda {
    private weak var bridge: Bridge?
    private let store = EKEventStore()
    init(bridge: Bridge) { self.bridge = bridge }

    private func repondre(_ id: String, _ ok: Bool, _ json: String) { bridge?.js("__nativeCal", [id, ok, json]) }

    /// Demande l'accès complet à l'agenda si besoin, puis lance l'action.
    private func avecAcces(_ id: String, _ action: @escaping () -> Void) {
        let statut = EKEventStore.authorizationStatus(for: .event)
        let ok: Bool
        if #available(iOS 17.0, *) { ok = statut == .fullAccess } else { ok = statut == .authorized }
        if ok { DispatchQueue.global().async(execute: action); return }
        if statut == .denied || statut == .restricted { repondre(id, false, "permission"); return }
        let suite: (Bool, Error?) -> Void = { [weak self] accorde, _ in
            guard let self = self else { return }
            if accorde {
                self.bridge?.js("__nativePerm", ["CALENDAR", true])
                DispatchQueue.global().async(execute: action)
            } else { self.repondre(id, false, "permission") }
        }
        if #available(iOS 17.0, *) { store.requestFullAccessToEvents(completion: suite) }
        else { store.requestAccess(to: .event, completion: suite) }
    }

    private static func repetitif(_ e: EKEvent) -> Bool { e.hasRecurrenceRules || e.isDetached }

    func lister(id: String, debut: Double, fin: Double) {
        avecAcces(id) { [weak self] in
            guard let self = self else { return }
            let a = Date(timeIntervalSince1970: debut / 1000), b = Date(timeIntervalSince1970: fin / 1000)
            let evs = self.store.events(matching: self.store.predicateForEvents(withStart: a, end: b, calendars: nil))
                .sorted { $0.startDate < $1.startDate }.prefix(40)
            let out: [[String: Any]] = evs.map { (e: EKEvent) -> [String: Any] in
                var fin = e.endDate.timeIntervalSince1970 * 1000
                // Journée entière : EventKit finit à 23:59:59 ; la page attend le lendemain à minuit.
                if e.isAllDay { fin = (Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: e.endDate)) ?? e.endDate).timeIntervalSince1970 * 1000 }
                return ["titre": e.title ?? "", "debut": Agenda.msJournee(e.startDate, e.isAllDay), "fin": e.isAllDay ? Agenda.msJournee(Date(timeIntervalSince1970: fin / 1000), true) : fin,
                        "journee": e.isAllDay, "lieu": e.location ?? "", "id": e.eventIdentifier ?? "",
                        "modifiable": e.calendar.allowsContentModifications, "repetitif": Agenda.repetitif(e)]
            }
            let data = (try? JSONSerialization.data(withJSONObject: out)) ?? Data("[]".utf8)
            self.repondre(id, true, String(data: data, encoding: .utf8) ?? "[]")
        }
    }

    /// Journée entière : la page compte en jours « UTC » (minuit UTC) ; EventKit en jours locaux.
    private static func msJournee(_ d: Date, _ journee: Bool) -> Double {
        guard journee else { return d.timeIntervalSince1970 * 1000 }
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        return (utc.date(from: c) ?? d).timeIntervalSince1970 * 1000
    }
    private static func dateJournee(_ ms: Double) -> Date {
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        let c = utc.dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: ms / 1000))
        return Calendar.current.date(from: c) ?? Date(timeIntervalSince1970: ms / 1000)
    }

    /// Place un début et une fin (ms) sur l'événement, en gérant les journées entières.
    private static func horaires(_ e: EKEvent, debut: Double, fin: Double, journee: Bool) {
        e.isAllDay = journee
        if journee {
            let a = dateJournee(debut)
            var b = dateJournee(fin)
            if b <= a { b = Calendar.current.date(byAdding: .day, value: 1, to: a) ?? a }
            e.startDate = a
            e.endDate = b.addingTimeInterval(-1) // fin exclusive (minuit) → dernière seconde du jour précédent
        } else {
            e.startDate = Date(timeIntervalSince1970: debut / 1000)
            e.endDate = Date(timeIntervalSince1970: max(fin, debut + 60_000) / 1000)
        }
    }

    private static func objet(_ json: String) -> [String: Any] {
        (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any] ?? [:]
    }

    func ajouter(id: String, json: String) {
        avecAcces(id) { [weak self] in
            guard let self = self else { return }
            let o = Agenda.objet(json)
            guard let cal = self.store.defaultCalendarForNewEvents else { self.repondre(id, false, "Aucun agenda modifiable trouvé sur ce téléphone."); return }
            let e = EKEvent(eventStore: self.store)
            e.calendar = cal
            e.title = o["titre"] as? String ?? "Rendez-vous"
            let debut = (o["debut"] as? NSNumber)?.doubleValue ?? Date().timeIntervalSince1970 * 1000
            let fin = (o["fin"] as? NSNumber)?.doubleValue ?? debut + 3_600_000
            Agenda.horaires(e, debut: debut, fin: fin, journee: o["journee"] as? Bool ?? false)
            if let l = o["lieu"] as? String, !l.isEmpty { e.location = l }
            if let n = o["notes"] as? String, !n.isEmpty { e.notes = n }
            e.addAlarm(EKAlarm(relativeOffset: -30 * 60))
            do { try self.store.save(e, span: .thisEvent, commit: true); self.repondre(id, true, "{}") }
            catch { self.repondre(id, false, "L'agenda a refusé l'ajout : " + error.localizedDescription) }
        }
    }

    /// Vérifie qu'un rendez-vous peut être changé. Les rendez-vous répétitifs sont exclus : un changement toucherait la série.
    private func modifiable(_ id: String, _ ref: String) -> EKEvent? {
        guard let e = store.event(withIdentifier: ref) else { repondre(id, false, "Rendez-vous introuvable : relis l'agenda pour avoir son identifiant."); return nil }
        if !e.calendar.allowsContentModifications { repondre(id, false, "Ce rendez-vous est dans un agenda en lecture seule : il ne peut pas être modifié."); return nil }
        if Agenda.repetitif(e) { repondre(id, false, "C'est un rendez-vous répétitif : modifie-le directement dans ton agenda, pour choisir entre cette date et toute la série."); return nil }
        return e
    }

    func modifier(id: String, evenement: String, json: String) {
        avecAcces(id) { [weak self] in
            guard let self = self, let e = self.modifiable(id, evenement) else { return }
            let o = Agenda.objet(json)
            if let t = o["titre"] as? String { e.title = t }
            if let l = o["lieu"] as? String { e.location = l }
            if let n = o["notes"] as? String { e.notes = n }
            if o["debut"] != nil || o["journee"] != nil {
                let journee = o["journee"] as? Bool ?? e.isAllDay
                let ancienDebut = e.startDate.timeIntervalSince1970 * 1000, ancienneFin = e.endDate.timeIntervalSince1970 * 1000
                let debut = (o["debut"] as? NSNumber)?.doubleValue ?? ancienDebut
                // Sans nouvelle fin, la durée d'origine est gardée.
                let fin = (o["fin"] as? NSNumber)?.doubleValue ?? debut + max(60_000, ancienneFin - ancienDebut)
                Agenda.horaires(e, debut: debut, fin: fin, journee: journee)
            } else if let f = (o["fin"] as? NSNumber)?.doubleValue {
                Agenda.horaires(e, debut: e.startDate.timeIntervalSince1970 * 1000, fin: f, journee: e.isAllDay)
            }
            do { try self.store.save(e, span: .thisEvent, commit: true); self.repondre(id, true, "{}") }
            catch { self.repondre(id, false, "L'agenda a refusé la modification : " + error.localizedDescription) }
        }
    }

    func supprimer(id: String, evenement: String) {
        avecAcces(id) { [weak self] in
            guard let self = self, let e = self.modifiable(id, evenement) else { return }
            do { try self.store.remove(e, span: .thisEvent, commit: true); self.repondre(id, true, "{}") }
            catch { self.repondre(id, false, "L'agenda a refusé la suppression : " + error.localizedDescription) }
        }
    }
}
