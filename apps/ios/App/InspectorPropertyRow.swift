import SwiftUI

struct InspectorPropertyRow: View {
    let field: InspectorField
    let edit: () -> Void
    let apply: (String) -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: edit) {
                InspectorValueRow(name: field.displayName) {
                    PhosphorMark(InspectorSuggestionRow.mark(field.key, kind: field.kind), size: 19)
                        .foregroundStyle(.tint)
                } value: {
                    if field.text.isEmpty {
                        Text(tr("mobile.properties.empty")).foregroundStyle(.libraryDetail)
                    } else if field.switchValue == nil {
                        InspectorDisplayValue(field: field)
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("inspector.edit." + field.key)
            if let checked = field.switchValue {
                let state = Binding(get: { checked }, set: { apply(String($0)) })
                Toggle(field.displayName, isOn: state).labelsHidden()
            } else if field.kind == .url, let url = InspectorKind.webURL(field.text) {
                Link(destination: url) {
                    Label(tr("mobile.status.open"), phosphor: "arrow-square-out")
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
    private static let titles = [
        "title": tr("noteList.sort.title"),
        "status": InspectorKind.status.label,
        "date": InspectorKind.date.label,
        "url": InspectorKind.url.label,
        "tags": InspectorKind.list.label,
        "belongs_to": tr("neighborhood.belongsTo"),
        "related_to": tr("mobile.properties.related"),
        "has": tr("neighborhood.has")
    ]

    static func displayName(for key: String) -> String {
        titles[InspectorSchema.slot(key)] ?? key
    }

    var displayName: String { Self.displayName(for: key) }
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
