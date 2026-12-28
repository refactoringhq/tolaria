import SwiftUI

/// Changing the presentation from a row never converts that note's YAML value.
struct InspectorDisplayMenu: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    let field: InspectorField

    var body: some View {
        let selection = Binding(get: { current }, set: apply)
        Picker(tr("inspector.properties.displayAs"), selection: selection) {
            Label(tr("mobile.git.auto"), phosphor: "magic-wand").tag(InspectorKind.text)
            ForEach(InspectorKind.allCases.filter { $0 != .text }, id: \.self) { kind in
                Label(kind.label, phosphor: kind.icon).tag(kind)
            }
        }
        .pickerStyle(.menu)
        .disabled(model.vaultPreferencesUnavailable || !model.canEditAppearance(editor))
        .accessibilityIdentifier("inspector.displayAs")
    }

    private var current: InspectorKind {
        let key = field.key.trimmingCharacters(in: .whitespacesAndNewlines)
        return model.listPreferences.displayModes[key] ?? .text
    }

    private func apply(_ selection: InspectorKind) {
        guard model.canEditAppearance(editor), let vault = model.active else { return }
        let edit = PropertyDisplayEdit(key: field.key, kind: selection)
        model.saveDisplayMode(edit, in: vault)
    }
}

struct InspectorDisplayValue: View {
    let field: InspectorField

    var body: some View {
        Group {
            if field.text.isEmpty {
                Text(tr("inspector.properties.none")).foregroundStyle(.secondary)
            } else {
                value
            }
        }
        .multilineTextAlignment(.trailing)
        .lineLimit(3)
    }

    @ViewBuilder private var value: some View {
        switch field.kind {
        case .number:
            label.monospacedDigit()
        case .status:
            let tone = ListPropertyChip.status(field.text).tone
            Text(verbatim: field.text)
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 8).padding(.vertical, 3)
                .background(Phosphor.color(tone).opacity(0.15), in: Capsule())
        case .color:
            HStack(spacing: 5) {
                if let color = InspectorSwatch.color(field.text) {
                    Circle().fill(color).frame(width: 14, height: 14)
                        .overlay(Circle().strokeBorder(.quaternary))
                        .accessibilityHidden(true)
                }
                label
            }
        case .date:
            if let date = InspectorDate.parse(field.text) {
                Text(date, format: .dateTime.month(.wide).day().year()).foregroundStyle(.secondary)
            } else {
                label
            }
        case .url:
            Text(verbatim: field.text).foregroundStyle(.tint)
        default:
            label
        }
    }

    private var label: some View {
        Text(verbatim: field.text).foregroundStyle(.secondary)
    }
}

enum InspectorSwatch {
    static func color(_ hex: String) -> Color? {
        let text = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        let expanded = text.count == 3 ? text.map { String(repeating: String($0), count: 2) }.joined() : text
        guard expanded.count == 6, let rgb = UInt32(expanded, radix: 16) else { return nil }
        return Color(red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}
