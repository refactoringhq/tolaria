import Foundation

/// During the snap only geometry changes. Publish the stage once the motion
/// ends, unless a newer drag, inspector or window change has superseded it.
struct TabletTravel {
    private var origin: CGFloat?
    private(set) var destination: TabletLayout.Stage?
    private var pending: UUID?
    private(set) var position: CGFloat?
    var tracking: Bool { origin != nil }

    mutating func drag(on slide: TabletSlide, from stage: TabletLayout.Stage, translation: CGFloat) {
        let start = origin ?? position ?? slide.position(stage)
        origin = start
        pending = nil
        destination = nil
        position = slide.position(start: start, translation: translation, rtl: false)
    }

    func adjust(on slide: TabletSlide, from stage: TabletLayout.Stage, increment: Bool) -> TabletLayout.Stage {
        let start = position ?? slide.position(stage)
        let next = slide.position(start: start, translation: increment ? 300 : -300, rtl: false)
        return slide.settle(at: next, velocity: 0, rtl: false)
    }

    mutating func settle(on slide: TabletSlide, target: TabletLayout.Stage) -> UUID {
        let token = UUID()
        pending = token
        destination = target
        position = slide.destination(target)
        origin = nil
        return token
    }

    mutating func complete(_ token: UUID, ifCurrent: Bool = true) -> TabletLayout.Stage? {
        guard token == pending else { return nil }
        defer { cancel() }
        return ifCurrent ? destination : nil
    }

    mutating func cancel() {
        self = TabletTravel()
    }
}
