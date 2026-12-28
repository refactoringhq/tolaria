struct TabletKeyboardSpace: Equatable {
    let width: Double
    let height: Double
    let top: Double
    let bottom: Double

    private var fullHeight: Double { top + height + bottom }

    /// Follow the system animation, giving the list controls a head start as
    /// the editor accessory rises. The lift decays to zero at the resting inset.
    static func libraryLift(at inset: Double, toward destination: Double, barHeight: Double) -> Double {
        guard destination > barHeight, inset > 0, inset < destination else { return 0 }
        // Once the keyboard reaches the center of the bar, cover half the remaining distance.
        return (destination - inset) * inset / (inset + barHeight / 2)
    }

    func turns(from prior: Self) -> Bool {
        abs(width - prior.fullHeight) < 1 && abs(fullHeight - prior.width) < 1
    }
}

/// When the screen turns, the proposal briefly retains the old content
/// height, then drops the keyboard inset before reporting its new frame.
struct TabletKeyboardRotation {
    private(set) var reserved: Double?
    private var previous: TabletKeyboardSpace?

    mutating func update(from old: TabletKeyboardSpace?, to next: TabletKeyboardSpace?) {
        guard let old, let next else {
            self = Self()
            return
        }
        if next.width != old.width {
            turn(from: old, to: next)
        } else if next.bottom > old.bottom {
            reserved = nil
        }
    }

    private mutating func turn(from old: TabletKeyboardSpace, to next: TabletKeyboardSpace) {
        guard next.turns(from: old), next.height == old.height else {
            self = Self()
            return
        }
        let measured = reserved == nil ? old : nil
        reserved = previous?.width == next.width ? previous?.bottom : old.bottom
        previous = measured
    }

    func openingInset(in space: TabletKeyboardSpace?) -> Double {
        // A new inset while turning belongs to the already visible keyboard.
        guard previous == nil, reserved == nil else { return 0 }
        return space?.bottom ?? 0
    }

    func height(in space: TabletKeyboardSpace) -> Double {
        let missing = max(0, (reserved ?? 0) - space.bottom)
        return max(0, space.height - missing)
    }
}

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
