import Foundation

struct WhiteboardText {
    let items: [WhiteboardRecord]

    func insert(_ label: String, into records: inout WhiteboardObject) {
        let used = Set(records.keys + items.map(\.id))
        if !used.contains("document:document") {
            let document: BoardFields = [
                "gridSize": 20, "id": "document:document", "meta": [:], "name": "", "typeName": "document"
            ]
            records["document:document"] = WhiteboardObject.encode(document)
        }
        let page = pageID(in: &records, used: used)
        let shapes = items.filter { $0.kind == "shape" }
        let identifier = unique("shape:mobile-text-", start: shapes.count + 1, used: used)
        let indexes = Set(shapes.compactMap { $0.fields["index"] as? String })
        let index = unique("a", start: indexes.count + 1, used: indexes)
        let position = (Int(index.dropFirst()) ?? 1) - 1
        let shape: BoardFields = [
            "id": identifier, "typeName": "shape", "type": "text", "index": index,
            "meta": [:], "opacity": 1, "isLocked": false, "parentId": page,
            "x": 96, "y": 96 + position * 56, "rotation": 0, "props": Self.props(label)
        ]
        records[identifier] = WhiteboardObject.encode(shape)
    }

    private func pageID(in records: inout WhiteboardObject, used: Set<String>) -> String {
        if let existing = items.first(where: { $0.kind == "page" }) { return existing.id }
        let name = used.contains("page:page") ? unique("page:mobile-", start: 1, used: used) : "page:page"
        let page: BoardFields = ["id": name, "typeName": "page", "index": "a1", "meta": [:], "name": "Page 1"]
        records[name] = WhiteboardObject.encode(page)
        return name
    }

    private func unique(_ prefix: String, start: Int, used: Set<String>) -> String {
        var index = start
        while used.contains(prefix + String(index)) { index += 1 }
        return prefix + String(index)
    }

    private static func props(_ label: String) -> BoardFields {
        [
            "autoSize": true, "color": "black", "font": "draw", "scale": 1, "size": "m",
            "textAlign": "start", "w": 260, "richText": richText(label)
        ]
    }

    static func richJSON(_ text: String) -> String? { WhiteboardObject.encode(richText(text)) }

    private static func richText(_ text: String) -> BoardFields {
        let paragraphs: [BoardFields] = text.components(separatedBy: "\n").map { line in
            let content = line.isEmpty ? [] : [["type": "text", "text": line]]
            return ["type": "paragraph", "content": content]
        }
        return ["type": "doc", "content": paragraphs]
    }
}
