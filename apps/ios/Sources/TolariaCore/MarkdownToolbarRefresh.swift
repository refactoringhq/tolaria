/// Suggestions are rebuilt in the background. The attachment menu reads
/// the latest files when it opens, so only its availability affects the bar.
enum MarkdownToolbarRefresh {
    case keep, attachment, picker

    init(from previous: MarkdownCatalog, to next: MarkdownCatalog, hasPicker: Bool) {
        if previous.id == next.id {
            self = .keep
        } else if hasPicker {
            self = .picker
        } else {
            self = previous.media.isEmpty == next.media.isEmpty ? .keep : .attachment
        }
    }
}

extension MarkdownCatalog {
    // A picker can outlive a file rename. Match the bytes of its path,
    // including the normalization used by the vault.
    func allowsInsertion(of item: MarkdownMedia) -> Bool {
        media.contains { $0.path.utf8.elementsEqual(item.path.utf8) }
    }
}
