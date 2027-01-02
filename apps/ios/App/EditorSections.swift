import UIKit

/// A display-only filter. TextKit keeps the same document, selection offsets and undo manager.
final class EditorSections: NSObject, NSTextContentStorageDelegate {
    private var hidden = IndexSet()
    private var folded = IndexSet()
    private var sections: [MarkdownSection] = []
    private var buttons: [Int: SectionButton] = [:]
    private var presenting = false
    var needsLayout: Bool { presenting || !buttons.isEmpty }

    func textContentManager(
        _ textContentManager: NSTextContentManager,
        shouldEnumerate textElement: NSTextElement,
        options: NSTextContentManager.EnumerationOptions = []
    ) -> Bool {
        guard let start = textElement.elementRange?.location else { return true }
        let offset = textContentManager.offset(from: textContentManager.documentRange.location, to: start)
        return !contains(offset) && !continuesFormula(textContentManager, at: offset)
    }

    func contains(_ offset: Int) -> Bool { hidden.contains(offset) }

    @MainActor
    func refresh(_ view: MarkdownTextInput, tokens: [MarkdownToken], raw: Bool) {
        let content = view.textLayoutManager?.textContentManager
        let available = content?.delegate == nil || content?.delegate === self
        presenting = !raw && !view.isFirstResponder && content != nil && available
        if presenting {
            let items = MarkdownSection.collect(in: view.textStorage.string as NSString, tokens: tokens)
            if !sections.elementsEqual(items, by: { $0.title == $1.title }) { folded.removeAll() }
            sections = items
            presenting = !items.isEmpty
        }
        updateLayout(view)
    }

    @MainActor
    func reveal(_ range: NSRange, in view: MarkdownTextInput) {
        guard !hidden.isEmpty else { return }
        let target = NSRange(location: range.location, length: max(1, range.length))
        for index in folded where NSIntersectionRange(sections[index].body, target).length > 0 {
            folded.remove(index)
        }
        updateLayout(view)
    }

    private var hiddenOffsets: IndexSet {
        guard presenting else { return [] }
        var offsets = IndexSet()
        for index in folded {
            let body = sections[index].body
            offsets.insert(integersIn: body.location..<NSMaxRange(body))
        }
        return offsets
    }

    @MainActor
    private func updateLayout(_ view: MarkdownTextInput) {
        defer { view.setNeedsLayout() }
        let ranges = hiddenOffsets
        let needsDelegate = !ranges.isEmpty || view.formulas.hasEquations
        let attached = view.textLayoutManager?.textContentManager?.delegate === self
        guard hidden != ranges || needsDelegate != attached else { return }
        hidden = ranges
        if let manager = view.textLayoutManager, let content = manager.textContentManager {
            if content.delegate === self || content.delegate == nil {
                content.delegate = needsDelegate ? self : nil
            }
            manager.invalidateLayout(for: content.documentRange)
            manager.ensureLayout(for: view.bounds)
            // Reposition task and section controls after TextKit settles its viewport estimates.
            DispatchQueue.main.async { [weak view] in view?.setNeedsLayout() }
        }
    }

    @MainActor
    func layout(in view: MarkdownTextInput, visible: ClosedRange<Int>) {
        var placed: [Int: SectionButton] = [:]
        if presenting {
            for (index, item) in sections.enumerated() where visible.contains(item.heading.location) {
                guard let range = view.textRange(for: item.heading) else { continue }
                let rect = view.firstRect(for: range)
                guard !rect.isEmpty, rect.intersects(view.bounds) else { continue }
                let control = buttons.removeValue(forKey: index) ?? makeButton(index, in: view)
                control.configure(title: item.title, folded: folded.contains(index))
                let origin = view.bounds.maxX - view.textContainerInset.right - 33
                let frame = CGRect(x: origin, y: rect.midY.rounded() - 22, width: 44, height: 44)
                if control.frame != frame { control.frame = frame }
                control.showProgress(item.progress, space: frame.minX - rect.maxX)
                placed[index] = control
            }
        }
        buttons.values.forEach { $0.removeFromSuperview() }
        buttons = placed
    }

    @MainActor
    private func makeButton(_ index: Int, in view: MarkdownTextInput) -> SectionButton {
        let button = SectionButton()
        button.accessibilityIdentifier = "note.section.\(index)"
        button.addAction(UIAction { [weak self, weak view] _ in
            guard let self, let view, self.presenting, self.sections.indices.contains(index),
                  !view.isFirstResponder, view.markedTextRange == nil else { return }
            if self.folded.contains(index) { self.folded.remove(index) } else { self.folded.insert(index) }
            self.updateLayout(view)
            view.layoutIfNeeded()
        }, for: .touchUpInside)
        view.addSubview(button)
        return button
    }
}

private final class SectionButton: UIButton {
    private var collapsed: Bool?
    private let count = UILabel()

    func showProgress(_ progress: SectionProgress?, space: CGFloat) {
        guard let progress, traitCollection.userInterfaceIdiom == .pad else {
            accessibilityValue = nil
            count.isHidden = true
            return
        }
        let value = tr("mobile.vaults.cloneCount")
            .replacingOccurrences(of: "{loaded}", with: progress.completed.formatted())
            .replacingOccurrences(of: "{total}", with: progress.total.formatted())
        accessibilityValue = value
        if count.superview == nil {
            count.textColor = .secondaryLabel
            count.isAccessibilityElement = false
            count.adjustsFontForContentSizeCategory = true
            addSubview(count)
        }
        count.font = .preferredFont(forTextStyle: .footnote)
        count.text = value
        count.sizeToFit()
        count.isHidden = space < count.bounds.width + 16 || effectiveUserInterfaceLayoutDirection == .rightToLeft
        count.frame.origin = CGPoint(x: -count.bounds.width - 4, y: (bounds.height - count.bounds.height) / 2)
    }

    func configure(title: String, folded: Bool) {
        accessibilityLabel = title
        guard collapsed != folded else { return }
        let animate = collapsed != nil && !UIAccessibility.isReduceMotionEnabled
        collapsed = folded
        if #available(iOS 18.0, *) { accessibilityExpandedStatus = folded ? .collapsed : .expanded }
        accessibilityHint = tr(folded ? "editor.sideMenu.expandSection" : "editor.sideMenu.collapseSection")
        titleLabel?.font = UIFont(name: "Phosphor", size: 18)
        setTitle(Phosphor.glyph("caret-down"), for: .normal)
        setTitleColor(folded ? tintColor : .secondaryLabel, for: .normal)
        rotateCaret(folded: folded, animated: animate)
    }

    private func rotateCaret(folded: Bool, animated: Bool) {
        let direction: CGFloat = effectiveUserInterfaceLayoutDirection == .rightToLeft ? 1 : -1
        let options: UIView.AnimationOptions = [.beginFromCurrentState, .allowUserInteraction]
        UIView.animate(withDuration: animated ? 0.2 : 0, delay: 0, options: options) {
            self.titleLabel?.transform = folded ? CGAffineTransform(rotationAngle: direction * .pi / 2) : .identity
        }
    }
}
