import Foundation

enum EditorInput {
    static func accepts(marked: Bool, sourceMode: Bool, current: Bool) -> Bool {
        !marked && sourceMode == current
    }
}

struct AttachmentInsertion {
    let text: String
    let raw: Bool
    let range: NSRange

    func proposal(for current: String, raw sourceMode: Bool, markup: String) -> MarkdownEdit? {
        guard raw == sourceMode, text.utf8.elementsEqual(current.utf8),
              let positions = Range(range, in: text),
              positions.lowerBound.samePosition(in: text.unicodeScalars) != nil,
              positions.upperBound.samePosition(in: text.unicodeScalars) != nil else {
            return nil
        }
        return MarkdownEdit(range, markup)
    }
}
