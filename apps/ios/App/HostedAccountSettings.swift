import SwiftUI

struct HostedAccountSection: View {
    var body: some View {
        Section {
            NavigationLink { HostedAccountSettings() } label: {
                SettingsLabel(tr("mobile.native.account"), "user-circle", Phosphor.color("#9050DD"))
            }
            .accessibilityIdentifier("settings.account")
            BrowserRow(destination: .shared, title: tr("sharing.sharedWithMe.title"),
                       icon: "users", color: Phosphor.color("#009879"))
        }
    }
}

struct HostedAccountSettings: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme

    private var blue: Color { Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF") }

    var body: some View {
        Form {
            Section {
                introduction
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            } footer: {
                Text(tr("mobile.native.hostedPrivacy"))
            }
            Section {
                BrowserRow(destination: .recovery, title: tr("mobile.native.hostedRecovery"),
                           icon: "key", color: .orange)
                NavigationLink { InvitationAccess() } label: {
                    SettingsLabel(tr("mobile.native.invitationAccess"), "users", Phosphor.color("#009879"))
                }
                .accessibilityIdentifier("account.invitations")
                NavigationLink { PrivacySettings() } label: {
                    SettingsLabel(tr("mobile.native.privacy"), "shield-check", .green)
                }
                .accessibilityIdentifier("account.privacy")
            }
            .settingsRows()
            Section {
                BrowserRow(destination: .profile, title: tr("mobile.native.hostedProfile"),
                           icon: "pencil-simple", color: .blue)
                BrowserRow(destination: .sessions, title: tr("mobile.native.hostedSessions"),
                           icon: "browsers", color: .purple)
                BrowserRow(destination: .manage, title: tr("mobile.native.hostedManage"),
                           icon: "gear", color: .gray)
            }
            .settingsRows()
        }
        .listSectionSpacing(12)
        .environment(\.defaultMinListRowHeight, UIDevice.current.userInterfaceIdiom == .pad ? 49 : 46)
        .navigationTitle(tr("mobile.native.account"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private var introduction: some View {
        VStack(spacing: 10) {
            PhosphorMark("user-circle", size: 38, filled: true)
                .foregroundStyle(.white)
                .padding(15)
                .background(Phosphor.color("#155DFF"), in: RoundedRectangle(cornerRadius: 21))
                .padding(.bottom, 6)
            Text(tr("mobile.native.hostedAccount"))
                .font(.custom("InterTight-Bold", size: 28, relativeTo: .title))
                .accessibilityAddTraits(.isHeader)
            Text(tr("mobile.native.hostedIntro"))
                .font(.custom("InterVariable-Text", size: 15, relativeTo: .body))
                .foregroundStyle(.secondary)
                .frame(maxWidth: 306)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, 12)
            BrowserAction(destination: .signIn) { actionLabel(tr("mobile.native.hostedSignIn")) }
                .buttonStyle(.borderedProminent)
                .tint(Phosphor.color("#155DFF"))
            BrowserAction(destination: .signUp) { actionLabel(tr("mobile.native.hostedSignUp")) }
                .buttonStyle(.bordered)
            Button { dismiss() } label: {
                Text(tr("mobile.native.hostedLocal"))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityIdentifier("account.local")
        }
        .buttonBorderShape(.roundedRectangle(radius: 13))
        .font(.custom("InterVariable-TextMedium", size: 15, relativeTo: .body))
        .tint(blue)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }

    private func actionLabel(_ title: String) -> some View {
        HStack(spacing: 7) {
            Text(title)
            PhosphorMark("arrow-up-right", size: 16)
        }
        .frame(maxWidth: .infinity, minHeight: 34)
    }
}

private struct BrowserRow: View {
    let destination: HostedDestination
    let title: String
    let icon: String
    let color: Color

    var body: some View {
        BrowserAction(destination: destination) {
            HStack {
                SettingsLabel(title, icon, color)
                Spacer(minLength: 4)
                PhosphorMark("arrow-up-right", size: 17)
                    .foregroundStyle(.secondary)
            }
            .foregroundStyle(Color(uiColor: .label))
            .contentShape(Rectangle())
        }
    }
}

/// A successful handoff says nothing about an account or a browser session.
private struct BrowserAction<Label: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.openURL) private var openURL
    @State private var failed = false
    let destination: HostedDestination
    @ViewBuilder let label: () -> Label

    var body: some View {
        Button(action: open, label: label)
            .accessibilityIdentifier(destination == .shared ? "settings.shared" : "account." + destination.rawValue)
            .accessibilityValue(Text(tr("mobile.native.hostedBrowser")))
            .alert(tr("mobile.native.hostedFailed"), isPresented: $failed) {
                Button(tr("window.close"), role: .cancel) {}
            }
    }

    private func open() {
        guard let url = destination.url else {
            failed = true
            return
        }
        openURL(url) { accepted in
            if accepted {
                model.state.telemetry.capture(destination == .shared ? .sharedBrowserOpened : .accountBrowserOpened)
            } else {
                failed = true
            }
        }
    }
}

/// A browser launch conveys no information about the recipient or their grants.
private struct InvitationAccess: View {
    @State private var expanded = false

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    Label(tr("mobile.native.invitationOpen"), phosphor: "envelope-open")
                        .font(.headline)
                    Text(tr("mobile.native.invitationHelp"))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.vertical, 8)
                BrowserRow(destination: .shared, title: tr("sharing.sharedWithMe.title"),
                           icon: "users", color: Phosphor.color("#009879"))
            }
            .settingsRows()
            Section {
                DisclosureGroup(isExpanded: $expanded) {
                    Text(tr("mobile.native.sharingHelp"))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("access.guidance")
                } label: {
                    Text(tr("mobile.native.sharingTrouble"))
                        .accessibilityIdentifier("access.trouble")
                }
                BrowserRow(destination: .manage, title: tr("mobile.native.sharingCheckAccount"),
                           icon: "user-circle", color: Phosphor.color("#9050DD"))
            }
            .settingsRows()
        }
        .listSectionSpacing(12)
        .navigationTitle(tr("mobile.native.invitationAccess"))
        .navigationBarTitleDisplayMode(.inline)
    }
}
