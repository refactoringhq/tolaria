import SwiftUI

/// Observe horizontal touches on the row, leaving vertical pans and leading actions to List.
struct NoteSwipePan: UIViewRepresentable {
    let allowed: (CGPoint) -> Bool
    let changed: (CGFloat) -> Void
    let ended: (CGFloat, Bool) -> Void

    func makeUIView(context: Context) -> Anchor { Anchor() }

    func updateUIView(_ view: Anchor, context: Context) {
        view.events = self
    }

    static func dismantleUIView(_ view: Anchor, coordinator: ()) {
        view.detach()
    }

    final class Anchor: UIView, UIGestureRecognizerDelegate {
        var events: NoteSwipePan?
        private var start: CGFloat = 0
        private lazy var pan: UIPanGestureRecognizer = {
            let recognizer = UIPanGestureRecognizer(target: self, action: #selector(track))
            recognizer.delegate = self
            recognizer.maximumNumberOfTouches = 1
            return recognizer
        }()

        override func didMoveToWindow() {
            super.didMoveToWindow()
            detach()
            guard window != nil else { return }
            var parent = superview
            while let node = parent {
                if isListCell(node) || node is UIScrollView {
                    node.addGestureRecognizer(pan)
                    return
                }
                parent = node.superview
            }
        }

        private func isListCell(_ node: UIView) -> Bool {
            node is UICollectionViewCell || node is UITableViewCell
        }

        func detach() {
            pan.view?.removeGestureRecognizer(pan)
        }

        override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            let velocity = pan.velocity(in: self)
            return events?.allowed(velocity) == true
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            let location = touch.location(in: self)
            guard bounds.contains(location), pan.state == .possible else { return false }
            start = location.x
            return true
        }

        @objc private func track() {
            // UIKit starts reporting translation after recognition. Include the first
            // few points of travel so a fast swipe has the same threshold as a slow one.
            if pan.state == .began {
                pan.setTranslation(CGPoint(x: pan.location(in: self).x - start, y: 0), in: self)
            }
            let translation = pan.translation(in: self).x
            switch pan.state {
            case .began, .changed: events?.changed(translation)
            case .ended: events?.ended(translation, false)
            case .cancelled, .failed: events?.ended(translation, true)
            default: break
            }
        }
    }
}
