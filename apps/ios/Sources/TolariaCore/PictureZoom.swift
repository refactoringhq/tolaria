import Foundation

/// User-facing magnification is relative to the fitted picture, independent of source pixels.
struct PictureZoom {
    let fit: CGFloat
    let maximum: CGFloat
    private let image: CGSize
    private let viewport: CGSize

    init?(image: CGSize, viewport: CGSize) {
        guard image.width > 0, image.height > 0, viewport.width > 0, viewport.height > 0 else { return nil }
        self.image = image
        self.viewport = viewport
        fit = min(viewport.width / image.width, viewport.height / image.height)
        maximum = max(1, fit * 4)
    }

    var centeredRect: CGRect {
        rect(at: CGPoint(x: image.width / 2, y: image.height / 2), factor: 2)
    }

    func doubleTapRect(at point: CGPoint) -> CGRect {
        rect(at: point, factor: 2.5)
    }

    func isZoomed(_ scale: CGFloat) -> Bool {
        // Ignore fractional rounding after bounce, fit or rotation.
        scale > fit * 1.001
    }

    func scale(for magnification: CGFloat) -> CGFloat {
        min(maximum, max(1, magnification) * fit)
    }

    func offset(for focus: CGPoint, content: CGSize) -> CGPoint {
        CGPoint(x: offset(focus.x, content.width, viewport.width),
                y: offset(focus.y, content.height, viewport.height))
    }

    private func offset(_ fraction: CGFloat, _ length: CGFloat, _ extent: CGFloat) -> CGFloat {
        max(0, min(length - extent, fraction * length - extent / 2))
    }

    private func rect(at point: CGPoint, factor: CGFloat) -> CGRect {
        let scale = scale(for: factor)
        let size = CGSize(width: viewport.width / scale, height: viewport.height / scale)
        let origin = CGPoint(x: point.x - size.width / 2, y: point.y - size.height / 2)
        return CGRect(origin: origin, size: size)
    }
}
