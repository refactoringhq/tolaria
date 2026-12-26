import Foundation

/// A title save invalidates note choices, but the file inventory has its
/// own lifetime. Keep a stable attachment menu while the new titles load.
struct SuggestionSnapshot {
    struct Input: Equatable {
        let session: UUID
        let revision: UUID
        let assets: UUID
    }

    static let empty = MarkdownCatalog()
    private let input: Input
    private let complete: MarkdownCatalog
    private let attachments: MarkdownCatalog

    init(_ input: Input, catalog: MarkdownCatalog) {
        self.input = input
        complete = catalog
        attachments = MarkdownCatalog(media: catalog.media)
    }

    func catalog(for next: Input) -> MarkdownCatalog {
        guard input.session == next.session, input.assets == next.assets else { return Self.empty }
        return input.revision == next.revision ? complete : attachments
    }
}
