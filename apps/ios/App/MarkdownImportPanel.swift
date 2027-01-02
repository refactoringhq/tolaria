import SwiftUI
import UniformTypeIdentifiers

struct MarkdownImportLink: View {
    @Environment(Workspace.self) private var model
    var settings = false

    var body: some View {
        if let vault = model.active {
            NavigationLink {
                MarkdownImportPanel(vault: vault).id(vault)
            } label: {
                if settings {
                    SettingsLabel(tr("mobile.native.importMarkdown"), "files", .purple)
                } else {
                    Label { Text(tr("mobile.native.importMarkdown")) } icon: {
                        PhosphorMark("files").foregroundStyle(.tint)
                    }
                    .labelStyle(InspectorLabelStyle())
                }
            }
            .disabled(!model.canApplySelection)
            .accessibilityIdentifier(settings ? "settings.import" : "vault.import")
        }
    }
}

private struct MarkdownImportPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var flow = MarkdownImportSession()
    @State private var picker = DocumentPickerSession<Vault>()
    let vault: Vault

    private var types: [UTType] {
        let types = ["md", "markdown"].compactMap { UTType(filenameExtension: $0) }
        return types.isEmpty ? [.plainText] : types
    }

    private var title: String {
        switch flow.stage {
        case .review: tr("mobile.native.importReview")
        case .paused: tr("mobile.native.importPaused")
        default: tr("mobile.native.importMarkdown")
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if model.busy { progress } else { content }
            }
            .frame(maxWidth: 386, alignment: .leading)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .id(flow.stage == .review)
        .safeAreaInset(edge: .bottom) {
            if !model.busy { controls }
        }
        .background(Color(uiColor: .systemBackground))
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(model.busy)
        .interactiveDismissDisabled(model.busy)
        .defersVaultChange(while: true)
        .releaseNoteKeyboard(model.editor)
        .task(id: flow.readID) { await flow.prepare(in: vault) }
        .fileImporter(isPresented: $picker.presented, allowedContentTypes: types,
                      allowsMultipleSelection: true) { result in
            guard let source = picker.finish(), source == model.active, source == vault else { return }
            switch result {
            case .success(let urls): flow.choose(urls)
            case .failure(let error):
                if !FileSelection.isCancellation(error) { flow.choose([]) }
            }
        } onCancellation: {
            picker.cancel()
        }
    }

    @ViewBuilder private var content: some View {
        switch flow.stage {
        case .choose: selection
        case .review:
            Text(verbatim: tr("mobile.native.importCopyTo").replacingOccurrences(of: "{name}", with: vault.label))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
                .accessibilityAddTraits(.isHeader)
            ForEach(flow.chosen) { item in MarkdownImportPreview(item: item) }
        case .loading, .finished: progress
        case .paused(let problem):
            TolariaEmptyState(tr("mobile.native.importPaused"), phosphor: "clock-counter-clockwise", tint: .orange,
                              description: Text(tr(problem.rawValue)))
                .frame(maxWidth: .infinity)
        }
    }

    private var progress: some View {
        ProgressView().accessibilityLabel(title).frame(maxWidth: .infinity, minHeight: 140)
    }

    private var selection: some View {
        VStack(alignment: .leading, spacing: 14) {
            if flow.review == nil { TolariaEmblem(icon: "files", tint: .purple, filled: true) }
            Text(tr("mobile.native.importBring"))
                .font(.title2.bold())
                .accessibilityAddTraits(.isHeader)
            Text(verbatim: tr("mobile.native.importChoose").replacingOccurrences(of: "{name}", with: vault.label))
                .foregroundStyle(.secondary)
            if let review = flow.review {
                MarkdownImportFiles(flow: flow, items: review.items)
            }
            Text(tr("mobile.native.importCopies"))
                .font(.footnote)
                .foregroundStyle(.secondary)
                .padding(.horizontal, 4)
        }
    }

    private var controls: some View {
        VStack(spacing: 5) {
            switch flow.stage {
            case .choose:
                if flow.review == nil {
                    primary("mobile.native.importFiles", id: "import.choose", action: pick)
                } else {
                    primary("mobile.native.importReview", id: "import.review", action: flow.reviewSelection)
                        .disabled(flow.selected.isEmpty)
                    secondary("mobile.native.importFiles", id: "import.choose", action: pick)
                }
            case .review:
                primary("mobile.native.importNow", id: "import.commit") { flow.submit(in: model) }
                secondary("mobile.native.importEdit", id: "import.edit", action: flow.edit)
            case .paused:
                if flow.canRetry {
                    primary("pulse.retry", id: "import.retry") { flow.retry(in: model) }
                } else {
                    primary("mobile.native.importFiles", id: "import.choose", action: pick)
                }
                secondary("common.cancel", id: "import.cancel") { dismiss() }
            case .loading, .finished: EmptyView()
            }
        }
        .disabled(!model.canApplySelection || model.active != vault || picker.origin != nil)
        .frame(maxWidth: 386)
        .padding(.horizontal, 20)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .background(Color(uiColor: .systemBackground))
    }

    private func primary(_ key: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(tr(key)).font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 34)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.roundedRectangle(radius: 13))
        .accessibilityIdentifier(id)
    }

    private func secondary(_ key: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(tr(key)).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
        }
        .accessibilityIdentifier(id)
    }

    private func pick() {
        guard vault == model.active, flow.receipt == nil else { return }
        #if DEBUG && targetEnvironment(simulator)
        if MarkdownImportFixture.enabled {
            flow.choose(MarkdownImportFixture.files(in: model))
            return
        }
        #endif
        picker.open(vault)
    }
}

private struct MarkdownImportFiles: View {
    let flow: MarkdownImportSession
    let items: [MarkdownImport.Item]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(tr("noteList.bulk.selectedCount")
                .replacingOccurrences(of: "{count}", with: flow.selected.count.formatted()))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
                .contentTransition(.numericText())
                .padding(.horizontal, 4)
            VStack(spacing: 0) {
                ForEach(items) { item in
                    if item.id != items.first?.id { Divider().padding(.leading, 50) }
                    row(item)
                }
            }
            .background(Color(uiColor: .secondarySystemBackground))
            .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
    }

    private func row(_ item: MarkdownImport.Item) -> some View {
        let picked = flow.selected.contains(item.id)
        let detail = item.path == item.filename ? tr("command.note.newNote")
            : tr("mobile.native.importSaveAs").replacingOccurrences(of: "{name}", with: item.path)
        return Button { flow.toggle(item.id) } label: {
            HStack(spacing: 11) {
                PhosphorMark(picked ? "check-circle" : "circle", size: 24, filled: picked)
                    .foregroundStyle(picked ? Color.accentColor : Color.secondary)
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: item.filename).font(.body.weight(.medium))
                    Text(verbatim: detail).font(.subheadline).foregroundStyle(.secondary)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(14)
            .background(Color.accentColor.opacity(picked ? 0.075 : 0))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: item.filename + ". " + detail))
        .accessibilityAddTraits(picked ? .isSelected : [])
        .accessibilityIdentifier("import.item." + String(item.id))
    }
}

private struct MarkdownImportPreview: View {
    let item: MarkdownImport.Item

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: item.path).font(.headline)
            if !item.preview.isEmpty {
                Text(verbatim: item.preview).lineLimit(5).lineSpacing(2).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color(uiColor: .secondarySystemBackground),
                    in: RoundedRectangle(cornerRadius: 15, style: .continuous))
    }
}

#if DEBUG && targetEnvironment(simulator)
enum MarkdownImportFixture {
    static var enabled: Bool { ProcessInfo.processInfo.environment["TOLARIA_IMPORT_FIXTURE"] == "1" }

    @MainActor static func files(in model: Workspace) -> [URL] {
        guard !model.linked, !model.gitVault, model.library.notes.count == 1,
              let original = model.library["Kitchen garden.md"],
              original.source.trimmingCharacters(in: .whitespacesAndNewlines) == "Original garden" else { return [] }
        let folder = model.home.appending(path: "Library/Caches/MarkdownImportFixtures")
        return ["Kitchen garden.md", "Launch meeting.md"].map { folder.appending(path: $0) }
    }
}
#endif
