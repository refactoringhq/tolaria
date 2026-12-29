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
    // Both the chosen file and the destination from the current note must still match.
    func allowsInsertion(of item: MarkdownMedia) -> Bool {
        media.contains {
            $0.path.utf8.elementsEqual(item.path.utf8) && $0.markdown.utf8.elementsEqual(item.markdown.utf8)
        }
    }
}
