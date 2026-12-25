import Foundation
import Yams

enum MergedView {
    private static let operations: Set<String> = [
        "equals", "not_equals", "contains", "not_contains", "any_of",
        "none_of", "is_empty", "is_not_empty", "before", "after"
    ]

    static func accepts(_ root: Node) -> Bool {
        guard let mapping = root.mapping else { return false }
        guard let filters = mapping["filters"] else { return true }
        return group(filters, depth: 0)
    }

    private static func group(_ node: Node, depth: Int) -> Bool {
        guard depth <= 32, let mapping = node.mapping else { return false }
        let all = mapping["all"]
        let any = mapping["any"]
        guard (all == nil) != (any == nil), let selected = all ?? any else { return false }
        if selected.tag == Tag(.null) { return true }
        guard let terms = selected.sequence else { return false }
        return terms.allSatisfy { term($0, depth: depth + 1) }
    }

    private static func term(_ node: Node, depth: Int) -> Bool {
        guard let mapping = node.mapping else { return false }
        if mapping["all"] != nil || mapping["any"] != nil { return group(node, depth: depth) }
        guard let operation = mapping["op"]?.scalar?.string else { return false }
        return validField(mapping["field"]) && operations.contains(operation)
    }

    private static func validField(_ node: Node?) -> Bool {
        guard let field = node, field.tag == Tag(.str), let name = field.scalar?.string else { return false }
        return !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}
