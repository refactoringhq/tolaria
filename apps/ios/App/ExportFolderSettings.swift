import SwiftUI
import UniformTypeIdentifiers

struct ExportFolderLink: View {
    var body: some View {
        NavigationLink { ExportFolderSettings() } label: {
            SettingsLabel(tr("mobile.native.exportFolder"), "file-arrow-down", Phosphor.color("#009170"))
        }
        .accessibilityIdentifier("settings.exportFolder")
    }
}

private struct ExportFolderSettings: View {
    @Environment(Workspace.self) private var model
    @AppStorage(ExportFolderAccess.key) private var bookmark = Data()
    @State private var choosing = false
    @State private var selected: URL?
    @State private var name: String?
    @State private var failed = false

    var body: some View {
        Form {
            Section {
                Button { save(Data()) } label: {
                    HStack {
                        Text(tr("mobile.native.askEachTime"))
                        Spacer()
                        if name == nil { PhosphorMark("check", size: 17).foregroundStyle(Color.accentColor) }
                    }
                }
                .disabled(bookmark.isEmpty)
                .accessibilityIdentifier("exportFolder.ask")
                Button { choosing = true } label: {
                    LabeledContent(tr("mobile.native.chooseFolder")) {
                        if let name { Text(name).lineLimit(1).truncationMode(.middle) }
                    }
                }
                .accessibilityIdentifier("exportFolder.choose")
            } footer: {
                Text(tr("mobile.native.exportFolderHelp"))
            }
        }
        .navigationTitle(tr("mobile.native.exportFolder"))
        .navigationBarTitleDisplayMode(.inline)
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.folder]) { result in
            switch result {
            case .success(let folder): selected = folder
            case .failure(let error): failed = (error as? CocoaError)?.code != .userCancelled
            }
        }
        .task(id: selected) { await rememberSelection() }
        .task(id: bookmark) {
            let data = bookmark
            let label = try? await ReaderWork.run { ExportFolderAccess(data)?.url.lastPathComponent }
            if !Task.isCancelled { name = label }
        }
        .alert(tr("mobile.vaults.saveFailed"), isPresented: $failed) {
            Button(tr("common.cancel"), role: .cancel) {}
        }
        .disabled(selected != nil)
    }

    private func rememberSelection() async {
        guard let selected else { return }
        defer { self.selected = nil }
        do {
            save(try await ReaderWork.run { try ExportFolderAccess.bookmark(for: selected) })
        } catch is CancellationError {
            return
        } catch {
            failed = true
        }
    }

    private func save(_ data: Data) {
        guard data != bookmark else { return }
        bookmark = data
        model.state.telemetry.capture(.setting(.exportFolder))
    }
}
