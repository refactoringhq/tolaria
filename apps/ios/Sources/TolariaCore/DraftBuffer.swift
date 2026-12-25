import Foundation

struct DraftWrite {
    let token = UUID()
    let path: String
    let content: String
    let expected: String
}

struct DraftBuffer {
    let path: String
    var text: String
    private var persisted: String
    private var pending: UUID?
    private var retry: DraftWrite?

    init(path: String, original: String) {
        self.path = path
        text = original
        persisted = original
    }

    var dirty: Bool { retry != nil || !text.utf8.elementsEqual(persisted.utf8) }

    mutating func prepare() -> DraftWrite? {
        guard pending == nil, dirty else { return nil }
        let write = retry ?? DraftWrite(path: path, content: text, expected: persisted)
        pending = write.token
        return write
    }

    mutating func finish(_ write: DraftWrite, success: Bool) {
        guard pending == write.token else { return }
        retry = success ? nil : write
        if success { persisted = write.content }
        pending = nil
    }
}
