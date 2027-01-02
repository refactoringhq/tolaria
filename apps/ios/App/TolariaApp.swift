import Network
import SwiftUI

// Keep the same named UIKit session across installs, even when Swift is
// installed first. A WindowGroup persists a Swift-only scene delegate that
// the previous mobile app cannot reconnect when installed over this one.
@main
final class TolariaApp: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     willFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        NotificationCenter.default.addObserver(self, selector: #selector(reconnect),
                                                name: UIScene.willConnectNotification, object: nil)
        return true
    }

    // Earlier Swift previews can leave an unnamed session with no window.
    @objc private func reconnect(_ notification: Notification) {
        guard let scene = notification.object as? UIWindowScene,
              scene.session.role == .windowApplication,
              !(scene.delegate is VaultWindowDelegate), scene.windows.isEmpty else { return }
        let delegate = VaultWindowDelegate()
        scene.delegate = delegate
        delegate.connect(scene)
    }
}

@MainActor
final class VaultWindowDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let workspace = Workspace()
    private let activity = WindowActivity()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        connect(scene)
        open(options.urlContexts)
    }

    func connect(_ scene: UIWindowScene) {
        guard window == nil else { return }
        let window = UIWindow(windowScene: scene)
        let root = WorkspaceWindow(workspace: workspace, activity: activity)
        window.rootViewController = UIHostingController(rootView: root)
        self.window = window
        window.makeKeyAndVisible()
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        open(contexts)
    }

    func sceneDidBecomeActive(_ scene: UIScene) { transition(to: .active) }
    func sceneWillResignActive(_ scene: UIScene) { transition(to: .inactive) }
    func sceneDidEnterBackground(_ scene: UIScene) { transition(to: .background) }

    private func transition(to phase: ScenePhase) {
        activity.phase = phase
        // Start flushing edits immediately, even if SwiftUI defers its next render.
        workspace.phaseChanged(phase)
    }

    private func open(_ contexts: Set<UIOpenURLContext>) {
        if let url = contexts.first?.url { workspace.receive(url) }
    }
}

@Observable @MainActor
private final class WindowActivity {
    var phase: ScenePhase = .inactive
}

private struct WorkspaceWindow: View {
    let workspace: Workspace
    let activity: WindowActivity
    @State private var releases = ReleaseChecks.native()

    var body: some View {
        WorkspaceRoot()
            .headerProminence(.increased)
            .environment(\.scenePhase, activity.phase)
            .environment(workspace)
            .environment(releases)
            .task(id: releaseSelection) {
                if let releaseSelection { await releases?.resume(releaseSelection) }
            }
            .preferredColorScheme(workspace.state.appearance)
            .onChange(of: workspace.state.automaticGitEnabled) { workspace.resetSchedule() }
            .task {
                await workspace.start()
                if let outcome = ReleaseCatalog.installed?.reconcile(defaults: .standard), outcome != .unchanged {
                    workspace.state.telemetry.capture(.releaseInstallation(outcome))
                }
                await monitorConnection()
            }
    }

    private var releaseSelection: MobileSettings.Channel? {
        guard activity.phase == .active, workspace.state.loaded else { return nil }
        return workspace.state.settings.updateChannel
    }

    @MainActor private func monitorConnection() async {
        let monitor = NWPathMonitor()
        defer { monitor.cancel() }
        var reconnect = SyncReconnect()
        for await path in monitor {
            guard !Task.isCancelled else { return }
            let retry = reconnect.observe(online: path.status == .satisfied, schedule: workspace.schedule,
                                          record: workspace.syncRecord)
            if retry && workspace.foreground { workspace.scheduleIdle(after: 1) }
        }
    }
}

private enum Catalog {
    static let strings: [String: String] = {
        guard let directory = Bundle.main.url(forResource: "locales", withExtension: nil) else { return [:] }
        let names = ((try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? [])
            .filter { $0.hasSuffix(".json") }.map { String($0.dropLast(5)) }
        let match = Bundle.preferredLocalizations(from: names).first ?? "en"
        let base = read(directory, name: "en")
        return base.merging(read(directory, name: match)) { _, localized in localized }
    }()

    static func read(_ directory: URL, name: String) -> [String: String] {
        let url = directory.appendingPathComponent(name + ".json")
        guard let data = try? Data(contentsOf: url) else { return [:] }
        return (try? JSONDecoder().decode([String: String].self, from: data)) ?? [:]
    }
}

func tr(_ key: String) -> String {
    Catalog.strings[key] ?? key
}

extension CollectionScope {
    var title: String {
        switch self {
        case .inbox: tr("sidebar.nav.inbox")
        case .archive: tr("sidebar.nav.archive")
        case .all: tr("sidebar.nav.allNotes")
        case .favorites: sidebarHeading("sidebar.group.favorites")
        case .folder(let name): (name as NSString).lastPathComponent
        case .type(let name), .view(let name): name
        case .neighborhood(let path): (path as NSString).lastPathComponent.stem
        }
    }
}
