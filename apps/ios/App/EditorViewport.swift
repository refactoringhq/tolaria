import UIKit

/// Retain a visible character while the text container wraps at a new width.
/// A scroll offset alone points at different lines after wrapping.
@MainActor
struct EditorViewport {
    private var anchor: Anchor?
    private var width: CGFloat = 0
    private var offset: CGFloat = 0
    private var settling = false

    mutating func layout(in view: UITextView) {
        let inset = view.textContainerInset
        let available = view.bounds.width - inset.left - inset.right
        guard available > 0 else { return }
        defer {
            width = available
            offset = view.contentOffset.y
        }
        guard !view.isFirstResponder, view.markedTextRange == nil else {
            anchor = nil
            return
        }
        resize(in: view, changed: available != width)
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

    @MainActor
    private struct Anchor {
        let index: Int
        let length: Int
        let distance: CGFloat

        init?(_ view: UITextView) {
            guard view.contentOffset.y > 0 else { return nil }
            let point = CGPoint(x: view.textContainerInset.left, y: view.bounds.minY + 64)
            guard let position = view.closestPosition(to: point) else { return nil }
            index = view.offset(from: view.beginningOfDocument, to: position)
            length = view.textStorage.length
            distance = view.caretRect(for: position).minY - view.bounds.minY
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
}
