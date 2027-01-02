import SwiftUI

struct TrashSelectionSheet: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    let selection: TrashSelection

    private var locked: Bool { model.busy || selection.restoring }
    private var refreshFailed: Bool {
        guard let stopped = selection.stopped else { return false }
        return selection.restored.contains(stopped.id)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(selection.remaining) { item in
                        TrashSelectionRow(item: item, selected: selection.chosen.contains(item.id)) {
                            selection.toggle(item)
                        }
                    }
                    .disabled(locked || refreshFailed)
                } header: {
                    controls
                        .textCase(nil)
                        .buttonStyle(.borderless)
                        .foregroundStyle(.primary)
                } footer: {
                    Text(tr("mobile.native.trashSelectionHint"))
                }
            }
            .listStyle(.insetGrouped)
            .contentMargins(.top, 8, for: .scrollContent)
            .navigationTitle(tr("mobile.native.selectNotes"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { PhosphorMark("x", size: 18).toolbarHitArea() }
                        .accessibilityLabel(tr("common.cancel"))
                        .keyboardShortcut(.cancelAction)
                        .disabled(locked)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("common.done")) { dismiss() }.disabled(locked)
                }
            }
        }
        .interactiveDismissDisabled(locked)
        .modifier(TrashSheetSize(largeText: textSize >= .xxLarge))
        .onChange(of: selection.complete) { if selection.complete { dismiss() } }
        .onChange(of: model.active?.id) { dismiss() }
    }

    private var controls: some View {
        VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                let count = selection.chosen.count.formatted()
                Text(tr("noteList.bulk.selectedCount").replacingOccurrences(of: "{count}", with: count))
                    .font(.subheadline.weight(.semibold))
                    .contentTransition(.numericText())
                Spacer(minLength: 0)
                Button(tr(selection.allChosen ? "noteList.bulk.clear" : "mobile.native.selectAll")) {
                    selection.toggleAll()
                }
                .font(.subheadline)
                .foregroundStyle(Color.accentColor)
                .frame(minHeight: 44)
                .disabled(locked || refreshFailed)
                .accessibilityIdentifier("trash.selectAll")
            }
            if selection.total > 0 { outcome }
            if !selection.restoring && !refreshFailed {
                Button { model.restoreTrashSelection(selection) } label: {
                    VStack(spacing: 3) {
                        PhosphorMark("arrow-counter-clockwise", size: 21)
                        Text(tr("window.restore")).font(.footnote)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
                }
                .foregroundStyle(Color.accentColor)
                .disabled(selection.chosen.isEmpty || !model.canApplySelection)
                .accessibilityIdentifier("trash.restoreSelection")
            }
        }
        .padding(.bottom, 8)
    }

    private var outcome: some View {
        VStack(spacing: 6) {
            let count = selection.restored.count
            let text = tr("mobile.native.trashSelectionProgress")
                .replacingOccurrences(of: "{count}", with: count.formatted())
                .replacingOccurrences(of: "{total}", with: selection.total.formatted())
            if selection.restoring {
                ProgressView(value: Double(count), total: Double(selection.total)) { Text(text) }
            } else {
                Text(text).font(.footnote.weight(.semibold))
            }
            if let stopped = selection.stopped {
                let message = tr("mobile.native.trashSelectionStopped")
                    .replacingOccurrences(of: "{file}", with: stopped.path)
                Text(verbatim: refreshFailed ? tr("mobile.native.error") : message)
                    .font(.footnote).fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("trash.restoreStopped")
            }
        }
    }
}

private struct TrashSelectionRow: View {
    @Environment(Workspace.self) private var model
    @State private var summary: Summary?
    let item: TrashItem
    let selected: Bool
    let toggle: () -> Void

    private struct Summary {
        let title: String
        let icon: String?
        let type: String
    }

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 12) {
                PhosphorMark(selected ? "check-circle" : "circle", size: 21, filled: selected)
                    .foregroundStyle(selected ? Color.accentColor : Color.primary)
                NoteIcon(value: summary?.icon, fallbackType: summary?.type)
                    .frame(width: 20, height: 20)
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: summary?.title ?? (item.path as NSString).lastPathComponent.stem)
                        .font(.body).lineLimit(2)
                    HStack(spacing: 8) {
                        Text(verbatim: item.path).lineLimit(1).truncationMode(.middle)
                        LibraryStamp(date: item.removed)
                    }
                    .font(.caption).foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier("trash.select." + item.id.uuidString)
        .task(id: item.id) {
            guard let store = model.operations, let note = try? await store.trashNote(item),
                  store === model.operations, !Task.isCancelled else { return }
            summary = Summary(title: note.title, icon: note.noteIcon, type: note.type)
        }
    }
}

private struct TrashSheetSize: ViewModifier {
    @Environment(\.horizontalSizeClass) private var width
    let largeText: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if #available(iOS 18.0, *), width == .regular, !largeText {
            content.presentationSizing(CompactForm())
        } else {
            content.presentationDetents(largeText ? [.large] : [.height(350), .large])
        }
    }

    @available(iOS 18.0, *)
    private struct CompactForm: PresentationSizing {
        func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
            let form = FormPresentationSizing.form.proposedSize(for: root, context: context)
            return ProposedViewSize(width: min(520, form.width ?? 520), height: min(350, form.height ?? 350))
        }
    }
}
