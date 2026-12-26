import UIKit

/// A temporary return point for the same note, held only by its editor session.
/// The text view owns TextKit's typing history. Never borrow a mounted view.
@MainActor
final class EditorPanePosition {
    private let original: ObjectIdentifier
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
    }
}
