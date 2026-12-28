import SwiftUI

struct InspectorTypePicker: View {
    @Environment(Workspace.self) private var model
    @Binding var selection: String
    @Binding var expanded: Bool

    var body: some View {
        let name = tr("mobile.properties.type")
        Button { expanded.toggle() } label: {
            InspectorChoice(name: name, value: selection, expanded: expanded) {
                TypeBadge(name: selection)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(selection)
        .accessibilityIdentifier("inspector.type")
        .listRowSeparator(expanded ? .hidden : .automatic, edges: .bottom)
        if expanded {
            let names = Set(model.library.types + [selection])
            InspectorOptions(values: names.sorted { $0.localizedStandardCompare($1) == .orderedAscending },
                             current: selection, edit: nil) { type in
                expanded = false
                if type != selection { selection = type }
            }
        }
    }
}

struct InspectorFolderRow: View {
    @Environment(Workspace.self) private var model
    let path: String
    @Binding var expanded: Bool

    var body: some View {
        let move = FileAction.move(path)
        let folder = move.folder.isEmpty ? model.active?.label ?? tr("menu.vault") : move.folder
        Button { expanded.toggle() } label: {
            InspectorChoice(name: tr("mobile.properties.folder"), value: folder, expanded: expanded) {
                PhosphorMark("folder").foregroundStyle(.tint)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("mobile.properties.folder"))
        .accessibilityValue(folder)
        .accessibilityHint(tr("command.note.moveToFolder"))
        .accessibilityIdentifier("inspector.folder")
        .listRowSeparator(expanded ? .hidden : .automatic, edges: .bottom)
        if expanded {
            MoveDestinations(action: move, inline: true) { target in
                guard case .move(_, let destination, _) = move.operation(target) else { return }
                model.relocateNote(path, to: destination) { expanded = false }
            }
        }
    }
}

struct InspectorStatusPicker: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let key: String
    let field: InspectorField?
    @Binding var expanded: Bool
    let edit: () -> Void
    let select: (String) -> Void

    private var value: String { field?.text ?? "" }
    private var suggestions: [String] {
        let type = model.typeCatalog[editor.note.type]?.definition?.note
        return InspectorSchema.statusChoices(current: value, definition: type, notes: model.library.notes)
    }

    var body: some View {
        let row = InspectorStatusRow(value: value, expanded: expanded, action: toggle)
        if let field {
            row.accessibilityIdentifier("inspector.edit." + key)
                .contextMenu { InspectorDisplayMenu(editor: editor, field: field) }
        } else {
            row.accessibilityIdentifier("inspector.suggest." + key)
        }
        if expanded {
            InspectorOptions(values: suggestions, current: value, edit: openForm, select: choose)
        }
    }

    private func toggle() {
        if field == nil && !canSuggestStatus {
            openForm()
        } else {
            expanded.toggle()
        }
    }

    private var canSuggestStatus: Bool {
        model.listPreferences.suggestedKind(for: key) == .status && !suggestions.isEmpty
    }

    private func choose(_ next: String) {
        expanded = false
        if next != value { select(next) }
    }

    private func openForm() {
        expanded = false
        edit()
    }
}

private struct InspectorStatusRow: View {
    let value: String
    let expanded: Bool
    let action: () -> Void

    var body: some View {
        let name = InspectorKind.status.label
        let text = value.isEmpty ? tr("inspector.properties.none") : value
        Button(action: action) {
            InspectorChoice(name: name, value: text, expanded: expanded) { StatusMark(value: value) }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(text)
        .listRowSeparator(expanded ? .hidden : .automatic, edges: .bottom)
    }
}

private struct StatusMark: View {
    let value: String

    @ViewBuilder var body: some View {
        switch value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "", "draft", "not started":
            PhosphorMark("circle-dashed", size: 20).foregroundStyle(.secondary)
        case "done", "shipped", "finished", "completed":
            PhosphorMark("check-circle", size: 20).foregroundStyle(.green)
        default:
            PhosphorMark("circle-half", size: 20).foregroundStyle(Phosphor.color(ListPropertyChip.status(value).tone))
        }
    }
}

struct InspectorOptions: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let values: [String]
    let current: String
    let edit: (() -> Void)?
    let select: (String) -> Void

    var body: some View {
        if compact {
            PropertyFlow(stacked: false) { choices }
                .padding(.bottom, 12)
        } else {
            choices
        }
    }

    private var compact: Bool { values.count <= 24 && !textSize.isAccessibilitySize }

    @ViewBuilder private var choices: some View {
        ForEach(values, id: \.self) { value in
            let active = value == current
            Button { select(value) } label: {
                option(value, active: active) {
                    if edit == nil { TypeBadge(name: value) } else { StatusMark(value: value) }
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: value))
            .accessibilityAddTraits(active ? .isSelected : [])
            .accessibilityIdentifier((edit == nil ? "inspector.type." : "inspector.status.") + value)
        }
        if let edit {
            Button(action: edit) {
                option(tr("menu.edit"), active: false) { PhosphorMark("pencil-simple", size: 19) }
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("inspector.customStatus")
        }
    }

    private func option<Icon: View>(_ name: String, active: Bool, @ViewBuilder icon: () -> Icon) -> some View {
        HStack(spacing: compact ? 5 : 10) {
            icon().accessibilityHidden(true)
            Text(verbatim: name)
                .fontWeight(active ? .semibold : .regular)
                .lineLimit(compact ? 2 : nil)
                .truncationMode(.middle)
                .multilineTextAlignment(.leading)
            if !compact { Spacer(minLength: 0) }
            if active { PhosphorMark("check", size: 18) }
        }
        .font(optionFont)
        .foregroundStyle(active ? Color.blue : .primary)
        .padding(.horizontal, inset)
        .frame(minHeight: 44)
        .background(fill(active), in: RoundedRectangle(cornerRadius: 22))
        .contentShape(Rectangle())
    }

    private var optionFont: Font { compact ? .subheadline : .body }
    private var inset: CGFloat { compact ? 12 : 0 }

    private func fill(_ active: Bool) -> Color {
        guard compact else { return .clear }
        return active ? .blue.opacity(0.11) : Color(uiColor: .tertiarySystemFill)
    }
}

private struct InspectorChoice<Icon: View>: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let name: String
    let value: String
    let expanded: Bool
    @ViewBuilder let icon: () -> Icon

    var body: some View {
        Group {
            if textSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        heading
                        Spacer(minLength: 0)
                        arrow
                    }
                    Text(verbatim: value)
                        .multilineTextAlignment(.leading)
                        .foregroundStyle(ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.vertical, 9)
            } else {
                LabeledContent {
                    HStack(spacing: 6) {
                        Text(verbatim: value).multilineTextAlignment(.trailing).lineLimit(2).truncationMode(.middle)
                        arrow
                    }
                    .foregroundStyle(ink)
                } label: { heading }
            }
        }
        .frame(minHeight: 46)
        .contentShape(Rectangle())
    }

    private var heading: some View {
        Label {
            Text(name).foregroundStyle(.primary)
        } icon: {
            icon().accessibilityHidden(true)
        }
        .labelStyle(InspectorLabelStyle())
    }

    private var ink: Color { expanded ? .blue : .secondary }
    private var arrow: some View { PhosphorMark("caret-up-down", size: 15).foregroundStyle(ink) }
}

struct InspectorResizeButton: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Binding var detent: PresentationDetent

    var body: some View {
        let expanded = detent == .large
        Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.3)) {
                detent = expanded ? .medium : .large
            }
        } label: {
            PhosphorMark(expanded ? "arrows-in-simple" : "arrows-out-simple").toolbarHitArea()
        }
        .accessibilityLabel(tr(expanded ? "mobile.properties.collapse" : "mobile.properties.expand"))
        .accessibilityIdentifier("inspector.resize")
    }
}
