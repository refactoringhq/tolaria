struct TabletLayout {
    enum Stage { case editor, notes, library }

    let width: Double
    var accessibilityText = false
    private let sidebar: Double = 260
    private let list: Double = 340
    private let reading: Double = 520

    var initial: Stage { width >= sidebar + list + reading ? .library : .notes }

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
        // At 615 points the narrowest list still leaves 335 points for the note.
        // For accessibility sizes reserve 390 points for text beside a full-width list.
        let needed = accessibilityText ? list + 390 : 615
        guard stage != .editor, width - inspectorWidth >= needed else { return .editor }
        return .notes
    }
}
