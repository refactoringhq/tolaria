import Foundation

/// The leading strip travels continuously from editor only, through the list,
/// to the full library. In a narrow window the sidebar replaces the list.
struct TabletSlide: Equatable {
    let list: CGFloat
    let sidebar: CGFloat
    let canFitBoth: Bool
    let maximumList: CGFloat
    private let width: CGFloat
    private let layout: TabletLayout
    private let preferred: Double?

    init(width: CGFloat, layout: TabletLayout? = nil, stage: TabletLayout.Stage = .library,
         preferred: Double? = nil) {
        let window = layout ?? TabletLayout(width: width)
        self.width = width
        self.layout = window
        self.preferred = preferred
        let rail = window.railWidth(in: width)
        let showingRail = stage == .library && rail != nil
        let reserved = showingRail ? (rail ?? 0) : 0
        let compact = showingRail || width < window.width - 0.5
        list = window.listWidth(in: width - reserved, compact: compact, preferred: preferred)
        maximumList = window.listWidth(in: width - reserved, compact: compact, preferred: .infinity)
        canFitBoth = rail != nil
        sidebar = rail ?? list
    }

    var extent: CGFloat { list + sidebar }

    func destination(_ stage: TabletLayout.Stage) -> CGFloat {
        TabletSlide(width: width, layout: layout, stage: stage, preferred: preferred).position(stage)
    }

    func resized(to value: Double, from stage: TabletLayout.Stage) -> TabletSlide {
        TabletSlide(width: width, layout: layout, stage: stage, preferred: value)
    }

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

/// Short drags resize the list. Continuing beyond its limits switches panes.
struct TabletListResize {
    let slide: TabletSlide

    func width(at translation: CGFloat) -> Double {
        let target = slide.list + translation
        let clamped = min(slide.maximumList, max(258, target))
        return Double(clamped.rounded())
    }

    // Keep the list at its limit. Only the motion beyond that edge can reveal another pane.
    func update(_ travel: inout TabletTravel, at translation: CGFloat, from stage: TabletLayout.Stage,
                locked: Bool) -> Double {
        let value = width(at: translation)
        let excess = slide.list + translation - value
        let amount = max(0, abs(excess) - 12)
        travel.cancel()
        guard !locked, amount > 0, excess < 0 || stage == .notes else { return value }
        travel.drag(on: slide.resized(to: value, from: stage), from: stage,
                    translation: excess < 0 ? -amount : amount)
        return value
    }
}
