import XCTest
@testable import TolariaCore

final class PictureZoomTests: XCTestCase {
    private let image = CGSize(width: 480, height: 240)

    func testButtonDoublesTheFittedImageAtItsCenter() throws {
        let zoom = try XCTUnwrap(PictureZoom(image: image, viewport: CGSize(width: 360, height: 260)))
        XCTAssertEqual(zoom.fit, 0.75)
        let rect = zoom.centeredRect
        XCTAssertEqual(rect.midX, 240)
        XCTAssertEqual(rect.midY, 120)
        XCTAssertEqual(360 / rect.width, zoom.fit * 2)
        XCTAssertEqual(260 / rect.height, zoom.fit * 2)
    }

    func testDoubleTapKeepsTheMarkerUnderTheViewCenterAndUsesExistingMagnification() throws {
        let zoom = try XCTUnwrap(PictureZoom(image: image, viewport: CGSize(width: 360, height: 180)))
        let point = CGPoint(x: 312, y: 120)
        let rect = zoom.doubleTapRect(at: point)
        XCTAssertEqual(rect.midX, point.x)
        XCTAssertEqual(rect.midY, point.y)
        XCTAssertEqual(360 / rect.width, zoom.fit * 2.5)
    }

    func testExtremelyLargeImagesAndPinchBounceHaveStableFitState() throws {
        let large = CGSize(width: 4_096, height: 1_024)
        let zoom = try XCTUnwrap(PictureZoom(image: large, viewport: CGSize(width: 256, height: 180)))
        XCTAssertEqual(zoom.maximum, 1)
        XCTAssertFalse(zoom.isZoomed(zoom.fit * 0.9))
        XCTAssertFalse(zoom.isZoomed(zoom.fit.nextUp))
        XCTAssertTrue(zoom.isZoomed(zoom.fit * 1.05))
        XCTAssertTrue(zoom.isZoomed(zoom.fit * 2))
    }

    func testRotationPreservesTheCurrentZoomAndClampsOffsetsWithinTheImage() throws {
        let zoom = try XCTUnwrap(PictureZoom(image: image, viewport: CGSize(width: 820, height: 200)))
        let size = CGSize(width: 1_000, height: 500)
        XCTAssertEqual(zoom.offset(for: CGPoint(x: 0.45, y: 0.4), content: size), CGPoint(x: 40, y: 100))
        XCTAssertEqual(zoom.offset(for: CGPoint(x: 0.9, y: 0), content: size), CGPoint(x: 180, y: 0))
        XCTAssertEqual(zoom.offset(for: CGPoint(x: 0.5, y: 0.5), content: CGSize(width: 400, height: 200)), .zero)
        XCTAssertEqual(zoom.scale(for: 2), 200 / 120.0)
    }

    func testSmallImagesAllowZoomPastOnePointPerPixelAndIgnoreEmptyLayouts() throws {
        let zoom = try XCTUnwrap(PictureZoom(image: CGSize(width: 12, height: 8), viewport: image))
        XCTAssertEqual(zoom.fit, 30)
        XCTAssertEqual(zoom.maximum, 120)
        XCTAssertEqual(zoom.scale(for: 2), 60)
        XCTAssertEqual(zoom.scale(for: 100), 120)
        XCTAssertNil(PictureZoom(image: image, viewport: .zero))
        XCTAssertNil(PictureZoom(image: .zero, viewport: image))
    }
}
