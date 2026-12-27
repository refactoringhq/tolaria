import UIKit

/// A temporary return point for the same note, held only by its editor session.
/// The text view owns TextKit's typing history. Never borrow a mounted view.
@MainActor
final class EditorPanePosition {
    private let original: ObjectIdentifier?
    private var anchor: NotePosition.Anchor?
    private let text: String
    private let raw: Bool
    private let selection: NSRange
    private let offset: CGFloat
    let focused: Bool
    private var detached: MarkdownTextInput?

    init?(_ tools: NoteEditorTools) {
        guard let coordinator = tools.editor, let view = coordinator.input,
              view.markedTextRange == nil, view.window != nil else { return nil }
        original = ObjectIdentifier(view)
        text = view.text
        raw = coordinator.sourceMode
        selection = view.selectedRange
        offset = view.contentOffset.y
        focused = view.isFirstResponder || tools.editingBeforePalette
    }

    init(visit: NotePosition, text: String) {
        original = nil
        self.text = text
        raw = visit.raw
        selection = visit.selection
        offset = visit.offset
        anchor = visit.anchor
        focused = false
    }

    func retainForUndo(_ view: MarkdownTextInput) {
        guard original == ObjectIdentifier(view), view.markedTextRange == nil else { return }
        detached = view
    }

    func matches(_ owner: NoteTextView) -> Bool {
        raw == owner.sourceMode && text.utf8.elementsEqual(owner.text.utf8)
    }

    func takeInput() -> MarkdownTextInput? {
        defer { detached = nil }
        guard let view = detached, view.window == nil, view.superview == nil,
              view.delegate == nil, text.utf8.elementsEqual(view.text.utf8) else { return nil }
        return view
    }

    func restore(in view: MarkdownTextInput, owner: NoteTextView) {
        guard matches(owner), view.markedTextRange == nil,
              text.utf8.elementsEqual(view.text.utf8) else { return }
        if focused && !owner.readOnly { view.becomeFirstResponder() }
        view.selectedRange = selection
        view.layoutIfNeeded()
        let bottom = view.contentSize.height + view.adjustedContentInset.bottom - view.bounds.height
        let restored = max(-view.adjustedContentInset.top, min(offset, bottom))
        view.setContentOffset(CGPoint(x: view.contentOffset.x, y: restored), animated: false)
        if let anchor {
            anchor.restore(in: view, relocate: true)
            view.layoutIfNeeded()
            anchor.restore(in: view, relocate: false)
            settle(anchor, in: view)
        }
    }

    private func settle(_ anchor: NotePosition.Anchor, in view: MarkdownTextInput) {
        // Navigation can resize the input after the bottom toolbar returns.
        // Recheck the same paragraph when the transition finishes, before typing.
        let restore = { @MainActor [weak view] in
            guard let view, view.window != nil, !view.isTracking, !view.isDecelerating,
                  !view.isFirstResponder, view.markedTextRange == nil else { return }
            view.layoutIfNeeded()
            anchor.restore(in: view, relocate: false)
        }
        var parent: UIResponder? = view
        while let source = parent {
            if let controller = source as? UIViewController, let transition = controller.transitionCoordinator,
               transition.animate(alongsideTransition: nil, completion: { _ in restore() }) { return }
            parent = source.next
        }
        DispatchQueue.main.async { restore() }
    }
}

extension EditorSession {
    var visitPosition: NotePosition {
        var result = NotePosition(text: text)
        result.raw = raw
        result.reading = reading
        result.readingLine = readingLine
        result.landmark = readingLandmark
        result.readingOffset = readingOffset
        if let input = tools.editor?.input, input.markedTextRange == nil, !reading {
            result.selection = input.selectedRange
            result.offset = input.contentOffset.y
            result.anchor = NotePosition.Anchor(input)
        }
        return result
    }

    func restoreVisit(_ position: NotePosition?) {
        guard let position else { return }
        if position.raw && !raw { toggleSource() }
        guard position.raw == raw, position.matches(text) else { return }
        readingOffset = position.readingOffset
        readingLine = position.readingLine
        readingLandmark = position.landmark
        reading = position.reading && canToggleReading
        if !reading { tools.panePosition = EditorPanePosition(visit: position, text: text) }
    }
}
