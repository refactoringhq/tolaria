import SwiftUI

struct RecoveredChangesLink: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let operations = model.operations {
            NavigationLink { RecoveredChanges(operations: operations) } label: {
                SettingsLabel(tr("mobile.native.recoveredChanges"), "clock-counter-clockwise", .orange)
            }
            .accessibilityIdentifier("settings.recoveredChanges")
        }
    }
}

private struct RecoveredChanges: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let operations: VaultOperations
    @State private var changes: [RecoveredReplacement]?
    @State private var export: NoteExport?
    @State private var largeExport: RecoveredExport?
    @State private var selection: RecoveredReplacement?
    @State private var failed = false
    @State private var attempt = 0

    var body: some View {
        Group {
            if failed {
                FileRetry { attempt += 1 }
            } else if let changes {
                list(changes)
            } else {
                ProgressView()
            }
        }
        .navigationTitle(tr("mobile.native.recoveredChanges"))
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: model.active?.id) { dismiss() }
        .task(id: attempt) { await load() }
        .task(id: selection?.id) { await read() }
        .sheet(item: $largeExport) { RecoveryExportSheet(snapshot: $0).workspaceSheet() }
        .sheet(item: $export) { NoteExportPreview(export: $0).workspaceSheet() }
    }

    private func list(_ rows: [RecoveredReplacement]) -> some View {
        List {
            Section {
                if rows.isEmpty {
                    Text(tr("mobile.native.recoveredEmpty")).foregroundStyle(.secondary)
                }
                ForEach(rows) { item in
                    Button { selection = item } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(verbatim: item.path).foregroundStyle(.primary)
                                Text(tr(item.displaced ? "mobile.sync.remoteVersion" : "mobile.native.earlier"))
                                    .font(.subheadline)
                                Text(item.modified, format: .dateTime.day().month().year().hour().minute())
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if selection?.id == item.id { ProgressView() }
                        }
                    }
                    .disabled(selection != nil)
                }
            } footer: {
                Text(tr("mobile.native.recoveredHint"))
            }
        }
        .listStyle(.insetGrouped)
    }

    private func load() async {
        failed = false
        do {
            let rows = try await operations.recoveredReplacements()
            guard model.operations === operations, !Task.isCancelled else { return }
            changes = rows
        } catch {
            failed = !Task.isCancelled
        }
    }

    private func read() async {
        guard let selection, model.operations === operations else { return }
        defer { self.selection = nil }
        do {
            if let file = try await operations.largeRecoveredExport(selection) {
                guard !Task.isCancelled, model.operations === operations else { return }
                largeExport = file
                return
            }
            let source = try await operations.readReplacement(selection)
            let document = try await ReaderWork.run {
                NoteExport(path: selection.path, source: source, format: .markdown)
            }
            guard !Task.isCancelled, model.operations === operations else { return }
            export = document
        } catch {
            failed = !Task.isCancelled
        }
    }
}

private struct RecoveryExportSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var saving = false
    let snapshot: RecoveredExport

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Label(snapshot.file.url.lastPathComponent, phosphor: "file-text")
                    Text(ByteCountFormatter.string(fromByteCount: snapshot.size, countStyle: .file))
                        .foregroundStyle(.secondary)
                }
                Section {
                    Button(tr("common.save"), phosphor: "file-arrow-down") { saving = true }
                        .accessibilityIdentifier("file.export")
                    ShareLink(item: snapshot.file.url) {
                        Label(tr("sharing.share.button"), phosphor: "export")
                    }
                    .accessibilityIdentifier("file.share")
                }
            }
            .navigationTitle(tr("mobile.versions.export"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.done")) { dismiss() }
                }
            }
            .sheet(isPresented: $saving) { RecoveryFilePicker(snapshot: snapshot.file) }
        }
    }
}

/// A URL-based copy keeps the entire document out of FileWrapper and memory.
private struct RecoveryFilePicker: UIViewControllerRepresentable {
    let snapshot: PreparedFile

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        UIDocumentPickerViewController(forExporting: [snapshot.url], asCopy: true)
    }

    func updateUIViewController(_ controller: UIDocumentPickerViewController, context: Context) {}
}
