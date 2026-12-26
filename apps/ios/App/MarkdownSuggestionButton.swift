import UIKit

@MainActor
extension MarkdownChoice {
    func button(select: @escaping () -> Void) -> UIButton {
        let item = UIButton(type: .system, primaryAction: UIAction { _ in select() })
        var config = UIButton.Configuration.plain()
        config.title = title
        config.titleLineBreakMode = .byTruncatingTail
        config.image = symbol.flatMap { UIImage(systemName: $0) }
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
        case .slash: return action?.symbol
        case .emoji, .tag: return nil
        }
    }
}

private extension MarkdownAction {
    var symbol: String {
        if Self.headings.contains(self) { return "textformat.size" }
        let icons: [Self: String] = [
            .bulletList: "list.bullet", .orderedList: "list.number", .taskList: "checklist",
            .quote: "text.quote", .codeBlock: "chevron.left.forwardslash.chevron.right",
            .divider: "minus", .table: "tablecells", .mathBlock: "function"
        ]
        return icons[self] ?? "paragraph"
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
