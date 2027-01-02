import Foundation

struct VaultFeedback: Identifiable {
    let id = UUID()
    let key: String
    let renamedNote: String?

    init?(replacements result: VaultChange) {
        guard result.canUndo, !result.changedPaths.isEmpty else { return nil }
        key = "mobile.native.replaceUpdated"
        renamedNote = nil
    }

    init?(markdownImport result: VaultChange) {
        guard result.canUndo, !result.changedPaths.isEmpty else { return nil }
        key = "mobile.workspace.action.multiple"
        renamedNote = nil
    }

    init?(_ operation: VaultOperation, result: VaultChange) {
        guard result.canUndo, !result.changedPaths.isEmpty, let reason = Self.reason(operation) else { return nil }
        key = "mobile.workspace.action." + reason
        renamedNote = Self.rename(operation, result: result)
    }

    private static func rename(_ operation: VaultOperation, result: VaultChange) -> String? {
        guard case let .move(source, destination, _) = operation, result.moved[source] == destination,
              source.isMarkdownPath, destination.isMarkdownPath,
              (source as NSString).deletingLastPathComponent == (destination as NSString).deletingLastPathComponent
        else { return nil }
        return destination
    }

    private static func reason(_ operation: VaultOperation) -> String? {
        switch operation {
        case .bulk(_, let action): return bulk(action)
        case .delete: return "deleted"
        case .move, .moveNotes: return "multiple"
        case .revision(let change): return flag(change)
        default: return nil
        }
    }

    private static func bulk(_ action: VaultBulkAction) -> String {
        switch action {
        case .organize: "organized"
        case .archive: "archived"
        case .restore: "unarchived"
        case .delete: "deleted"
        }
    }

    private static func flag(_ change: VaultRevisionRequest) -> String? {
        if change.literal { return nil }
        if change.removedRelationship { return "relationshipRemoved" }
        guard change.creation == nil,
              let before = try? NoteHeader(MarkdownDocument(change.before).yaml),
              let after = try? NoteHeader(MarkdownDocument(change.after).yaml) else { return nil }
        if before.flag("_archived") != after.flag("_archived") {
            return after.flag("_archived") ? "archived" : "unarchived"
        }
        if before.flag("_organized") != after.flag("_organized") {
            return after.flag("_organized") ? "organized" : "unorganized"
        }
        return nil
    }
}
