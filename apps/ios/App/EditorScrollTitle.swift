import SwiftUI

@Observable @MainActor
final class EditorScrollTitle {
    private(set) var value = ""
    private(set) var scrolled = false
    var readingScrolled = false
    private(set) var current = ""
    @ObservationIgnored private var pastTop = false
    @ObservationIgnored private var update: Task<Void, Never>?

    func refresh(_ text: String, tokens: [MarkdownToken], raw: Bool) {
        let next = raw ? "" : EditorDisplay.title(in: text, tokens: tokens) ?? ""
        guard current != next else { return }
        current = next
        publish()
    }

    func scroll(_ view: UIScrollView) {
        let next = view.contentOffset.y + view.adjustedContentInset.top > 8
        guard pastTop != next else { return }
        pastTop = next
        publish()
    }

    private func publish() {
        update?.cancel()
        let next = pastTop ? current : ""
        let nextScrolled = pastTop
        guard value != next || scrolled != nextScrolled else { return }
        update = Task { @MainActor [weak self] in
            guard !Task.isCancelled else { return }
            self?.value = next
            self?.scrolled = nextScrolled
        }
    }
}

extension NoteTextView.Coordinator {
    func initialCursor(in text: String) -> Int {
        let range = (text as NSString).range(of: #"(?m)^ {0,3}#[ \t]+"#, options: .regularExpression)
        return range.location == NSNotFound ? 0 : NSMaxRange(range)
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        owner.scrollTitle?.scroll(scrollView)
    }

    func richEdit(in input: UITextView, range: NSRange, replacement: String) -> MarkdownEdit? {
        guard !owner.sourceMode, !owner.currentMode(), !owner.readOnly, input.markedTextRange == nil else {
            return nil
        }
        if replacement.isEmpty, input.selectedRange.length == 0,
           NSMaxRange(range) == input.selectedRange.location {
            let view = input as? MarkdownTextInput
            if let reveal = view?.formulas.revealBeforeDeleting(range) { return reveal }
            if let edit = EditorDisplay.backspace(range, in: input.text, tokens: style.tokens) { return edit }
        }
        return EditorLinkEdit.adjusted(range, inserting: replacement, in: input.text, tokens: style.tokens)
    }
}
