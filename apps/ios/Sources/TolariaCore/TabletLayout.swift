struct TabletLayout: Equatable {
    enum Stage { case editor, notes, library }

    let width: Double
    var accessibilityText = false
    // The prototype measures its containing width including two 13-point bezels.
    // Convert its proportions to the actual content area.
    private var referenceWidth: Double { width + 26 }
    var sidebarWidth: Double { accessibilityText ? 260 : 212 }
    var minimumPair: Double { accessibilityText ? 730 : 589 }

    var initial: Stage {
        let expanded = accessibilityText ? width >= 1120 : referenceWidth >= 930
        return expanded ? .library : .notes
    }

    var returnsToList: Bool { accessibilityText ? width < 1120 : referenceWidth < 870 }

    var fitsSidebar: Bool {
        if accessibilityText { return initial == .library }
        return width >= sidebarWidth + minimumPair
    }

    func listWidth(in available: Double) -> Double {
        if accessibilityText { return min(340, max(280, available - 390)) }
        let preferred = min(345, (referenceWidth * 0.33).rounded())
        return max(255, min(preferred, available - 328))
    }

    var inspectorWidth: Double {
        guard accessibilityText else { return min(300, (width * 0.41).rounded()) }
        return min(390, (width * 0.48).rounded(), max(0, width - 335))
    }

    func inspectorWidth(replacing stage: Stage) -> Double {
        // Keep the text column unchanged when Properties takes the list's place.
        guard stage == .notes, !accessibilityText, inspecting(from: stage) == .editor else {
            return inspectorWidth
        }
        let previous = TabletSlide(width: width).list
        return width - previous >= 390 ? previous : inspectorWidth
    }

    func inspecting(from stage: Stage) -> Stage {
        // Leave the sidebar preference intact so closing Properties restores it.
        guard stage != .editor, width - inspectorWidth >= minimumPair else { return .editor }
        return .notes
    }
}
