import SwiftUI

struct TrashDetail: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let item = model.trashedNote {
            TrashPreview(item: item, tablet: true)
                .id(item.id)
        } else {
            PhosphorUnavailable(tr("mobile.native.trash"), phosphor: "trash", tint: .secondary,
                                description: Text(tr("mobile.native.trashHint")))
        }
    }
}

struct TrashPreview: View {
    @Environment(Workspace.self) private var model
    @State private var document: ReadingDocument?
    @State private var note: Note?
    @State private var failed = false
    @State private var confirming = false
    @State private var restore = false
    @Environment(\.dynamicTypeSize) private var typeSize
    private var typography = EditorTypographyPreferences()
    let item: TrashItem
    let tablet: Bool

    private var inset: CGFloat { tablet && !typeSize.isAccessibilitySize ? 40 : 22 }

    var body: some View {
        Group {
            if let note, let document {
                content(note, document: document)
            } else if failed {
                TrashFailure(retry: load)
            } else {
                ProgressView()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .navigationTitle("")
        .toolbarRole(.editor)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { restore = true } label: { PhosphorMark("arrow-counter-clockwise").toolbarHitArea() }
                    .accessibilityLabel(tr("noteList.changes.restoreNote"))
                    .accessibilityIdentifier("trash.restore")
                    .disabled(unavailable)
                Button(role: .destructive) { confirming = true } label: {
                    PhosphorMark("trash").foregroundStyle(tablet ? Color.red : Color.primary).toolbarHitArea()
                }
                .accessibilityLabel(tr("mobile.native.trashDelete"))
                .accessibilityIdentifier("trash.delete")
                .disabled(unavailable)
                .confirmationDialog(note?.title ?? item.path, isPresented: $confirming, titleVisibility: .visible) {
                    Button(tr("mobile.native.trashDelete"), role: .destructive) { model.updateTrash(item) }
                    Button(tr("common.cancel"), role: .cancel) {}
                } message: { Text(tr("mobile.native.trashWarning")) }
            }
        }
        .modifier(TrashRestore(item: item, requested: $restore))
        .task(id: item.id) { await load() }
    }

    private var unavailable: Bool { model.busy || model.syncing || note == nil || model.trashedNote != item }

    private func content(_ note: Note, document: ReadingDocument) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            banner
                .padding(.horizontal, inset)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if tablet {
                        HStack(spacing: 6) {
                            NoteIcon(value: note.noteIcon, fallbackType: note.type)
                            Text(verbatim: note.type)
                            Text("·")
                            LibraryStamp(date: item.removed)
                        }
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .padding(.bottom, 12)
                    }
                    if document.rows.isEmpty {
                        Text(verbatim: note.source.isEmpty ? note.title : note.source)
                            .font(note.invalidFrontmatter ? .system(.body, design: .monospaced) : .title2)
                    }
                    ForEach(document.rows) { row in
                        ReadingRowContent(row: row, actions: actions, opening: row.line == document.rows.first?.line)
                            .padding(.bottom, gap(for: row))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, inset)
                .padding(.vertical, 6)
                .textSelection(.enabled)
            }
            .environment(\.readerTypography, typography.value)
            .accessibilityIdentifier("trash.preview")
        }
        .frame(maxWidth: 820)
    }

    private var banner: some View {
        Label(tr("mobile.native.trashReadOnly"), phosphor: "trash")
            .font(.subheadline)
            .foregroundStyle(tablet ? Color.primary : Color.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, tablet ? 12 : 0)
            .padding(.vertical, tablet ? 8 : 0)
            .background(tablet ? Color(uiColor: .secondarySystemBackground) : .clear,
                        in: RoundedRectangle(cornerRadius: 12))
    }

    private func gap(for row: ReadingRow) -> CGFloat {
        switch row.kind {
        case .task: 0
        case .list: ListMarkerLayout.itemSpacing
        default: 14
        }
    }

    private var actions: ReadingActions {
        ReadingActions(editable: false, path: item.path, follow: { _ in }, toggle: { _ in },
                       math: { _ in }, block: { _, _ in }, cell: { _, _ in })
    }

    private func load() async {
        guard let operations = model.operations else { return }
        failed = false
        do {
            let snapshot = try await operations.trashNote(item)
            let preview = await Task.detached(priority: .userInitiated) {
                ReadingDocument(source: snapshot.source)
            }.value
            guard !Task.isCancelled, model.operations === operations else { return }
            note = snapshot
            document = preview
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

struct TrashFailure: View {
    let retry: @MainActor () async -> Void

    var body: some View {
        VStack(spacing: 12) {
            PhosphorUnavailable(tr("mobile.native.trashUnavailable"), phosphor: "trash")
            Button(tr("pulse.retry")) { Task { await retry() } }
        }
    }
}

struct TrashRestore: ViewModifier {
    @Environment(Workspace.self) private var model
    @State private var proposal: TrashDestination?
    let item: TrashItem
    @Binding var requested: Bool

    func body(content: Content) -> some View {
        content
            .task(id: requested) {
                guard requested, let operations = model.operations else { return }
                defer { requested = false }
                do {
                    let target = try await operations.trashDestination(item)
                    guard !Task.isCancelled, model.operations === operations else { return }
                    if target.reason == .original {
                        model.updateTrash(item, restoring: target.path)
                    } else {
                        proposal = target
                    }
                } catch {
                    if !Task.isCancelled { model.failed = "mobile.native.trashRestoreError" }
                }
            }
            .alert(item: $proposal) { target in
                let missing = target.reason == .missingFolder
                return Alert(title: Text(tr(missing ? "mobile.native.trashRoot" : "mobile.native.trashConflict")),
                             message: Text(verbatim: target.path),
                             primaryButton: .default(Text(tr("mobile.versions.restore"))) {
                                 model.updateTrash(target.item, restoring: target.path)
                             }, secondaryButton: .cancel())
            }
    }
}
