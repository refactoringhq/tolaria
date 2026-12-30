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

    private var leadingMark: String {
        switch field.key {
        case "status": InspectorKind.status.mark
        case "date": InspectorKind.date.mark
        case "url": InspectorKind.url.mark
        default: field.kind == .property ? "tag" : "link"
        }
    }

    var body: some View {
        Button(action: choose) {
            HStack(spacing: 8) {
                Label {
                    Text(verbatim: name).foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                } icon: {
                    PhosphorMark(leadingMark).foregroundStyle(.secondary).accessibilityHidden(true)
                }
                .labelStyle(InspectorLabelStyle())
                Spacer(minLength: 8)
                let icon = field.kind == .property ? "plus.circle" : "link.badge.plus"
                if field.kind == .property && !["status", "date", "url"].contains(field.key) {
                    Label(action, phosphor: icon).foregroundStyle(.tint)
                } else {
                    Image(phosphor: icon).foregroundStyle(.tint).accessibilityHidden(true)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowInsets(InspectorLabelStyle.insets)
        .accessibilityLabel(name)
        .accessibilityValue(action)
        .accessibilityIdentifier("inspector.suggest." + field.key)
    }
}
