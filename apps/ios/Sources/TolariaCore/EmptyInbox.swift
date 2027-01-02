import Foundation

extension Library {
    /// Templates are stored as Type documents. A vault can already have
    /// templates when the first actual note is still waiting to be written.
    var awaitingFirstNote: Bool { notes.allSatisfy { $0.type == "Type" } }
}

extension TypeCollection {
    var templates: [TypeSection] {
        visible.filter {
            guard let template = $0.definition?.template else { return false }
            return !template.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }
}
