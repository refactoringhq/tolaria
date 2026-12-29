import UIKit

/// Retain a visible character while the text container wraps at a new width.
/// A scroll offset alone points at different lines after wrapping.
@MainActor
struct EditorViewport {
    private var anchor: Anchor?
    private var width: CGFloat = 0
    private var height: CGFloat = 0
    private var offset: CGFloat = 0
    private var settling = false

    mutating func layout(in view: UITextView) {
        let inset = view.textContainerInset
        let available = view.bounds.width - inset.left - inset.right
        guard available > 0 else { return }
        defer {
            width = available
            height = view.bounds.height
            offset = view.contentOffset.y
        }
        guard !view.isFirstResponder, view.markedTextRange == nil else {
            anchor = nil
            // The keyboard may reduce the height one layout after rotation changes the width.
            if available != width || view.bounds.height < height {
                revealCaretAfterReflow(in: view)
            }
            return
        }
        resize(in: view, changed: available != width)
    }

    // TextKit can finish wrapping after the first rotation layout. Only follow
    // the same insertion point, leaving selections and manual scrolling alone.
    private func revealCaretAfterReflow(in view: UITextView) {
        let selection = view.selectedRange
        guard width > 0, selection.length == 0, selection.location != NSNotFound else { return }
        DispatchQueue.main.async { [weak view] in
            guard let view, view.isFirstResponder, view.markedTextRange == nil,
                  view.selectedRange == selection, !view.isTracking, !view.isDecelerating,
                  let position = view.selectedTextRange?.start else { return }
            let caret = view.caretRect(for: position)
            view.scrollRectToVisible(caret.insetBy(dx: 0, dy: -4), animated: false)
        }
    }

    private mutating func resize(in view: UITextView, changed: Bool) {
        if let anchor, !view.isTracking, changed || settling {
            // Recheck the offset once after TextKit settles its estimates.
            settling = changed
            anchor.restore(in: view, relocate: changed)
            if changed { view.setNeedsLayout() }
            return
        }
        settling = false
        if anchor?.length != view.textStorage.length || offset != view.contentOffset.y {
            anchor = Anchor(view)
        }
    }

    private typealias Anchor = NotePosition.Anchor
}

@MainActor
extension NotePosition.Anchor {
    init?(_ view: UITextView) {
        guard view.contentOffset.y > 0 else { return nil }
        let point = CGPoint(x: view.textContainerInset.left, y: view.bounds.minY + 64)
        guard let sample = view.closestPosition(to: point) else { return nil }
        let position = Self.readingPosition(near: sample, in: view)
        index = view.offset(from: view.beginningOfDocument, to: position)
        length = view.textStorage.length
        distance = view.caretRect(for: position).minY - view.bounds.minY
    }

    // The first word of a wrapped line can move up one line at a new width.
    // Anchor the paragraph instead, unless its start is well above the viewport.
    private static func readingPosition(near sample: UITextPosition, in view: UITextView) -> UITextPosition {
        let offset = view.offset(from: view.beginningOfDocument, to: sample)
        // Bound the search on every scroll, even in a single very long paragraph.
        let length = min(offset, 512)
        let range = NSRange(location: offset - length, length: length)
        let text = view.textStorage.mutableString
        let boundary = text.rangeOfCharacter(from: .newlines, options: .backwards, range: range)
        let start = boundary.location == NSNotFound ? 0 : NSMaxRange(boundary)
        guard start >= range.location, start < offset,
              let paragraph = view.position(from: view.beginningOfDocument, offset: start),
              view.caretRect(for: paragraph).minY >= view.bounds.minY - 64 else { return sample }
        return paragraph
    }

    func restore(in view: UITextView, relocate: Bool) {
        guard view.textStorage.length == length,
              let position = view.position(from: view.beginningOfDocument, offset: index) else { return }
        // Reposition TextKit's viewport as well as the scroll view. Offscreen
        // fragments can otherwise retain estimated positions after rotation.
        if relocate, let manager = view.textLayoutManager, let content = manager.textContentManager,
           let location = content.location(content.documentRange.location, offsetBy: index) {
            manager.textViewportLayoutController.relocateViewport(to: location)
        }
        let origin = view.caretRect(for: position).minY - distance
        let bottom = view.contentSize.height + view.adjustedContentInset.bottom - view.bounds.height
        let target = max(-view.adjustedContentInset.top, min(origin, bottom))
        view.setContentOffset(CGPoint(x: view.contentOffset.x, y: target), animated: false)
    }
}
