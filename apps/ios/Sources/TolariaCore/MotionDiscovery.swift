#if DEBUG
/// Collect geometry on every display-link tick. Discovering which controls
/// exist is separate, because querying a bar's automation elements can force
/// UIKit to traverse and sort the accessibility tree on the main thread.
struct MotionDiscovery {
    enum Scan { case all, views }
    private var next = -Double.infinity
    private var attempts = 0

    mutating func invalidate() {
        next = -Double.infinity
        attempts = 0
    }

    mutating func scan(at timestampMs: Double, needsFallback: Bool = false) -> Scan? {
        guard timestampMs >= next else { return nil }
        attempts += 1
        let settling = attempts <= 3
        next = timestampMs + (settling ? 100 : 750)
        // A toolbar can return without a new screen anchor. Retry every
        // fourth steady scan even when no fallback control was found.
        let retry = (attempts - 3).isMultiple(of: 4)
        return settling || needsFallback || retry ? .all : .views
    }
}
#endif
