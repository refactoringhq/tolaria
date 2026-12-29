import SwiftUI

enum Phosphor {
    static let icons: [String: Int] = {
        guard let url = Bundle.main.url(forResource: "TypeIcons", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [:] }
        return (try? JSONDecoder().decode([String: Int].self, from: data)) ?? [:]
    }()

    static func glyph(_ value: String) -> String {
        let slug = value.replacingOccurrences(of: #"([a-z0-9])([A-Z])"#, with: "$1-$2",
                                             options: .regularExpression).lowercased()
        if let code = icons[slug], let scalar = UnicodeScalar(code) { return String(scalar) }
        if value.count == 1 { return value }
        return icons["note"].flatMap(UnicodeScalar.init).map(String.init) ?? "•"
    }

    static func color(_ value: String?) -> Color {
        guard let key = value?.lowercased() else { return .accentColor }
        let palette: [String: Color] = [
            "green": .green, "orange": .orange, "red": .red, "blue": .blue, "purple": .purple, "pink": .pink,
            "yellow": .yellow, "gray": .gray, "teal": .teal, "indigo": .indigo, "mint": .mint, "cyan": .cyan
        ]
        if let color = palette[key] { return color }
        guard key.hasPrefix("#"), key.count == 7, let hex = Int(key.dropFirst(), radix: 16) else {
            return .accentColor
        }
        return Color(red: Double(hex >> 16) / 255, green: Double((hex >> 8) & 255) / 255,
                     blue: Double(hex & 255) / 255)
    }
}

struct TypeBadge: View {
    @Environment(Workspace.self) private var model
    @Environment(\.backgroundProminence) private var prominence
    @ScaledMetric(relativeTo: .body) private var size = 21.0
    let name: String
    var icon: String?
    var color: String?

    static func fallback(for name: String) -> String {
        let icons = ["person": "user", "project": "rocket", "type": "shapes", "topic": "tag", "event": "calendar-blank"]
        return icons[name.lowercased()] ?? "note"
    }

    var body: some View {
        let type = model.definitions[name.folded]
        let glyph = Text(Phosphor.glyph(icon ?? type?.icon ?? Self.fallback(for: name)))
        Group {
            if prominence == .increased {
                glyph
            } else {
                glyph.foregroundStyle(Phosphor.color(color ?? type?.color))
            }
        }
        .font(.custom("Phosphor", size: 21, relativeTo: .body))
        .frame(width: size + 3, height: size + 3)
        .accessibilityLabel(name)
    }
}

extension Workspace {
    var shownTypes: [String] { typeCatalog.visible.map(\.name) }

    func sidebarTitle(_ scope: CollectionScope) -> String {
        if case .type(let name) = scope { return typeCatalog[name]?.label ?? name }
        return scope.title
    }
}

struct NewTypePanel: View {
    @Environment(Workspace.self) private var model
    @State private var name = ""

    private var valid: Bool {
        !model.busy && (try? TypeDefinition.create(name: name, notes: model.library.notes, now: Date())) != nil
    }

    var body: some View {
        Form {
            TextField(tr("sidebar.section.typeName"), text: $name)
                .textInputAutocapitalization(.words)
                .accessibilityIdentifier("type.name")
        }
        .navigationTitle(tr("command.note.newType"))
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.create"), action: create).disabled(!valid)
            }
        }
    }

    private func create() {
        if valid { model.create(type: "Type", title: name) }
    }
}
