import SwiftUI

struct ReleasePanel: View {
    @Environment(Workspace.self) private var model
    let checks: ReleaseChecks
    @State private var confirmation: Confirmation?

    private struct Confirmation: Identifiable {
        let context: UpdateHandoff
        let offer: ReleaseOffer
        var id: UUID { context.visit }
    }

    private var channel: MobileSettings.Channel { model.state.settings.updateChannel }

    var body: some View {
        if channel == checks.channel {
            if let offer = checks.offer {
                Button { confirm(offer) } label: {
                    LabeledContent {
                        Text(build(offer))
                    } label: {
                        SettingsLabel(tr("update.updateNow"), "cloud-arrow-down", .blue)
                    }
                }
                .disabled(model.busy || model.updateContext == nil)
                .accessibilityIdentifier("settings-update-apply")
                .task(id: offer.expires) {
                    let delay = max(0, offer.expires.timeIntervalSinceNow)
                    do { try await Task.sleep(for: .seconds(delay)) } catch { return }
                    checks.expire(offer)
                }
            }
            Button { check() } label: {
                HStack {
                    let key = checks.phase == .checking ? "mobile.updates.checking" : "status.update.check"
                    SettingsLabel(tr(key), "arrow-clockwise", .green)
                    if checks.phase == .checking { ProgressView() }
                }
            }
            .disabled(model.busy || checks.phase == .checking)
            .accessibilityIdentifier("settings-update-check")
            .alert(tr("update.updateNow"), isPresented: showing, presenting: confirmation) { action in
                Button(tr("common.cancel"), role: .cancel) {}
                Button(destination(action.offer)) { handoff(action) }
            } message: { action in
                Text(build(action.offer))
            }
        }
    }

    private var showing: Binding<Bool> {
        Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } })
    }

    private func build(_ offer: ReleaseOffer) -> String {
        tr("mobile.updates.nativeBuild")
            .replacingOccurrences(of: "{version}", with: offer.release.version)
            .replacingOccurrences(of: "{build}", with: String(offer.release.build))
    }

    private func destination(_ offer: ReleaseOffer) -> String {
        offer.destination.host == "testflight.apple.com" ? "TestFlight" : "App Store"
    }

    private func check() {
        let selected = channel
        Task {
            guard channel == selected else { return }
            await checks.refresh(selected)
            if checks.channel == selected {
                model.state.telemetry.capture(.releaseCheck(selected, phase: checks.phase))
            }
        }
    }

    private func confirm(_ offer: ReleaseOffer) {
        checks.expire(offer)
        guard let context = model.updateContext, channel == checks.channel, checks.offer == offer else { return }
        confirmation = Confirmation(context: context, offer: offer)
    }

    private func handoff(_ action: Confirmation) {
        Task {
            let channel = action.context.channel
            guard model.updateContext == action.context, checks.channel == channel,
                  await checks.revalidate(action.offer, for: channel), let fresh = checks.offer else { return }
            model.confirmUpdate(action.context) {
                checks.expire(fresh)
                guard checks.offer == fresh, checks.channel == channel else { throw ReleaseIssue.unavailable }
                try await open(fresh, channel: channel)
            }
        }
    }

    private func open(_ offer: ReleaseOffer, channel: MobileSettings.Channel) async throws {
        #if DEBUG && targetEnvironment(simulator)
        if ReleaseChecks.rehearsing { throw URLError(.notConnectedToInternet) }
        #endif
        guard let catalog = ReleaseCatalog.installed,
              await UIApplication.shared.open(offer.destination) else { throw ReleaseIssue.unavailable }
        catalog.recordHandoff(offer, for: channel, defaults: .standard)
    }
}

struct ReleaseStatus: View {
    let checks: ReleaseChecks
    let channel: MobileSettings.Channel

    var body: some View {
        if channel == checks.channel {
            VStack(alignment: .leading, spacing: 4) {
                if let message {
                    Text(message)
                        .accessibilityIdentifier("settings-update-status")
                }
                if let success = checks.lastSuccess {
                    let timestamp = success.formatted(date: .abbreviated, time: .shortened)
                    Text(tr("mobile.updates.checkedAt").replacingOccurrences(of: "{time}", with: timestamp))
                        .accessibilityIdentifier("settings-update-checked")
                }
            }
            .accessibilityElement(children: .contain)
        }
    }

    private var message: String? {
        switch checks.phase {
        case .idle, .checking, .ready: nil
        case .current:
            tr("mobile.updates.current").replacingOccurrences(
                of: "{channel}", with: tr(channel == .stable ? "settings.releaseStable" : "settings.releaseAlpha")
            )
        case .failed: tr("update.error.check")
        case .offline: tr("status.offline.title")
        case .unavailable: tr("mobile.updates.unavailable")
        }
    }
}
