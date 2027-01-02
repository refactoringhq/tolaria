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
    private struct Lookup: Equatable {
        let vaultID: String?
        let data: Data
    }

    private struct Selection: Equatable {
        let vaultID: String
        let url: URL
    }

    @Environment(Workspace.self) private var model
    @State private var bookmark = Data()
    @State private var choosing = false
    @State private var choosingVaultID: String?
    @State private var selected: Selection?
    @State private var resolvedLookup: Lookup?
    @State private var name: String?
    @State private var failed = false

    private var vaultID: String? { model.active?.id }
    private var currentLookup: Lookup { Lookup(vaultID: vaultID, data: bookmark) }
    private var askingEachTime: Bool {
        bookmark.isEmpty || (resolvedLookup == currentLookup && name == nil)
    }

    var body: some View {
        Form {
            Section {
                Button { save(Data()) } label: {
                    HStack {
                        Text(tr("mobile.native.askEachTime"))
                        Spacer()
                        if askingEachTime { PhosphorMark("check", size: 17).foregroundStyle(Color.accentColor) }
                    }
                }
                .disabled(bookmark.isEmpty || vaultID == nil)
                .accessibilityIdentifier("exportFolder.ask")
                Button {
                    choosingVaultID = vaultID
                    choosing = vaultID != nil
                } label: {
                    LabeledContent(tr("mobile.native.chooseFolder")) {
                        if let name { Text(name).lineLimit(1).truncationMode(.middle) }
                    }
                }
                .disabled(vaultID == nil)
                .accessibilityIdentifier("exportFolder.choose")
            } footer: {
                Text(tr("mobile.native.exportFolderHelp"))
            }
        }
        .navigationTitle(tr("mobile.native.exportFolder"))
        .navigationBarTitleDisplayMode(.inline)
        .defersVaultChange(while: choosing || selected != nil)
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.folder]) { result in
            let target = choosingVaultID
            choosingVaultID = nil
            guard let target, target == vaultID else { return }
            switch result {
            case .success(let folder): selected = Selection(vaultID: target, url: folder)
            case .failure(let error): failed = (error as? CocoaError)?.code != .userCancelled
            }
        }
        .onAppear { reloadBookmark() }
        .onChange(of: vaultID) { reloadBookmark() }
        .task(id: selected) { await rememberSelection() }
        .task(id: currentLookup) { await resolveLabel() }
        .alert(tr("mobile.vaults.saveFailed"), isPresented: $failed) {
            Button(tr("common.cancel"), role: .cancel) {}
        }
        .disabled(selected != nil)
    }

    private func reloadBookmark() {
        bookmark = vaultID.map { ExportFolderAccess.load(for: $0) } ?? Data()
        name = nil
        resolvedLookup = bookmark.isEmpty ? currentLookup : nil
    }

    private func resolveLabel() async {
        let lookup = currentLookup
        let label = try? await ReaderWork.run { ExportFolderAccess(lookup.data)?.url.lastPathComponent }
        if !Task.isCancelled, currentLookup == lookup {
            name = label
            resolvedLookup = lookup
        }
    }

    private func rememberSelection() async {
        guard let selection = selected else { return }
        defer { selected = nil }
        do {
            let data = try await ReaderWork.run { try ExportFolderAccess.bookmark(for: selection.url) }
            guard vaultID == selection.vaultID else { return }
            save(data, for: selection.vaultID)
        } catch is CancellationError {
            return
        } catch {
            if vaultID == selection.vaultID { failed = true }
        }
    }

    private func save(_ data: Data) {
        guard let target = vaultID else { return }
        save(data, for: target)
    }

    private func save(_ data: Data, for target: String) {
        guard data != bookmark else { return }
        ExportFolderAccess.save(data, for: target)
        bookmark = data
        model.state.telemetry.capture(.setting(.exportFolder))
    }
}
