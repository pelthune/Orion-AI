// Orion AI · version iPhone
// L'interface est la même page web que sur Android et PC (dossier www, préparé par prepare.sh).
// Ce code Swift fait le travail du téléphone : clés chiffrées, réseau, agenda, voix, micro, rappels.
import UIKit
import UserNotifications

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = WebViewController()
        w.makeKeyAndVisible()
        window = w
        return true
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Comme sur Android : en ouvrant l'app, les rappels déjà affichés disparaissent.
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    // Rappel arrivé pendant que l'app est ouverte : on l'affiche quand même.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}
