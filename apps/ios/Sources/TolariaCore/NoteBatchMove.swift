import Foundation

/// Build once for the picker. Markdown extensions share a wikilink identity,
/// so a destination with Plan.markdown must also block moving Plan.md there.
struct NoteMoveChoices {
    private let blocked: Set<String>
    private let valid: Bool

    init(target: ListAdmission, occupied: Set<String>) {
        self.init(paths: target.notes.map(\.path), occupied: occupied)
    }

    init(paths: [String], occupied: Set<String>) {
        let names = paths.map { ($0 as NSString).lastPathComponent }
        let stems = Set(names.map { $0.stem.lowercased() })
        valid = !paths.isEmpty && stems.count == paths.count && names.allSatisfy {
            $0.isMarkdownPath && VaultOperationCatalog.validName($0)
        }
        let selected = Set(paths)
        let parents = Set(paths.map { ($0 as NSString).deletingLastPathComponent })
        var excluded = parents.count == 1 ? parents : []
        for path in occupied where path.isMarkdownPath && !selected.contains(path) {
            let file = path as NSString
            if stems.contains(file.lastPathComponent.stem.lowercased()) {
                excluded.insert(file.deletingLastPathComponent.lowercased())
            }
        }
        blocked = Set(excluded.map { $0.lowercased() })
    }

    func allows(_ folder: String) -> Bool {
        valid && !blocked.contains(folder.lowercased())
    }

    static func destination(_ path: String, in folder: String) -> String {
        let name = (path as NSString).lastPathComponent
        return folder.isEmpty ? name : folder + "/" + name
    }
}

struct NoteBatchMove {
    let target: ListAdmission
    let folder: String

    private var operation: VaultOperation {
        .moveNotes(paths: target.notes.map(\.path), folder: folder)
    }

    func plan(in active: String?, library: Library) throws -> ListEdit.Step {
        guard target.current(in: active, library: library),
              NoteMoveChoices(target: target, occupied: Set(library.notes.map(\.path))).allows(folder) else {
            throw FlagEdit.Changed()
        }
        return .submit(operation)
    }

    /// Validate both sides of any rewritten links, including selected rows
    /// already in the destination that did not need a physical transfer.
    func recovered(_ change: VaultChange, library: Library) throws -> ListEdit.Step {
        let revisions = try verifiedRevisions(change, library: library)
        var expected: [String: String] = [:]
        for note in target.notes {
            let path = NoteMoveChoices.destination(note.path, in: folder)
            if path != note.path {
                guard library[note.path] == nil else { throw FlagEdit.Changed() }
                expected[note.path] = path
            }
            let original = revisions[note.path]?.before ?? library[path].map { Data($0.source.utf8) }
            guard let original, original.elementsEqual(note.source.utf8) else { throw FlagEdit.Changed() }
        }
        guard !expected.isEmpty, change.moved == expected else { throw FlagEdit.Changed() }
        return .finished(VaultFeedback(operation, result: change))
    }

    private func verifiedRevisions(_ change: VaultChange, library: Library) throws -> [String: VaultRevision] {
        var revisions: [String: VaultRevision] = [:]
        for edit in change.relocationEdits {
            guard revisions[edit.oldPath] == nil, (change.moved[edit.oldPath] ?? edit.oldPath) == edit.path,
                  library[edit.path]?.source.utf8.elementsEqual(edit.after) == true else { throw FlagEdit.Changed() }
            revisions[edit.oldPath] = edit
        }
        return revisions
    }
}
