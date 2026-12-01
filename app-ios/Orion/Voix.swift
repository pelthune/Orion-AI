import AVFoundation
import Speech

/// Voix d'Orion (synthèse vocale d'Apple) et micro (dictée en français).
/// Réponses : __nativeSpeak(id, "start"|"end") et __nativeDict(type, texte).
final class Voix: NSObject, AVSpeechSynthesizerDelegate {
    private weak var bridge: Bridge?
    private let synth = AVSpeechSynthesizer()
    private var idsParPhrase: [ObjectIdentifier: String] = [:]

    private let reco = SFSpeechRecognizer(locale: Locale(identifier: "fr-FR"))
    private let moteur = AVAudioEngine()
    private var demande: SFSpeechAudioBufferRecognitionRequest?
    private var tache: SFSpeechRecognitionTask?
    private var silence: Timer?
    private var dernierTexte = ""
    private var fini = true

    init(bridge: Bridge) {
        self.bridge = bridge
        super.init()
        synth.delegate = self
    }

    // MARK: voix

    /// Nom affiché : nom de la voix, « (améliorée) » pour les voix de meilleure qualité.
    private static func nom(_ v: AVSpeechSynthesisVoice) -> String {
        v.quality == .default ? v.name : v.name + " (améliorée)"
    }

    func listeJSON() -> String {
        let l = AVSpeechSynthesisVoice.speechVoices().map { ["name": Voix.nom($0), "lang": $0.language, "network": false] as [String: Any] }
        let d = (try? JSONSerialization.data(withJSONObject: l)) ?? Data("[]".utf8)
        return String(data: d, encoding: .utf8) ?? "[]"
    }

    func parler(id: String, texte: String, nom: String, vitesse: Double, hauteur: Double) {
        DispatchQueue.main.async {
            if self.synth.isSpeaking { self.synth.stopSpeaking(at: .immediate) }
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
            try? AVAudioSession.sharedInstance().setActive(true)
            let u = AVSpeechUtterance(string: texte)
            u.voice = AVSpeechSynthesisVoice.speechVoices().first { Voix.nom($0) == nom } ?? AVSpeechSynthesisVoice(language: "fr-FR")
            // La page compte 1 = vitesse normale ; Apple compte 0,5 = normale.
            let v = Float(vitesse > 0 ? vitesse : 1) * AVSpeechUtteranceDefaultSpeechRate
            u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, v))
            u.pitchMultiplier = Float(min(2, max(0.5, hauteur > 0 ? hauteur : 1)))
            self.idsParPhrase[ObjectIdentifier(u)] = id
            self.synth.speak(u)
        }
    }

    func taire() { DispatchQueue.main.async { self.synth.stopSpeaking(at: .immediate) } }

    func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) {
        if let id = idsParPhrase[ObjectIdentifier(u)] { bridge?.js("__nativeSpeak", [id, "start"]) }
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { finPhrase(u) }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { finPhrase(u) }
    private func finPhrase(_ u: AVSpeechUtterance) {
        if let id = idsParPhrase.removeValue(forKey: ObjectIdentifier(u)) { bridge?.js("__nativeSpeak", [id, "end"]) }
    }

    // MARK: micro

    private func dict(_ type: String, _ texte: String = "") { bridge?.js("__nativeDict", [type, texte]) }

    func ecouter() {
        SFSpeechRecognizer.requestAuthorization { statut in
            guard statut == .authorized else { self.dict("error", "permission"); return }
            AVAudioSession.sharedInstance().requestRecordPermission { ok in
                DispatchQueue.main.async { ok ? self.demarrer() : self.dict("error", "permission") }
            }
        }
    }

    private func demarrer() {
        guard let reco = reco, reco.isAvailable else { dict("error", "unavailable"); return }
        if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
        nettoyer()
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: [.duckOthers])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let d = SFSpeechAudioBufferRecognitionRequest()
            d.shouldReportPartialResults = true
            demande = d
            let entree = moteur.inputNode
            entree.removeTap(onBus: 0)
            entree.installTap(onBus: 0, bufferSize: 1024, format: entree.outputFormat(forBus: 0)) { buffer, _ in d.append(buffer) }
            moteur.prepare()
            try moteur.start()
        } catch { nettoyer(); dict("error", "unavailable"); return }
        fini = false
        dernierTexte = ""
        dict("ready")
        relancerSilence(6)
        tache = reco.recognitionTask(with: demande!) { [weak self] res, err in
            guard let self = self else { return }
            DispatchQueue.main.async {
                if let res = res {
                    self.dernierTexte = res.bestTranscription.formattedString
                    if res.isFinal { self.terminer(); return }
                    self.dict("partial", self.dernierTexte)
                    self.relancerSilence(2) // comme sur Android : un court silence termine la phrase
                }
                if err != nil { self.terminer() }
            }
        }
    }

    private func relancerSilence(_ s: TimeInterval) {
        silence?.invalidate()
        silence = Timer.scheduledTimer(withTimeInterval: s, repeats: false) { [weak self] _ in self?.demande?.endAudio(); self?.couperMicro() }
    }

    func arreterEcoute() {
        DispatchQueue.main.async {
            guard !self.fini else { self.dict("end"); return }
            self.demande?.endAudio()
            self.couperMicro()
            // Si la reconnaissance ne rend rien rapidement, on termine quand même.
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.terminer() }
        }
    }

    /// Envoie le texte reconnu (s'il y en a) puis la fin de l'écoute, une seule fois.
    private func terminer() {
        guard !fini else { return }
        fini = true
        if !dernierTexte.isEmpty { dict("final", dernierTexte) }
        dict("end")
        nettoyer()
    }

    private func couperMicro() {
        if moteur.isRunning { moteur.stop() }
        moteur.inputNode.removeTap(onBus: 0)
    }

    private func nettoyer() {
        silence?.invalidate(); silence = nil
        couperMicro()
        tache?.cancel(); tache = nil
        demande = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
