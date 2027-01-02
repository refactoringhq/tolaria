import SwiftUI

/// A placeholder opens a prefilled form and never writes an empty key on appearance.
struct InspectorSuggestionRow: View {
    let key: String
    let choose: () -> Void

    static func mark(_ key: String, kind: InspectorKind) -> String {
        switch InspectorSchema.slot(key) {
        case "title": "file-text"
        case "tags": "tag"
        default: kind.mark
        }
    }

    var body: some View {
        let name = InspectorField.displayName(for: key)
        let empty = tr("mobile.properties.empty")
        Button(action: choose) {
            InspectorValueRow(name: name) {
                PhosphorMark(Self.mark(key, kind: .suggested(for: key)), size: 19).foregroundStyle(.tint)
            } value: {
                Text(empty).foregroundStyle(.libraryDetail)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(empty)
        .accessibilityHint(tr("inspector.properties.addProperty"))
        .accessibilityIdentifier("inspector.suggest." + key)
    }
}
