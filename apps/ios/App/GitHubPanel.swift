import SwiftUI

struct GitHubPanel: View {
    @Environment(Workspace.self) private var model
    @State private var connection = GitHubConnection()
    @State private var url = ""
    @State private var search = ""
    @State private var copied = false

    var body: some View {
        Form {
            if model.cloning {
                Section {
                    OperationStatus()
                    Button(tr("common.cancel"), role: .cancel) {
                        model.state.telemetry.capture(.cancelClone)
                        model.operation?.cancel()
                    }
                }
            } else {
                if let code = connection.code {
                    verification(code)
                } else {
                    account
                }
                if let failure = connection.failure {
                    Label(tr(failure), systemImage: "exclamationmark.triangle").foregroundStyle(.secondary)
                }
                byURL
                if connection.session != nil { repositories }
            }
        }
        .navigationTitle(tr("mobile.vaults.github"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(model.cloning)
        .interactiveDismissDisabled(model.cloning)
        .task { await connection.restore(model.account) }
        .onDisappear { connection.cancel() }
    }

    private var account: some View {
        Section {
            if let session = connection.session {
                Label(tr("mobile.vaults.connectedAs").replacingOccurrences(of: "{login}", with: session.login),
                      systemImage: "person.crop.circle")
                if let destination = GitHubAccount.installationSettings {
                    Link(tr("mobile.vaults.openGitHub"), destination: destination)
                        .simultaneousGesture(TapGesture().onEnded {
                            model.state.telemetry.capture(.installationsOpened)
                        })
                }
                Button(tr("mobile.vaults.signOut"), role: .destructive) { connection.signOut(model.account) }
            }
            if connection.session?.needsReconnect != false {
                Button(tr("mobile.vaults.signIn"), systemImage: "person.badge.key") {
                    connection.signIn(model.account, telemetry: model.state.telemetry)
                }
                .accessibilityIdentifier("github.sign-in")
            }
            if connection.loading { ProgressView() }
        }
        .disabled(connection.loading)
    }

    private func verification(_ code: GitHubDeviceCode) -> some View {
        Section(tr("mobile.vaults.deviceCode")) {
            HStack {
                Text(code.userCode)
                    .font(.title2.monospaced().weight(.medium)).textSelection(.enabled).privacySensitive()
                Spacer()
                Button(tr(copied ? "mobile.vaults.codeCopied" : "editor.codeBlock.copy"),
                       systemImage: copied ? "checkmark" : "doc.on.doc") {
                    UIPasteboard.general.setItems([["public.utf8-plain-text": code.userCode]],
                                                  options: [.localOnly: true, .expirationDate: code.expiresAt])
                    copied = true
                }
                .labelStyle(.iconOnly)
            }
            Link(tr("mobile.vaults.openGitHub"), destination: code.verificationURL)
            Button(tr("common.cancel"), role: .cancel) { connection.cancel() }
        }
        .onAppear { copied = false }
    }

    private var byURL: some View {
        Section(tr("mobile.vaults.repositoryUrl")) {
            TextField(tr("mobile.vaults.repositoryUrl"), text: $url)
                .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                .accessibilityIdentifier("github.url")
            Button(tr("mobile.vaults.clone"), systemImage: "arrow.down.circle") { model.clone(url) }
                .disabled((try? GitHubRepository.normalizedURL(url)) == nil || model.busy)
        }
    }

    private var repositories: some View {
        Section(tr("mobile.vaults.repositories")) {
            TextField(tr("mobile.vaults.searchRepositories"), text: $search)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
            ForEach(connection.repos.filter { $0.matches(search) }) { repo in
                Button { model.clone(repo.cloneURL.absoluteString) } label: {
                    Label(repo.fullName, systemImage: repo.isPrivate ? "lock" : "globe")
                        .accessibilityHint(tr("mobile.vaults.clone"))
                }
            }
            if connection.more || connection.repos.isEmpty {
                Button(tr(connection.repos.isEmpty ? "mobile.vaults.loadRepositories" : "mobile.vaults.more")) {
                    connection.loadPage(model.account)
                }
                .disabled(connection.loading)
            }
        }
    }
}

@Observable @MainActor
private final class GitHubConnection {
    var session: GitHubSession?
    var code: GitHubDeviceCode?
    var repos = [GitHubRepository]()
    var failure: String?
    var more = true
    var loading = false
    private var page = 1
    @ObservationIgnored private var current: Task<Void, Never>?
    private var attempt = UUID()

    func restore(_ account: GitHubAccount) async {
        do { session = try await account.restore() } catch { failure = "mobile.vaults.credentialFailed" }
    }

    func signIn(_ account: GitHubAccount, telemetry: MobileTelemetry) {
        run { [self] in
            do {
                let challenge = try await account.begin()
                try Task.checkCancellation()
                code = challenge
                let connected = try await account.finish(challenge)
                try Task.checkCancellation()
                reset()
                session = connected
                telemetry.capture(.authorized(connected.provider == .app ? .gitHubApp : .oauth))
                telemetry.capture(.signIn(.success))
            } catch {
                let outcome: TelemetryEvent.SignIn = Task.isCancelled ? .cancelled : .failed(.init(account: error))
                telemetry.capture(.signIn(outcome))
                throw error
            }
        }
    }

    func loadPage(_ account: GitHubAccount) {
        run { [self] in
            let result = try await account.repositories(page: page)
            try Task.checkCancellation()
            more = result.count == 100
            if !result.isEmpty { page += 1 }
            let seen = Set(repos.map(\.id))
            repos += result.filter { !seen.contains($0.id) }
        }
    }

    func signOut(_ account: GitHubAccount) {
        run { [self] in
            try await account.signOut()
            reset()
            session = nil
        }
    }

    func cancel() {
        attempt = UUID()
        current?.cancel()
        current = nil
        code = nil
        loading = false
    }

    private func reset() {
        repos = []
        page = 1
        more = true
    }

    private func run(_ action: @escaping @MainActor () async throws -> Void) {
        cancel()
        failure = nil
        loading = true
        let identity = attempt
        current = Task {
            do {
                try await action()
            } catch {
                if identity == attempt {
                    failure = (error as? GitHubError)?.messageKey ?? "mobile.vaults.requestFailed"
                }
            }
            if identity == attempt { cancel() }
        }
    }
}
