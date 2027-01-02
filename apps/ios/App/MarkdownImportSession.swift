import Foundation
import Observation

/// Keep picker URLs and previews only while this panel is presented. A retry
/// after acceptance may check the receipt, never submit another batch.
@MainActor @Observable
final class MarkdownImportSession {
    enum Stage: Equatable {
        case choose, loading, review, paused(Problem), finished
    }

    enum Problem: String {
        case invalid = "mobile.native.importInvalid"
        case tooLarge = "mobile.native.importTooLarge"
        case changed = "mobile.native.importSourceChanged"
        case unreadable = "mobile.native.importReadFailed"
        case stale = "mobile.native.importStale"
        case unsaved = "mobile.native.importFailed"
        case pending = "mobile.native.importPending"
    }

    enum Receipt {
        case accepted(UUID)
        case published(VaultChange)
    }

    private(set) var stage = Stage.choose
    private(set) var readID: UUID?
    private(set) var selected = Set<Int>()
    private(set) var review: MarkdownImport?
    private(set) var receipt: Receipt?
    private var urls = [URL]()

    var chosen: [MarkdownImport.Item] {
        review?.items.filter { selected.contains($0.id) } ?? []
    }

    var canRetry: Bool {
        guard case .paused(let problem) = stage else { return false }
        switch problem {
        case .unreadable, .stale, .unsaved: return !urls.isEmpty
        case .pending: return true
        default: return false
        }
    }

    func choose(_ urls: [URL]) {
        guard receipt == nil else { return }
        review = nil
        selected = []
        self.urls = urls
        guard !urls.isEmpty else { return stage = .paused(.unreadable) }
        startReview()
    }

    private func startReview() {
        stage = .loading
        readID = UUID()
    }

    func prepare(in vault: Vault) async {
        guard let id = readID, stage == .loading else { return }
        do {
            let loaded: MarkdownImport
            if let review {
                loaded = try await review.refreshed(in: vault)
            } else {
                loaded = try await MarkdownImport.review(urls: urls, in: vault, folder: "")
            }
            guard !Task.isCancelled, id == readID else { return }
            if review == nil, selected.isEmpty {
                selected = Set(loaded.items.map(\.id))
                stage = .choose
            } else {
                selected.formIntersection(loaded.items.map(\.id))
                stage = selected.isEmpty ? .choose : .review
            }
            review = loaded
        } catch {
            guard !Task.isCancelled, id == readID else { return }
            pause(error, fallback: .unreadable)
        }
    }

    func toggle(_ id: Int) {
        guard stage == .choose, review?.items.contains(where: { $0.id == id }) == true else { return }
        if !selected.insert(id).inserted { selected.remove(id) }
    }

    func reviewSelection() {
        guard stage == .choose, !chosen.isEmpty else { return }
        stage = .review
    }

    func edit() {
        if stage == .review { stage = .choose }
    }

    func retry(in model: Workspace) {
        guard canRetry else { return }
        if receipt == nil { startReview() } else { submit(in: model) }
    }

    func submit(in model: Workspace) {
        guard model.canApplySelection, let review, review.vault == model.active,
              stage == .review || stage == .paused(.pending) else { return }
        model.perform { [self] in
            guard model.active == review.vault, let operations = model.operations else { return }
            do {
                switch try await complete(review, in: model, using: operations) {
                case .imported: stage = .finished
                case .rolledBack:
                    try await reviewAfterRollback(review, in: model, using: operations)
                }
            } catch let pending as InterruptedSubmission {
                awaitRecovery(of: pending)
            } catch {
                pause(error, fallback: .unsaved)
            }
        }
    }

    func remember(_ receipt: Receipt) {
        self.receipt = receipt
    }

    private func awaitRecovery(of pending: InterruptedSubmission) {
        // A later failure must not downgrade an already published result.
        if receipt == nil { receipt = .accepted(pending.record) }
        stage = .paused(.pending)
    }

    private func reviewAfterRollback(
        _ prior: MarkdownImport, in model: Workspace, using operations: VaultOperations
    ) async throws {
        try await model.reload()
        guard model.active == prior.vault, model.operations === operations else { throw MarkdownImport.Failure.stale }
        // Keep only the checked picker indices. A new review must receive its own
        // submission ID so the old rollback cannot authorize a later retry.
        receipt = nil
        review = nil
        startReview()
    }

    private func pause(_ error: Error, fallback: Problem) {
        guard receipt == nil else { return stage = .paused(.pending) }
        let problem: Problem
        switch error {
        case MarkdownImport.Failure.tooLarge: problem = .tooLarge
        case MarkdownImport.Failure.invalidFile: problem = .invalid
        case MarkdownImport.Failure.sourceChanged: problem = .changed
        case MarkdownImport.Failure.stale: problem = .stale
        default: problem = fallback
        }
        stage = .paused(problem)
    }
}
