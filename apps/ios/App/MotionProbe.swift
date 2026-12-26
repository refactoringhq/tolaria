import SwiftUI

extension View {
    @ViewBuilder
    func motionProbe(_ role: MotionRole) -> some View {
        #if DEBUG
        if let clock = MotionClock.current {
            background {
                MotionProbe(role: role, clock: clock)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        } else {
            self
        }
        #else
        self
        #endif
    }
}

#if DEBUG
private struct MotionProbe: UIViewRepresentable {
    let role: MotionRole
    let clock: MotionClock

    func makeUIView(context: Context) -> MotionAnchor {
        let anchor = MotionAnchor()
        anchor.isUserInteractionEnabled = false
        anchor.accessibilityElementsHidden = true
        anchor.target = clock.mount(role)
        return anchor
    }

    func updateUIView(_ anchor: MotionAnchor, context: Context) {
        if anchor.target?.role != role { anchor.target = clock.mount(role) }
    }
}

private final class MotionAnchor: UIView {
    var target: MotionTarget?

    override func didMoveToWindow() {
        super.didMoveToWindow()
        MotionClock.current?.update(self)
    }

    func sample(session: MotionSession, tick: MotionTick) -> MotionFrame? {
        guard let window, let target else { return nil }
        return MotionFrame(session: session, target: target, tick: tick, geometry: motionGeometry(in: window))
    }
}

extension UIView {
    // Work in a single layer tree so transforms and scrolling bounds on ancestors are included.
    func motionGeometry(in window: UIWindow) -> MotionGeometry {
        if let source = layer.presentation(), let root = window.layer.presentation() {
            return measure(source, in: root, presented: true)
        }
        return measure(layer, in: window.layer, presented: false)
    }

    private func measure(_ source: CALayer, in root: CALayer, presented: Bool) -> MotionGeometry {
        let frame = source.convert(source.bounds, to: root)
        var clip = root.bounds
        var opacity: Float = 1
        var ancestor: CALayer? = source
        while let current = ancestor {
            opacity *= current.isHidden ? 0 : current.opacity
            if current.masksToBounds {
                clip = clip.intersection(current.convert(current.bounds, to: root))
            }
            if current.model() === root.model() { break }
            ancestor = current.superlayer
        }
        return MotionGeometry(frame: frame, clip: clip, presented: presented, opacity: opacity)
    }
}

@MainActor
private final class MotionClock: NSObject {
    static let current = MotionSession(ProcessInfo.processInfo.environment).flatMap { MotionClock($0) }
    private let session: MotionSession
    private let log: MotionLog
    private let anchors = NSHashTable<MotionAnchor>.weakObjects()
    private let controls = NSMapTable<UIWindow, MotionControls>.weakToStrongObjects()
    private var displayLink: CADisplayLink?
    private var previous: TimeInterval?
    private var serial = 0

    init?(_ session: MotionSession) {
        guard let log = MotionLog() else { return nil }
        self.session = session
        self.log = log
    }

    func mount(_ role: MotionRole) -> MotionTarget {
        serial += 1
        return MotionTarget(role: role, mount: serial)
    }

    func update(_ anchor: MotionAnchor) {
        if anchor.window == nil {
            anchors.remove(anchor)
        } else {
            anchors.add(anchor)
            if let window = anchor.window, let role = anchor.target?.role {
                controls.object(forKey: window)?.invalidate(role)
            }
            start()
        }
    }

    private func start() {
        guard displayLink == nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(sample))
        link.add(to: .main, forMode: .common)
        displayLink = link
    }

    @objc private func sample(_ link: CADisplayLink) {
        let tracked = anchors.allObjects
        guard !tracked.isEmpty else {
            link.invalidate()
            displayLink = nil
            previous = nil
            return
        }
        let tick = MotionTick(timestamp: link.timestamp, previous: previous,
                              reducedMotion: UIAccessibility.isReduceMotionEnabled)
        previous = link.timestamp
        var frames = tracked.compactMap { $0.sample(session: session, tick: tick) }
        var windows = [UIWindow: Set<MotionRole>]()
        for anchor in tracked {
            guard let window = anchor.window, let role = anchor.target?.role else { continue }
            windows[window, default: []].insert(role)
        }
        for (window, roles) in windows {
            let scanner = controls.object(forKey: window) ?? MotionControls()
            controls.setObject(scanner, forKey: window)
            frames += scanner.samples(in: window, excluding: roles, session: session, tick: tick, mount: mount)
        }
        log.write(frames)
    }
}
#endif
