import SwiftUI

struct InspectorSuggestionRow: View {
    let field: TypeField
    let choose: () -> Void

    private var name: String { Self.title(field.key) }

    static func title(_ key: String) -> String {
        switch key {
        case "status": InspectorKind.status.label
        case "date": InspectorKind.date.label
        case "url": InspectorKind.url.label
        case "belongs_to": tr("neighborhood.belongsTo")
        case "related_to": tr("neighborhood.relatedTo")
        case "has": tr("neighborhood.has")
        default: key
        }
    }

    private var action: String {
        tr(field.kind == .property ? "inspector.properties.addProperty" : "inspector.relationship.add")
    }

    var body: some View {
        Button(action: choose) {
            LabeledContent {
                let icon = field.kind == .property ? "plus.circle" : "link.badge.plus"
                if field.kind == .property && !["status", "date", "url"].contains(field.key) {
                    Label(action, phosphor: icon).foregroundStyle(.tint)
                } else {
                    Image(phosphor: icon).foregroundStyle(.tint).accessibilityHidden(true)
                }
            } label: {
                Text(verbatim: name).foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(minHeight: 46)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowInsets(InspectorLabelStyle.insets)
        .accessibilityLabel(name)
        .accessibilityValue(action)
        .accessibilityIdentifier("inspector.suggest." + field.key)
    }
}
