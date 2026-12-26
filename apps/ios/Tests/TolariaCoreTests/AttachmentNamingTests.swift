import XCTest
@testable import TolariaCore

final class AttachmentNamingTests: XCTestCase {
    func testTimePrefixAndCollisionSuffixPreserveOriginalLabel() {
        let names = ["123-diagram_final_.JPG", "123-2-diagram_final_.JPG"]
        let value = AttachmentName("diagram (final).JPG", mimeType: nil, milliseconds: 123, existing: names)
        XCTAssertEqual(value.path, "attachments/123-3-diagram_final_.JPG")
        XCTAssertEqual(value.markup, "![diagram (final).JPG](attachments/123-3-diagram_final_.JPG)")
    }

    func testImageMIMEAndPortableEscapedLabels() {
        let photo = AttachmentName("holiday", mimeType: "image/heic", milliseconds: 42, existing: [])
        XCTAssertEqual(photo.markup, "![holiday](attachments/42-holiday)")
        let file = AttachmentName("A] brief.pdf", mimeType: "application/pdf", milliseconds: 1, existing: [])
        XCTAssertEqual(file.markup, "[A\\] brief.pdf](attachments/1-A_brief.pdf)")
        XCTAssertEqual(AttachmentName.safe("../secret.png"), "_secret.png")
        XCTAssertEqual(AttachmentName.safe("  "), "attachment")
        XCTAssertEqual(AttachmentName.safe("project brief (final).pdf"), "project_brief_final_.pdf")
    }
}
