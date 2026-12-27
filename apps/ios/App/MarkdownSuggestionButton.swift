import UIKit

@MainActor
extension MarkdownChoice {
    func button(select: @escaping () -> Void) -> UIButton {
        let item = UIButton(type: .system, primaryAction: UIAction { _ in select() })
        var config = UIButton.Configuration.plain()
        config.title = title
        config.titleLineBreakMode = .byTruncatingTail
        config.image = action?.suggestionIcon ?? symbol.flatMap { UIImage(systemName: $0) }
        config.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(textStyle: .callout, scale: .small)
        config.imagePadding = 7
        config.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12)
        item.configuration = config
        item.accessibilityLabel = trigger == .emoji ? detail : title
        item.accessibilityValue = trigger == .media ? detail : nil
        item.accessibilityIdentifier = "note.suggestion." + trigger.rawValue + "." + title
        item.heightAnchor.constraint(equalToConstant: 44).isActive = true
        item.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        item.widthAnchor.constraint(lessThanOrEqualToConstant: 265).isActive = true
        return item
    }

    var symbol: String? {
        switch trigger {
        case .wiki: return "doc.text"
        case .media: return isImage ? "photo" : "paperclip"
        case .person: return "person"
        case .slash, .emoji, .tag: return nil
        }
    }
}

@MainActor
private extension MarkdownAction {
    private static let icons: [Self: String] = [
        .paragraph: "paragraph", .heading1: "text-h-one", .heading2: "text-h-two",
        .heading3: "text-h-three", .heading4: "text-h-four", .heading5: "text-h-five",
        .heading6: "text-h-six", .bulletList: "list-bullets", .orderedList: "list-numbers",
        .taskList: "list-checks", .quote: "quotes", .codeBlock: "code-block", .divider: "minus",
        .table: "table", .mathBlock: "function", .date: "calendar-blank", .time: "clock",
        .datetime: "calendar-dots"
    ]

    var suggestionIcon: UIImage? {
        guard let icon = Self.icons[self], let font = UIFont(name: "Phosphor", size: 19) else { return nil }
        let glyph = Phosphor.glyph(icon) as NSString
        let attributes: [NSAttributedString.Key: Any] = [.font: font]
        let size = glyph.size(withAttributes: attributes)
        return UIGraphicsImageRenderer(size: size).image { _ in
            glyph.draw(at: .zero, withAttributes: attributes)
        }.withRenderingMode(.alwaysTemplate)
    }
}

@MainActor
extension MarkdownMedia {
    func menuItem(select: @escaping () -> Void) -> UIAction {
        let option = choice
        let image = option.symbol.flatMap { UIImage(systemName: $0) }
        let item = UIAction(title: option.title, image: image) { _ in select() }
        item.subtitle = option.detail
        return item
    }
}
