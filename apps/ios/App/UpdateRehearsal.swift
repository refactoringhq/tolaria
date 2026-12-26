#if DEBUG && targetEnvironment(simulator)
import SwiftUI

/// The simulator can exercise the real confirmation and failure paths without
/// advertising an update or connecting to a distribution service.
struct UpdateRehearsal: View {
    static let enabled = ProcessInfo.processInfo.environment["TOLARIA_REHEARSE_UPDATE"] == "1"
    @Environment(Workspace.self) private var model
    @State private var request: UpdateHandoff?
    @State private var confirming = false
    @State private var reached = false

    var body: some View {
        Button(tr("update.restartNow")) {
            request = model.updateContext
            confirming = request != nil
        }
        .disabled(model.busy || model.updateContext == nil)
        .accessibilityIdentifier("settings.rehearseUpdate")
        .alert(tr("update.restartNow"), isPresented: $confirming, presenting: request) { captured in
            Button(tr("common.cancel"), role: .cancel) { request = nil }
            Button(tr("update.restartNow")) {
                request = nil
                model.confirmUpdate(captured) {
                    reached = true
                    throw URLError(.notConnectedToInternet)
                }
            }
        }
        if reached {
            Text(tr("mobile.updates.unavailable"))
                .accessibilityIdentifier("settings.destinationReached")
        }
    }
}
#endif
