import Foundation

/// SwiftUI resets the presentation binding before it delivers a selection.
/// Keep the origin until the result or cancellation is consumed.
struct DocumentPickerSession<Origin> {
    var presented = false
    private(set) var origin: Origin?

    mutating func open(_ context: Origin) {
        guard origin == nil else { return }
        origin = context
        presented = true
    }

    mutating func finish() -> Origin? {
        defer { cancel() }
        return origin
    }

    mutating func cancel() {
        origin = nil
        presented = false
    }
}

enum FileSelection: Equatable {
    case selected(URL)
    case cancelled
    case failed

    init(_ result: Result<[URL], Error>) {
        switch result {
        case .success(let urls):
            guard urls.count == 1, let file = urls.first, file.isFileURL else {
                self = .failed
                return
            }
            self = .selected(file)
        case .failure(let error):
            self = Self.isCancellation(error) ? .cancelled : .failed
        }
    }

    static func isCancellation(_ error: Error) -> Bool {
        error is CancellationError || (error as? CocoaError)?.code == .userCancelled ||
            (error as? URLError)?.code == .cancelled
    }
}

struct FolderOpenFailure: Error {
    let stage: TelemetryEvent.Stage

    static func during<Value>(_ stage: TelemetryEvent.Stage, perform: () throws -> Value) throws -> Value {
        do {
            return try perform()
        } catch let failure as FolderOpenFailure {
            throw failure
        } catch {
            if FileSelection.isCancellation(error) { throw CancellationError() }
            throw FolderOpenFailure(stage: stage)
        }
    }

    var message: String {
        switch stage {
        case .picker: "mobile.vaults.folderPickerFailed"
        case .catalog: "mobile.vaults.folderCatalogFailed"
        case .importFolder, .prepare: "mobile.vaults.folderReadFailed"
        }
    }
}

struct AttachmentRequest: Sendable {
    struct Destination: Sendable {
        let vault: Vault?
        let editor: UUID
        let text: String
        let raw: Bool
    }

    let vault: Vault
    let editor: UUID
    let insertion: AttachmentInsertion

    @MainActor
    func finish(
        _ copied: (markup: String, path: String), in active: Vault?,
        record: (String) -> Void, insert: (String) async throws -> Void, refresh: () async throws -> Void
    ) async throws {
        guard active == vault else { throw WorkspaceFileError.externalChange }
        // The file is already durable. A conflicting note must not hide it from sync or the library.
        record(copied.path)
        do {
            try await insert(copied.markup)
        } catch {
            try? await refresh()
            throw error
        }
        try await refresh()
    }

    func copy(_ file: URL, into target: Destination, protectingWith protection: VaultUploadProtection? = nil)
        async throws -> (markup: String, path: String) {
        guard target.vault == vault, target.editor == editor,
              insertion.matches(target.text, raw: target.raw) else { throw WorkspaceFileError.externalChange }
        try Task.checkCancellation()
        let store = AttachmentStore(root: vault.root)
        return try await store.importFile(file, protectingWith: protection)
    }
}
