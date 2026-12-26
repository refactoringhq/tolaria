import Foundation
import XCTest
@testable import TolariaCore

final class InlineExitTests: XCTestCase {
    private let marks: [(MarkdownAction, String)] = [
        (.bold, "**"), (.italic, "*"), (.strikethrough, "~~"), (.code, "`"), (.highlight, "==")
    ]

    private func toggle(_ action: MarkdownAction, sample: String, raw: Bool = false) throws -> MarkdownEdit {
        let start = try XCTUnwrap(sample.firstIndex(of: "|"))
        let caret = NSRange(location: sample[..<start].utf16.count, length: 0)
        return action.edit(in: sample.replacingOccurrences(of: "|", with: ""), selection: caret, sourceMode: raw)
    }

    private func type(_ word: String, after change: MarkdownEdit, in sample: String) -> String {
        let edited = change.applying(to: sample.replacingOccurrences(of: "|", with: ""))
        return MarkdownEdit(change.selection, word).applying(to: edited)
    }

    func testExitAfterLastStyledCharacterKeepsTheOriginalBytes() throws {
        for (action, mark) in marks {
            let text = "🍵 \(mark)Tea|\(mark) now"
            let change = try toggle(action, sample: text)
            XCTAssertTrue(change.replacement.isEmpty)
            XCTAssertEqual(change.range.length, 0)
            XCTAssertEqual(type(" please", after: change, in: text), "🍵 \(mark)Tea\(mark) please now")
        }
    }

    func testExitBeforeFirstStyledCharacterDoesNotRemoveFormatting() throws {
        for (action, mark) in marks {
            let text = "🍵 \(mark)|Tea\(mark) now"
            let change = try toggle(action, sample: text)
            XCTAssertEqual(type("hot ", after: change, in: text), "🍵 hot \(mark)Tea\(mark) now")
        }
    }

    func testMatchingPunctuationIsNotEnoughToExit() throws {
        for text in ["Plain|**", "~~~\n**Tea|**\n~~~", "`**Tea|**`", "\\**Tea|**"] {
            let change = try toggle(.bold, sample: text)
            XCTAssertEqual(change.replacement, "****", text)
        }
        let raw = try toggle(.bold, sample: "**Tea|**", raw: true)
        XCTAssertEqual(raw.replacement, "****")
    }

    func testImmediateSecondTapStillRemovesAnUnusedPair() throws {
        let text = "**|**"
        let change = try toggle(.bold, sample: text)
        XCTAssertEqual(type("plain", after: change, in: text), "plain")
    }
}
