import Foundation

typealias BoardFields = [String: Any]

struct WhiteboardRecord {
    let key: String
    let fields: BoardFields

    var id: String { fields["id"] as? String ?? key }
    var kind: String? { fields["typeName"] as? String }
    var type: String? { fields["type"] as? String }
    var props: BoardFields { fields["props"] as? BoardFields ?? [:] }
    var text: String { props["text"] as? String ?? Self.plainText(props["richText"], level: 0) }

    func binds(_ identifier: String) -> Bool {
        guard kind == "binding" else { return false }
        return fields["fromId"] as? String == identifier || fields["toId"] as? String == identifier
    }

    private static func plainText(_ value: Any?, level: Int) -> String {
        guard let node = value as? BoardFields else { return "" }
        if let text = node["text"] as? String { return text }
        if node["type"] as? String == "hardBreak" { return "\n" }
        let children = node["content"] as? [BoardFields] ?? []
        return children.map { plainText($0, level: level + 1) }.joined(separator: level == 0 ? "\n" : "")
    }
}

struct WhiteboardSnapshot {
    private let root: WhiteboardObject
    private let path: [String]
    private let records: WhiteboardObject
    let items: [WhiteboardRecord]

    init?(_ source: String) {
        guard source.utf8.count <= 4_194_304,
              let data = try? JSONSerialization.jsonObject(with: Data(source.utf8)) as? BoardFields,
              let root = WhiteboardObject(source),
              let location = Self.location(data) else { return nil }
        let container = location.path.dropLast().reduce(Optional(root)) { WhiteboardObject($0?[$1]) }
        guard let name = location.path.last, let records = WhiteboardObject(container?[name]),
              records.keys.count == location.fields.count else { return nil }
        self.root = root
        self.records = records
        path = location.path
        items = records.keys.compactMap { key in
            guard let value = location.fields[key] as? BoardFields else { return nil }
            return WhiteboardRecord(key: key, fields: value)
        }
        guard Set(items.map(\.id)).count == items.count else { return nil }
    }

    private static func location(_ data: BoardFields) -> (path: [String], fields: BoardFields)? {
        for name in ["store", "records"] {
            if let fields = data[name] as? BoardFields { return ([name], fields) }
        }
        guard let document = data["document"] as? BoardFields,
              let fields = document["records"] as? BoardFields else { return nil }
        return (["document", "records"], fields)
    }

    var textShapes: [WhiteboardRecord] { items.filter { $0.kind == "shape" && $0.type == "text" } }

    func updating(_ identifier: String, text: String) -> String? {
        guard let target = textShapes.first(where: { $0.id == identifier }),
              !target.text.utf8.elementsEqual(text.utf8),
              var record = WhiteboardObject(records[target.key]), var props = WhiteboardObject(record["props"]),
              target.fields["props"] is BoardFields else { return nil }
        props["richText"] = WhiteboardText.richJSON(text)
        if target.props["text"] is String { props["text"] = WhiteboardObject.encode(text) }
        record["props"] = props.source
        var changed = records
        changed[target.key] = record.source
        return replacing(changed)
    }

    func removing(_ identifier: String) -> String? {
        guard let target = textShapes.first(where: { $0.id == identifier }) else { return nil }
        var changed = records
        let bindings = items.filter { $0.binds(identifier) }.map(\.key)
        changed.remove(Set(bindings + [target.key]))
        return replacing(changed)
    }

    func adding(_ text: String) -> String? {
        let label = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !label.isEmpty else { return nil }
        var changed = records
        WhiteboardText(items: items).insert(label, into: &changed)
        return replacing(changed)
    }

    private func replacing(_ changed: WhiteboardObject) -> String? {
        var output = changed.source
        var current = Optional(root)
        var parents: [(WhiteboardObject, String)] = []
        for name in path {
            guard let object = current else { return nil }
            parents.append((object, name))
            current = WhiteboardObject(object[name])
        }
        for (parent, name) in parents.reversed() {
            var next = parent
            next[name] = output
            output = next.source
        }
        return output.utf8.count <= 4_194_304 ? output : nil
    }
}
