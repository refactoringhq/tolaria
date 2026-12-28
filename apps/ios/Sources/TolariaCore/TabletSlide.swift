import Foundation

/// The leading strip travels continuously from editor only, through the list,
/// to the full library. In a narrow window the sidebar replaces the list.
struct TabletSlide: Equatable {
    let list: CGFloat
    let sidebar: CGFloat
    let canFitBoth: Bool

    init(width: CGFloat, layout: TabletLayout? = nil) {
        let window = layout ?? TabletLayout(width: width)
        // Properties takes the sidebar's place. Keep the preferred list width
        // tied to the whole window and constrain it to the remaining space.
        canFitBoth = width >= window.width && window.fitsSidebar
        let reserved = canFitBoth ? window.sidebarWidth : 0
        list = window.listWidth(in: width - reserved)
        sidebar = canFitBoth ? window.sidebarWidth : list
    }

    var extent: CGFloat { list + sidebar }

    func position(_ stage: TabletLayout.Stage) -> CGFloat {
        switch stage {
        case .editor: 0
        case .notes: list
        case .library: extent
        }
    }

    func position(start: CGFloat, translation: CGFloat, rtl: Bool) -> CGFloat {
        min(extent, max(0, start + (rtl ? -translation : translation)))
    }

    func leading(at position: CGFloat) -> CGFloat {
        min(position, canFitBoth ? extent : list)
    }

    func settle(at offset: CGFloat, velocity: CGFloat, rtl: Bool) -> TabletLayout.Stage {
        let projected = position(start: offset, translation: velocity * 0.2, rtl: rtl)
        if projected < list / 2 { return .editor }
        if projected < list + sidebar / 2 { return .notes }
        return .library
    }
}
