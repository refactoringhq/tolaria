#if DEBUG
import UIKit

@MainActor
final class MotionControls {
    private var cadence = MotionDiscovery()
    private var fallbackRoles = Set<MotionRole>()
    private var targets = [MotionControlKey: ControlTrack]()

    func invalidate(_ role: MotionRole) {
        if role != .row && role != .selectedRow { cadence.invalidate() }
    }

    func samples(
        in window: UIWindow, excluding mounted: Set<MotionRole>, session: MotionSession,
        tick: MotionTick, mount: (MotionRole) -> MotionTarget
    ) -> [MotionFrame] {
        let needsFallback = !fallbackRoles.isSubset(of: mounted)
        if let scope = cadence.scan(at: tick.timestampMs, needsFallback: needsFallback) {
            refresh(in: window, scope: scope, mount: mount)
        }
        return targets.values.compactMap { track in
            guard !mounted.contains(track.target.role), let geometry = track.geometry(in: window) else { return nil }
            return MotionFrame(session: session, target: track.target, tick: tick, geometry: geometry)
        }
    }

    private func refresh(in window: UIWindow, scope: MotionDiscovery.Scan, mount: (MotionRole) -> MotionTarget) {
        var search = ControlSearch(scope: scope)
        search.scan(window)
        fallbackRoles.removeAll(keepingCapacity: true)
        var next = [MotionControlKey: ControlTrack]()
        for (key, match) in search.matches {
            if match.automationOnly { fallbackRoles.insert(key.role) }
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
    let automationOnly: Bool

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
    let scope: MotionDiscovery.Scan

    var matches = [MotionControlKey: ControlMatch]()
    private var remaining = 512

    init(scope: MotionDiscovery.Scan) { self.scope = scope }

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
        guard scope == .all else { return }
        for case let object as NSObject in (bar.automationElements ?? []).prefix(40) {
            consider(object, owner: bar, automationOnly: true)
        }
    }

    private mutating func consider(_ object: NSObject, owner: UIView, automationOnly: Bool = false) {
        let match = ControlMatch(owner: owner, object: object, automationOnly: automationOnly)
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
        let match = ControlMatch(owner: owner, object: object, automationOnly: false)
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
