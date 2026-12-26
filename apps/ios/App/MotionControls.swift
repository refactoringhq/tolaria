#if DEBUG
import UIKit

@MainActor
final class MotionControls {
    private var cadence = MotionDiscovery()
    private var targets = [MotionControlKey: ControlTrack]()

    func invalidate(_ role: MotionRole) {
        cadence.invalidate(role)
    }

    func samples(
        in window: UIWindow, excluding mounted: Set<MotionRole>, session: MotionSession,
        tick: MotionTick, mount: (MotionRole) -> MotionTarget
    ) -> [MotionFrame] {
        if cadence.due(at: tick.timestampMs) {
            refresh(in: window, mount: mount)
        }
        return targets.values.compactMap { track in
            guard !mounted.contains(track.target.role), let geometry = track.geometry(in: window) else { return nil }
            return MotionFrame(session: session, target: track.target, tick: tick, geometry: geometry)
        }
    }

    private func refresh(in window: UIWindow, mount: (MotionRole) -> MotionTarget) {
        var search = ControlSearch()
        search.scan(window)
        var next = [MotionControlKey: ControlTrack]()
        for (key, match) in search.matches {
            if let prior = targets[key], prior.object === match.object && prior.owner === match.owner {
                next[key] = prior
            } else {
                next[key] = ControlTrack(match: match, key: key, target: mount(key.role))
            }
        }
        targets = next
    }
}

@MainActor
private struct ControlMatch {
    let owner: UIView
    let object: NSObject

    var view: UIView? {
        if let direct = object as? UIView { return direct }
        return (object as? UIBarButtonItem)?.customView
    }

    var key: MotionControlKey? {
        let identified = object as? UIAccessibilityIdentification
        return MotionControlKey(identified?.accessibilityIdentifier)
    }
}

@MainActor
private struct ControlSearch {
    var matches = [MotionControlKey: ControlMatch]()
    private var remaining = 512

    mutating func scan(_ view: UIView) {
        guard remaining > 0, !view.isHidden, !(view is UIScrollView) else { return }
        remaining -= 1
        consider(view, owner: view)
        if let bar = view as? UINavigationBar {
            inspect(bar, items: (bar.topItem?.leftBarButtonItems ?? []) + (bar.topItem?.rightBarButtonItems ?? []))
        } else if let bar = view as? UIToolbar {
            inspect(bar, items: bar.items ?? [])
        }
        for child in view.subviews.reversed() where remaining > 0 { scan(child) }
    }

    private mutating func inspect(_ bar: UIView, items: [UIBarButtonItem]) {
        for item in items { consider(item, owner: bar) }
        for case let object as NSObject in (bar.automationElements ?? []).prefix(40) {
            consider(object, owner: bar)
        }
    }

    private mutating func consider(_ object: NSObject, owner: UIView) {
        let match = ControlMatch(owner: owner, object: object)
        guard let key = match.key, matches[key]?.view == nil else { return }
        matches[key] = match
    }
}

/// Keep only weak UI references between frames. A reused button must still identify the same action.
@MainActor
private final class ControlTrack {
    weak var owner: UIView?
    weak var object: NSObject?
    let target: MotionTarget
    private let key: MotionControlKey

    init(match: ControlMatch, key: MotionControlKey, target: MotionTarget) {
        owner = match.owner
        object = match.object
        self.key = key
        self.target = target
    }

    func geometry(in window: UIWindow) -> MotionGeometry? {
        guard let owner, owner.window === window, let object else { return nil }
        let match = ControlMatch(owner: owner, object: object)
        guard match.key == key else { return nil }
        if let view = match.view {
            guard view.window === window else { return nil }
            return view.motionGeometry(in: window)
        }
        return accessibilityGeometry(object: object, bar: owner, window: window)
    }

    private func accessibilityGeometry(object: NSObject, bar: UIView, window: UIWindow) -> MotionGeometry? {
        guard let screen = window.windowScene?.screen else { return nil }
        let rect = object.accessibilityFrame
        guard !rect.isEmpty, !rect.isInfinite, rect.minX.isFinite, rect.minY.isFinite else { return nil }
        let frame = screen.coordinateSpace.convert(rect, to: window)
        let bounds = bar.motionGeometry(in: window)
        return MotionGeometry(frame: frame, clip: bounds.clip.intersection(bounds.frame),
                              presented: false, opacity: bounds.opacity)
    }
}
#endif
