import CoreGraphics
import Foundation

enum MotionRole: String, Sendable {
    case list, sidebar, menu, editor, header, inspector, compose, row, swipe, selectedRow, bulk, toolbar, loading
}

#if DEBUG
struct MotionSession: Sendable {
    let build: String

    init?(_ environment: [String: String]) {
        guard environment["TOLARIA_MOTION_FRAME_PROBE"] == "1",
              let label = environment["TOLARIA_MOTION_BUILD_ID"],
              label.range(of: #"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\z"#, options: .regularExpression) != nil
        else { return nil }
        build = label
    }
}

struct MotionTarget {
    let role: MotionRole
    let mount: Int
}

struct MotionTick {
    let timestampMs: Double
    let deltaMs: Double
    let reducedMotion: Bool

    init(timestamp: TimeInterval, previous: TimeInterval?, reducedMotion: Bool) {
        timestampMs = timestamp * 1_000
        deltaMs = (timestamp - (previous ?? timestamp)) * 1_000
        self.reducedMotion = reducedMotion
    }
}

struct MotionGeometry {
    let frame: CGRect
    let clip: CGRect
    let presented: Bool
    let opacity: Float
}

// Flat JSON matches TOL-339. Keep raw coordinates for vertical and clipped motion as well.
struct MotionFrame: Encodable, Sendable {
    let buildId: String
    let id: String
    let timestampMs: Double
    let deltaMs: Double
    let reducedMotion: Bool
    let presented: Bool
    let opacity: Float
    let value: CGFloat
    let minX: CGFloat
    let minY: CGFloat
    let width: CGFloat
    let height: CGFloat
    let visibleWidth: CGFloat
    let visibleHeight: CGFloat

    init(session: MotionSession, target: MotionTarget, tick: MotionTick, geometry: MotionGeometry) {
        buildId = session.build
        id = "native.\(target.role.rawValue).\(target.mount)"
        timestampMs = tick.timestampMs
        deltaMs = tick.deltaMs
        reducedMotion = tick.reducedMotion
        presented = geometry.presented
        opacity = geometry.opacity
        let frame = geometry.frame
        value = frame.minX
        minX = frame.minX
        minY = frame.minY
        width = frame.width
        height = frame.height
        let visible = frame.intersection(geometry.clip)
        visibleWidth = visible.width
        visibleHeight = visible.height
    }

    enum CodingKeys: String, CodingKey {
        case buildId, id, timestampMs, deltaMs, reducedMotion, presented, opacity, value
        case minX = "x"
        case minY = "y"
        case width, height, visibleWidth, visibleHeight
    }

    func line() throws -> String {
        let bytes = try JSONEncoder().encode(self)
        guard let json = String(data: bytes, encoding: .utf8) else {
            throw CocoaError(.fileWriteInapplicableStringEncoding)
        }
        return "TOLARIA_MOTION_FRAME " + json + "\n"
    }
}
#endif
