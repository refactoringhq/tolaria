import SwiftUI

struct ReaderLandmark: Equatable {
    let line: Int
    let frame: CGRect
    let viewport: CGSize

    init?(line: Int, geometry: GeometryProxy) {
        guard let bounds = geometry.bounds(of: .scrollView) else { return nil }
        let visible = geometry.frame(in: .scrollView)
        guard visible.maxY > 0, visible.minY < bounds.height else { return nil }
        self.line = line
        frame = visible
        viewport = bounds.size
    }

    // Keep the first visible row start. A clipped block is the fallback
    // when it occupies the entire screen.
    var distance: CGFloat { frame.minY >= 0 ? frame.minY : viewport.height - frame.minY }

    func alignment(in next: ReaderLandmark) -> UnitPoint {
        // SwiftUI aligns the same fractional point on the row and its container.
        let travel = next.viewport.height - frame.height
        guard abs(travel) > 1 else { return .top }
        return UnitPoint(x: 0.5, y: min(1, max(0, frame.minY / travel)))
    }
}

struct ReaderLandmarkKey: PreferenceKey {
    static let defaultValue: ReaderLandmark? = nil

    static func reduce(value: inout ReaderLandmark?, nextValue: () -> ReaderLandmark?) {
        guard let next = nextValue() else { return }
        if next.distance < (value?.distance ?? .infinity) { value = next }
    }
}

struct ReaderViewport: ViewModifier {
    @State private var previous: ReaderLandmark?
    @State private var retained: ReaderLandmark?

    func body(content: Content) -> some View {
        ScrollViewReader { proxy in
            trackScroll(content).onPreferenceChange(ReaderLandmarkKey.self) { next in
                guard let next else { return }
                defer { previous = next }
                guard let previous, previous.viewport.width != next.viewport.width else { return }
                // During a drag, newly wrapped rows can cross the top of the page.
                // Keep following the line that was visible before the first change.
                let anchor = retained ?? previous
                if #available(iOS 18.0, *) { retained = anchor }
                proxy.scrollTo(anchor.line, anchor: anchor.alignment(in: next))
            }
        }
    }

    @ViewBuilder private func trackScroll(_ content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.onScrollPhaseChange { _, phase in
                if phase == .interacting || phase == .decelerating { retained = nil }
            }
        } else {
            content
        }
    }
}
