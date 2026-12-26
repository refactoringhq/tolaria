import Foundation

/// A confirmation belongs to one visit to Settings. The destination must
/// already be eligible for this channel before the user can confirm.
struct UpdateHandoff: Equatable {
    let channel: MobileSettings.Channel
    let vault: Vault?
    let editor: UUID?
    let visit: UUID

    @MainActor
    func deliver(
        in state: MobileState,
        current: @MainActor () -> UpdateHandoff?,
        open: @MainActor () async throws -> Void
    ) async throws {
        await state.flush()
        try validate(state, current: current)
        try await state.persistHistory()
        try validate(state, current: current)
        try await open()
    }

    @MainActor
    private func validate(_ state: MobileState, current: () -> UpdateHandoff?) throws {
        try Task.checkCancellation()
        guard state.loaded, !state.saving, state.failure == nil, state.automaticFailure == nil,
              state.settings.updateChannel == channel, current() == self else {
            throw WorkspaceFileError.externalChange
        }
    }
}
