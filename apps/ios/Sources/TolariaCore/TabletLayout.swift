struct TabletLayout {
    enum Stage { case editor, notes, library }

    let width: Double
    private let sidebar: Double = 260
    private let list: Double = 340
    private let reading: Double = 520

    var initial: Stage { width >= sidebar + list + reading ? .library : .notes }

    var inspectorWidth: Double { min(300, (width * 0.41).rounded()) }

    func inspecting(from stage: Stage) -> Stage {
        // Leave the sidebar preference intact so closing Properties restores it.
        // At 615 points the narrowest list still leaves 335 points for the note.
        guard stage != .editor, width - inspectorWidth >= 615 else { return .editor }
        return .notes
    }
}
