import Foundation

/// Only the edge at the column divider participates. Ordinary text selection,
/// row swipes and vertical scrolling keep their standard system gestures.
struct PanelGesture {
    let start: CGFloat
    let width: CGFloat
    let rtl: Bool

    func stage(from stage: TabletLayout.Stage, horizontal: CGFloat, vertical: CGFloat) -> TabletLayout.Stage? {
        guard let travel = travel(horizontal, vertical) else { return nil }
        let stages: [TabletLayout.Stage] = [.editor, .notes, .library]
        guard let index = stages.firstIndex(of: stage) else { return nil }
        let steps = abs(travel) >= 240 ? 2 : 1
        let target = min(stages.count - 1, max(0, index + (travel > 0 ? steps : -steps)))
        return target == index ? nil : stages[target]
    }

    func closesInspector(horizontal: CGFloat, vertical: CGFloat) -> Bool {
        guard let travel = travel(horizontal, vertical, edge: 44) else { return false }
        return travel > 0
    }

    private func travel(_ horizontal: CGFloat, _ vertical: CGFloat, edge: CGFloat = 24) -> CGFloat? {
        let inset = rtl ? width - start : start
        guard (0...edge).contains(inset), abs(horizontal) > 48,
              abs(horizontal) > abs(vertical) * 1.65 else { return nil }
        return rtl ? -horizontal : horizontal
    }
}
