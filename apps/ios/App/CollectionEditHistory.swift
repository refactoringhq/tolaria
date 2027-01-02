import SwiftUI

struct CollectionEditHistory: View {
    private struct Request: Equatable {
        let operations: ObjectIdentifier?
        let suspended: Bool
        let retry: Int
    }

    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var history: EditHistory?
    @State private var failed = false
    @State private var retry = 0
    @State private var viewed = false
    let close: () -> Void

    var body: some View {
        let request = Request(operations: model.operations.map(ObjectIdentifier.init),
                              suspended: model.busy || model.syncing || model.preparingUpdate, retry: retry)
        List {
            Section {
                controls
            } footer: {
                Text(tr("mobile.native.historyHelp"))
            }
            if let history {
                if history.undo.isEmpty && history.redo.isEmpty {
                    Text(tr("mobile.native.historyEmpty"))
                        .foregroundStyle(.secondary)
                        .accessibilityIdentifier("history.empty")
                }
                entries(history.undo, title: "mobile.native.historyLatest")
                entries(history.redo, title: "mobile.native.historyUndone")
            } else if failed {
                Section {
                    Text(tr("mobile.native.historyUnavailable"))
                    Button(tr("pulse.retry")) { retry += 1 }
                        .accessibilityIdentifier("history.retry")
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(15)
        .environment(\.defaultMinListRowHeight, 49)
        .navigationTitle(tr("mobile.native.editHistory"))
        .navigationBarTitleDisplayMode(.inline)
        .disabled(request.suspended)
        .onChange(of: model.failed) { _, error in if error != nil { close() } }
        .task(id: request) { await load(request) }
    }

    private var controls: some View {
        let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout())
        return layout {
            control(false, target: history?.undo.first?.target)
            Divider()
            control(true, target: history?.redo.first?.target)
        }
        .buttonStyle(.borderless)
        .listRowInsets(EdgeInsets(top: 2, leading: 8, bottom: 2, trailing: 8))
    }

    private func control(_ redo: Bool, target: EditHistory.Target?) -> some View {
        Button {
            if let target { model.undo(reviewed: target) }
        } label: {
            Label(tr(redo ? "command.note.redo" : "command.note.undo"),
                  phosphor: redo ? "arrow-clockwise" : "arrow-counter-clockwise")
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
        }
        .disabled(target == nil)
        .accessibilityIdentifier(redo ? "organize.redo" : "organize.undo")
    }

    @ViewBuilder private func entries(_ entries: [EditHistory.Entry], title: String) -> some View {
        if !entries.isEmpty {
            Section {
                ForEach(entries) { entry in
                    HStack(spacing: 12) {
                        PhosphorMark("clock-counter-clockwise", size: 18).foregroundStyle(.secondary)
                        Text(entry.summary.label).lineLimit(textSize.isAccessibilitySize ? nil : 2)
                            .truncationMode(.middle)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("history.entry")
                }
            } header: {
                OptionHeading(title: tr(title))
            }
            .listRowSeparator(.hidden)
        }
    }

    private func load(_ request: Request) async {
        guard !request.suspended else { return }
        guard let operations = model.operations else { history = nil; failed = true; return }
        failed = false
        do {
            let result = try await operations.editHistory()
            guard !Task.isCancelled, operations === model.operations else { return }
            history = result
            if !viewed {
                model.state.telemetry.capture(.historyViewed)
                viewed = true
            }
        } catch {
            guard !Task.isCancelled else { return }
            history = nil
            failed = true
        }
    }
}

private extension EditHistorySummary {
    var label: String {
        if let name {
            let singleLine = name.components(separatedBy: .newlines).joined(separator: " ")
            return tr(key) + " · " + singleLine
        }
        guard count > 1 else { return tr(key) }
        let items = tr("mobile.native.historyItems").replacingOccurrences(of: "{count}", with: count.formatted())
        return tr(key) + " · " + items
    }

    var key: String {
        switch kind {
        case .created: "inspector.info.created"
        case .deleted: "mobile.workspace.action.deleted"
        case .restored: "mobile.native.historyRestored"
        case .imported: "mobile.native.historyImported"
        case .renamed: "mobile.native.historyRenamed"
        case .moved: "mobile.native.historyMoved"
        case .settings: "settings.title"
        case .properties: "inspector.title.properties"
        case .modified: "inspector.info.modified"
        case .unknown: "mobile.native.historyUnknown"
        }
    }
}
