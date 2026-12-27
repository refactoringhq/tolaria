import Network
import SwiftUI

@main
struct TolariaApp: App {
    @State private var workspace = Workspace()
    @State private var releases = ReleaseChecks.native()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WorkspaceRoot()
                .headerProminence(.increased)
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
                .onOpenURL { workspace.receive($0) }
                .onChange(of: phase) { _, value in workspace.phaseChanged(value) }
        }
    }

    private var releaseSelection: MobileSettings.Channel? {
        guard phase == .active, workspace.state.loaded else { return nil }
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
        case .folder(let name): (name as NSString).lastPathComponent
        case .type(let name), .view(let name): name
        case .neighborhood(let path): (path as NSString).lastPathComponent.stem
        }
    }
}
