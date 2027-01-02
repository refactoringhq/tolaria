import SwiftUI

struct BaseListSettings: View {
    @Environment(Workspace.self) private var model
    @AppStorage(CollectionBases.key) private var enabled = false
    @State private var retry: Bool?
    let choose: (CollectionOptions.Action) -> Void

    var body: some View {
        let views = model.savedViews.filter { SavedView.isBase($0.path) }
        Form {
            Section {
                Toggle(tr("mobile.native.enableBases"), isOn: Binding(get: { enabled }, set: load))
                    .accessibilityIdentifier("organize.enableBases")
            } footer: {
                Text(tr("mobile.native.basesScope"))
            }
            if let retry {
                Section {
                    Text(tr("mobile.native.basesFailed")).foregroundStyle(.red)
                    Button(tr("pulse.retry")) { load(retry) }
                }
            }
            if enabled {
                Section {
                    if views.isEmpty {
                        Text(tr("mobile.native.noBases")).foregroundStyle(.secondary)
                    }
                    ForEach(views) { view in row(view) }
                    if views.contains(where: unreadable) {
                        Button(tr("pulse.retry")) { load(true) }
                    }
                } footer: {
                    Text(tr("mobile.native.basesHelp"))
                }
            }
        }
        .disabled(model.disk == nil || model.busy || model.syncing || model.preparingUpdate)
        .navigationTitle(tr("mobile.native.obsidianBases"))
    }

    private func unreadable(_ view: SavedView) -> Bool {
        view.warnings.contains { warning in
            if case .file = warning { return true }
            return false
        }
    }

    private func row(_ view: SavedView) -> some View {
        Button { choose(.show(model.destination(for: view))) } label: {
            VStack(alignment: .leading, spacing: 5) {
                Label(view.name, phosphor: "table").foregroundStyle(.primary)
                Text(view.path).font(.caption).foregroundStyle(.secondary)
                if !view.warnings.isEmpty {
                    let summary = view.warnings.prefix(4).map { String($0.detail.prefix(240)) }.joined(separator: "\n")
                    Label(tr("editor.slash.callout.warning"), phosphor: "warning")
                    Text(verbatim: summary).font(.footnote).foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("organize.base." + view.path)
        .disabled(unreadable(view))
    }

    private func load(_ desired: Bool) {
        guard let disk = model.disk, !model.busy, !model.syncing else { return }
        retry = nil
        let changed = desired != enabled
        model.perform {
            do {
                let snapshot = try await CollectionBases.load(desired, current: { model.disk === disk }, read: {
                    try await disk.snapshot(basesEnabled: $0)
                })
                model.loadViews(snapshot.files)
                if changed { model.state.telemetry.capture(.basesToggled) }
            } catch is CancellationError {
                return
            } catch {
                retry = desired
            }
        }
    }
}
