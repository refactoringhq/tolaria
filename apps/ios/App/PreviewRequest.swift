import Foundation

enum PreviewKind: String, Sendable {
    case inlineMath, displayMath, mermaid

    var library: String { self == .mermaid ? "mermaid.min" : "katex.min" }
}

struct PreviewRequest: Equatable, Sendable {
    let kind: PreviewKind
    let source: String
    let dark: Bool

    var isValid: Bool {
        let limit = kind == .mermaid ? 48_000 : 16_000
        guard source.utf8.count <= limit else { return false }
        let text = source.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return false }
        if kind != .mermaid { return true }
        // Per-diagram directives and frontmatter must never override the renderer policy.
        return !text.hasPrefix("---") && !text.contains("%%{")
    }

    var arguments: [String: Any] {
        ["source": source, "display": kind == .displayMath, "dark": dark]
    }

    func librarySource() -> String? {
        guard let url = Bundle.main.url(forResource: kind.library, withExtension: "js") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }
}
