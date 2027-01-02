import UIKit

/// A temporary decoration in the scrolling content. Never replace text attributes:
/// they can include Find matches, links and the source of a rendered table.
@MainActor
final class BlockJumpFocus: UIView {
    private let span: NSRange
    private let selection: NSRange
    private let length: Int
    private let strip = UIView()
    private var measured: CGSize

    init(span: NSRange, input: MarkdownTextInput) {
        self.span = span
        selection = input.selectedRange
        length = input.textStorage.length
        measured = input.bounds.size
        super.init(frame: input.bounds)
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        strip.layer.cornerRadius = 6
        strip.layer.cornerCurve = .continuous
        strip.backgroundColor = Self.color(in: input)
        strip.isHidden = UIAccessibility.isReduceMotionEnabled
        addSubview(strip)
    }

    required init?(coder: NSCoder) { nil }

    func show(in input: MarkdownTextInput) {
        input.addSubview(self)
        NotificationCenter.default.addObserver(self, selector: #selector(textChanged(_:)),
                                               name: UITextView.textDidChangeNotification, object: input)
        // TextKit 2 can still have estimates for an offscreen or just-unfolded section.
        if let manager = input.textLayoutManager, let content = manager.textContentManager,
           let location = content.location(content.documentRange.location, offsetBy: span.location) {
            manager.textViewportLayoutController.relocateViewport(to: location)
        }
        centerTarget()
        DispatchQueue.main.async { [weak self] in self?.settle() }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard measured != bounds.size else { return }
        measured = bounds.size
        // The keyboard or a resized iPad column can change wrapping during dismissal.
        DispatchQueue.main.async { [weak self] in self?.centerTarget() }
    }

    private func settle() {
        centerTarget()
        guard superview != nil, !UIAccessibility.isReduceMotionEnabled else { return removeFromSuperview() }
        UIView.animate(withDuration: 0.7, delay: 0, options: [.allowUserInteraction, .curveLinear]) {
            self.strip.alpha = 0
        } completion: { _ in
            self.removeFromSuperview()
        }
    }

    @objc private func textChanged(_ notification: Notification) {
        removeFromSuperview()
    }

    private func centerTarget() {
        guard let input = superview as? MarkdownTextInput, input.window != nil,
              input.selectedRange == selection, input.textStorage.length == length,
              input.markedTextRange == nil, !input.isTracking, !input.isDecelerating
        else { return removeFromSuperview() }
        input.layoutIfNeeded()
        guard let viewport = Self.viewport(in: input), let block = blockFrame(in: input) else {
            input.scrollRangeToVisible(selection)
            return
        }
        let offset = CGPoint(x: input.contentOffset.x, y: viewport.offset(for: block))
        input.setContentOffset(offset, animated: false)
        frame.origin = input.bounds.origin
        strip.frame = input.convert(block.insetBy(dx: -5, dy: -3), to: self)
    }

    private static func viewport(in input: MarkdownTextInput) -> BlockJumpViewport? {
        let insets = input.adjustedContentInset
        let keyboard = input.superview.map { input.convert($0.keyboardLayoutGuide.layoutFrame, from: $0) }
        return BlockJumpViewport(bounds: input.bounds, contentHeight: input.contentSize.height,
                                 top: insets.top, bottom: insets.bottom, keyboard: keyboard ?? .null)
    }

    private func blockFrame(in input: MarkdownTextInput) -> CGRect? {
        guard let range = input.textRange(for: span) else { return nil }
        let first = input.caretRect(for: range.start)
        let last = input.caretRect(for: range.end)
        let area = first.union(last)
        guard area.minY.isFinite, area.height.isFinite else { return nil }
        let insets = input.textContainerInset
        let width = max(0, input.bounds.width - insets.left - insets.right)
        let height = previewHeight(in: input) ?? max(18, area.height)
        return CGRect(x: insets.left, y: area.minY, width: width, height: height)
    }

    private func previewHeight(in input: MarkdownTextInput) -> CGFloat? {
        let formulas = input.formulas
        guard let item = formulas.items.first(where: { $0.span.location == span.location }),
              !formulas.editing.contains(item.index), let kind = item.key.block, let style = formulas.style,
              let image = formulas.images[item.key]?.image else { return nil }
        return EditorFormulas.projection(image, width: style.width, kind: kind).height
    }

    private static func color(in input: MarkdownTextInput) -> UIColor {
        guard input.traitCollection.userInterfaceIdiom == .pad else { return .secondarySystemFill }
        let dark = input.traitCollection.userInterfaceStyle == .dark
        return input.tintColor.withAlphaComponent(dark ? 0.25 : 0.11)
    }
}
