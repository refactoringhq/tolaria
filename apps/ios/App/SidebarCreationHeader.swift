import SwiftUI

func sidebarHeading(_ key: String) -> String {
    let title = tr(key)
    guard title == title.localizedUppercase else { return title }
    return title.prefix(1) + title.dropFirst().localizedLowercase
}

struct SidebarCreationHeader: View {
    enum Content: String {
        case views = "view"
        case folders = "folder"
        case types = "types"

        var title: String {
            switch self {
            case .views: "sidebar.group.views"
            case .folders: "sidebar.group.folders"
            case .types: "sidebar.group.types"
            }
        }

        var action: String {
            switch self {
            case .views: "sidebar.action.createView"
            case .folders: "sidebar.action.createFolder"
            case .types: "sidebar.action.createType"
            }
        }
    }

    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.tabletSidebarWidth) private var sidebarWidth
    let content: Content
    @Binding var expanded: Bool
    var customize: (() -> Void)?
    var create: (() -> Void)?

    var body: some View {
        let narrow = (sidebarWidth ?? .infinity) < 240
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 0) {
                heading.fixedSize()
                Spacer(minLength: 0)
                actions
            }
            VStack(alignment: .leading, spacing: 0) {
                heading
                HStack(spacing: 0) {
                    Spacer(minLength: 0)
                    actions
                }
            }
        }
        // The controls provide the full 44-point header and their own hit areas.
        .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
        .padding(.leading, narrow ? -12 : -6)
        .padding(.trailing, narrow ? -20 : -16)
    }

    private var heading: some View {
        HeaderButton(id: content.rawValue + ".collapse", title: sidebarHeading(content.title),
                     symbol: expanded ? "chevron.down" : "chevron.forward",
                     split: sidebarWidth != nil,
                     hint: tr(expanded ? "editor.sideMenu.collapseSection" : "editor.sideMenu.expandSection")) {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.24)) { expanded.toggle() }
        }
        .frame(minWidth: 44, minHeight: 44)
    }

    @ViewBuilder private var actions: some View {
        if let customize {
            HeaderButton(id: content.rawValue + ".manage", title: tr("sidebar.action.customizeSections"),
                         symbol: "slider.horizontal.3", action: customize)
                .frame(width: 44, height: 44)
        }
        if let create {
            HeaderButton(id: content.rawValue + ".create", title: tr(content.action), symbol: "plus", action: create)
                .frame(width: 44, height: 44)
                .disabled(model.busy || model.syncing || model.active == nil)
        }
    }
}

// UIKit buttons track their own accessibility frames when the iPad sidebar slides.
// SwiftUI's nested borderless buttons can keep the previous offscreen coordinates.
private final class SidebarButton: UIButton {
    override var accessibilityFrame: CGRect {
        get { UIAccessibility.convertToScreenCoordinates(bounds, in: self) }
        set { super.accessibilityFrame = newValue }
    }
}

private struct HeaderButton: UIViewRepresentable {
    let id: String
    let title: String
    let symbol: String
    var split = false
    var hint: String?
    let action: () -> Void

    func makeUIView(context: Context) -> UIButton {
        let button = SidebarButton(type: .system)
        button.setContentHuggingPriority(.defaultLow, for: .horizontal)
        button.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return button
    }

    func updateUIView(_ button: UIButton, context: Context) {
        var config = UIButton.Configuration.plain()
        // Align split-view headings with row icons while retaining the leading tap area.
        config.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: split ? 14 : 0, bottom: 0, trailing: 0)
        config.image = UIImage.phosphor(symbol, size: hint == nil ? 20 : 15)
        if hint != nil {
            config.title = title
            config.baseForegroundColor = split ? .secondaryLabel : .label
            config.imageColorTransformer = UIConfigurationColorTransformer { _ in .secondaryLabel }
            config.imagePlacement = .trailing
            config.imagePadding = 7
            config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
                var style = incoming
                let size = UIFont.preferredFont(forTextStyle: split ? .footnote : .body).pointSize
                style.font = .systemFont(ofSize: size, weight: .semibold)
                return style
            }
        }
        button.configuration = config
        button.contentHorizontalAlignment = hint == nil ? .center : .leading
        button.accessibilityIdentifier = id
        button.accessibilityLabel = title
        button.accessibilityHint = hint
        button.isEnabled = context.environment.isEnabled
        button.addAction(UIAction(identifier: UIAction.Identifier(id)) { _ in action() }, for: .primaryActionTriggered)
    }
}
