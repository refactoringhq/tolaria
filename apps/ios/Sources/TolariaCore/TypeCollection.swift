import Foundation

struct TypeSection: Identifiable {
    let name: String
    let definition: TypeDefinition?
    var id: String { name }
    var order: Int { definition?.order ?? .max }
    var label: String { definition?.label ?? TypeCollection.plural(name) }
    var visible: Bool { definition?.visible != false }
    var draft: TypeDraft { TypeDraft(name: name, definition: definition) }
}

struct TypeCollection {
    let all: [TypeSection]
    private let names: [String: String]
    private let resolved: [String: String]

    var visible: [TypeSection] { all.filter(\.visible) }

    init(notes: [Note]) {
        let definitions = notes.compactMap(TypeDefinition.init)
        let names = Set(notes.filter { $0.type != "Type" }.map(\.type))
        self.init(names: Array(names), definitions: definitions)
    }

    init(names: [String], definitions: [TypeDefinition]) {
        var labels = Self.index(definitions)
        var sections = [String: TypeSection]()
        for definition in definitions {
            let item = TypeSection(name: definition.name, definition: definition)
            sections[item.name.folded] = item
        }
        for raw in names {
            let name = TypeName(raw).instanceName
            let key = TypeName(name).slug
            if labels[key] != nil { continue }
            labels[key] = name
            sections[name.folded] = TypeSection(name: name, definition: nil)
        }
        self.names = labels
        // Resolve once per spelling in this catalog, after all aliases are known.
        // List filters and sidebar counts can then share the same lookup.
        resolved = names.reduce(into: [:]) { index, raw in
            index[raw] = Self.resolve(raw, using: labels)
        }
        all = sections.values.sorted {
            if $0.order != $1.order { return $0.order < $1.order }
            return $0.name.localizedStandardCompare($1.name) == .orderedAscending
        }
    }

    subscript(name: String) -> TypeSection? {
        let target = canonical(name).folded
        return all.first { $0.name.folded == target }
    }

    func canonical(_ name: String) -> String {
        resolved[name] ?? Self.resolve(name, using: names)
    }

    private static func resolve(_ raw: String, using labels: [String: String]) -> String {
        let type = TypeName(raw)
        return labels[type.slug] ?? type.instanceName
    }

    func rows(_ type: String, in notes: [Note], archived: Bool) -> [Note] {
        let name = canonical(type)
        let filtered = notes.filter { $0.archived == archived && canonical($0.type) == name }
        guard let sort = self[name]?.definition?.sort, !sort.isEmpty else { return filtered }
        return ViewSort(sort).ordered(filtered)
    }

    func counts(in notes: [Note], pending: ListProjection? = nil) -> [String: Int] {
        let changes = pending?.isEmpty == false ? pending : nil
        var counts = [String: Int]()
        for note in notes {
            let state = changes?.state(of: note)
            if state?.removed == true || (state?.archived ?? note.archived) { continue }
            counts[canonical(note.type), default: 0] += 1
        }
        return counts
    }

    static func plural(_ name: String) -> String {
        if name == "Person" { return "People" }
        guard name.range(of: #"\p{Latin}$"#, options: .regularExpression) != nil else { return name }
        if ["s", "x", "ch", "sh"].contains(where: name.hasSuffix) { return name + "es" }
        if name.hasSuffix("y"), name.range(of: #"[aeiou]y$"#, options: [.caseInsensitive, .regularExpression]) == nil {
            return String(name.dropLast()) + "ies"
        }
        return name + "s"
    }

    private static func index(_ definitions: [TypeDefinition]) -> [String: String] {
        var names = [String: String]()
        for item in definitions { names[TypeName(item.name).slug] = item.name }
        for item in definitions {
            let aliases = item.note.aliases + [plural(item.name), item.label ?? ""]
            for alias in aliases where !alias.isEmpty {
                let key = TypeName(alias).slug
                if names[key] == nil { names[key] = item.name }
            }
        }
        return names
    }
}

struct TypeTarget: Identifiable {
    let label: String
    let path: String

    var id: String { path }
    var link: String { "[[" + path.wikilinkPath + "]]" }

    static func choices(in notes: [Note], excluding path: String?, query: String) -> [TypeTarget] {
        let text = query.folded
        return notes.lazy.filter { note in
            guard note.path != path, !note.archived else { return false }
            let keys = [note.title, note.path] + note.aliases
            return text.isEmpty || keys.contains { $0.folded.contains(text) }
        }.prefix(80).map { TypeTarget(label: $0.title, path: $0.path) }
    }
}
