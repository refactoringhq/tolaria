import SwiftUI

struct InspectorPropertyRow: View {
    let field: InspectorField
    let edit: () -> Void
    let apply: (String) -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: edit) {
                LabeledContent {
                    if field.switchValue == nil { InspectorDisplayValue(field: field) }
                } label: {
                    Label {
                        Text(verbatim: field.displayName).foregroundStyle(.primary)
                    } icon: {
                        PhosphorMark(field.kind.mark).foregroundStyle(.tint)
                    }
                    .labelStyle(InspectorLabelStyle())
                }
                .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("inspector.edit." + field.key)
            if let checked = field.switchValue {
                let state = Binding(get: { checked }, set: { apply(String($0)) })
                Toggle(field.displayName, isOn: state).labelsHidden()
            } else if field.kind == .url, let url = InspectorKind.webURL(field.text) {
                Link(destination: url) {
                    Label(tr("mobile.status.open"), systemImage: "arrow.up.right.square")
                        .labelStyle(.iconOnly)
                }
                .buttonStyle(.borderless)
            } else {
                PhosphorMark("caret-right", size: 15).foregroundStyle(.tertiary)
                    .flipsForRightToLeftLayoutDirection(true)
                    .accessibilityHidden(true)
            }
        }
    }
}

extension InspectorField {
    var displayName: String {
        switch NoteHeader.canonical(key) {
        case "status": InspectorKind.status.label
        case "tags": InspectorKind.list.label
        case "title": tr("inspector.relationship.noteTitle")
        default: key
        }
    }
}

extension InspectorKind {
    var label: String { tr("inspector.properties.valueKind." + rawValue) }

    var mark: String {
        switch self {
        case .text: "text-align-left"
        case .number: "hash"
        case .date: "calendar-blank"
        case .boolean: "toggle-right"
        case .status: "circle-dashed"
        case .url: "link"
        case .list: "tag"
        case .color: "palette"
        }
    }

    var icon: String {
        switch self {
        case .text: "text.alignleft"
        case .number: "number"
        case .date: "calendar"
        case .boolean: "switch.2"
        case .status: "circle.dotted"
        case .url: "link"
        case .list: "tag"
        case .color: "paintpalette"
        }
    }
}
