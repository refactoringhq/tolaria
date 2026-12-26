struct TabletLayout {
    enum Stage { case editor, notes, library }

    let width: Double
    private let sidebar: Double = 260
    private let list: Double = 340
    private let inspector: Double = 390
    private let reading: Double = 520

    var initial: Stage { width >= sidebar + list + reading ? .library : .notes }

    func inspecting(from stage: Stage) -> Stage {
        // A narrow iPad presents the inspector as an overlay. Keep the
        // underlying split and its text layout stable during the slide.
        if width < reading + inspector { return stage }
        if stage == .editor || width < reading + list + inspector { return .editor }
        if stage == .notes || width < reading + list + inspector + sidebar { return .notes }
        return .library
    }
}
