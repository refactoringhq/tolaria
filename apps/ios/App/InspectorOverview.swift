import SwiftUI

struct InspectorTypePicker: View {
    @Environment(Workspace.self) private var model
    @Binding var selection: String

    var body: some View {
        Menu {
            Picker(tr("mobile.properties.type"), selection: $selection) {
                ForEach(Set(model.library.types + [selection]).sorted(), id: \.self) { type in
                    Text(verbatim: type).tag(type)
                }
            }
        } label: {
            InspectorChoice(name: tr("mobile.properties.type"), value: selection) {
                TypeBadge(name: selection)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("mobile.properties.type"))
        .accessibilityValue(selection)
        .accessibilityIdentifier("inspector.type")
    }
}

struct InspectorFolderRow: View {
    @Environment(Workspace.self) private var model
    let path: String
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Binding var expanded: Bool

    var body: some View {
        let move = FileAction.move(path)
        let folder = move.folder.isEmpty ? model.active?.label ?? tr("menu.vault") : move.folder
        Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.26)) {
                expanded.toggle()
            }
        } label: {
            InspectorChoice(name: tr("mobile.properties.folder"), value: folder) {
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

struct InspectorStatusRow: View {
    let value: String
    let action: () -> Void

    var body: some View {
        let name = InspectorKind.status.label
        let tone = Phosphor.color(ListPropertyChip.status(value).tone)
        Button(action: action) {
            InspectorChoice(name: name, value: value.isEmpty ? tr("inspector.properties.none") : value) {
                PhosphorMark(value.isEmpty ? "circle-dashed" : "circle-half")
                    .foregroundStyle(value.isEmpty ? Color.secondary : tone)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(value.isEmpty ? tr("inspector.properties.none") : value)
    }
}

private struct InspectorChoice<Icon: View>: View {
    let name: String
    let value: String
    @ViewBuilder let icon: () -> Icon

    var body: some View {
        LabeledContent {
            HStack(spacing: 6) {
                Text(verbatim: value).multilineTextAlignment(.trailing).lineLimit(2).truncationMode(.middle)
                PhosphorMark("caret-up-down", size: 15)
            }
            .foregroundStyle(.secondary)
        } label: {
            HStack(spacing: 9) {
                icon().frame(minWidth: 24).accessibilityHidden(true)
                Text(name).foregroundStyle(.primary)
            }
        }
        .frame(minHeight: 46)
        .contentShape(Rectangle())
    }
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
            PhosphorMark(expanded ? "arrows-in-simple" : "arrows-out-simple")
        }
        .accessibilityLabel(tr(expanded ? "mobile.properties.collapse" : "mobile.properties.expand"))
        .accessibilityIdentifier("inspector.resize")
    }
}
