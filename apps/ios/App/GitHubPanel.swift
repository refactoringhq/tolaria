import SwiftUI

struct GitHubPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.scenePhase) private var phase
    @State private var connection = GitHubConnection()
    @State private var copied = false
    @State private var restoring = true
    @State private var url = ""

    #if DEBUG && targetEnvironment(simulator)
    @State private var fixture = GitHubPickerFixture.account()
    @State private var fixtureClones = [String]()
    #endif

    private var account: GitHubAccount {
        #if DEBUG && targetEnvironment(simulator)
        if let fixture { return fixture }
        #endif
        return model.account
    }

    private func clone(_ url: String) {
        guard account === model.account else {
            #if DEBUG && targetEnvironment(simulator)
            fixtureClones.append(url)
            #endif
            return
        }
        model.clone(url)
    }

    var body: some View {
        VStack(spacing: 0) {
            #if DEBUG && targetEnvironment(simulator)
            if !fixtureClones.isEmpty {
                Text(verbatim: fixtureClones.joined(separator: "\n"))
                    .accessibilityIdentifier("github.fixture.clones")
            }
            #endif
            if model.cloning {
                Form {
                    OperationStatus()
                    Button(tr("common.cancel"), role: .cancel) {
                        model.state.telemetry.capture(.cancelClone)
                        model.operation?.cancel()
                    }
                }
            } else if restoring {
                ProgressView()
            } else if let code = connection.code {
                Form { verification(code) }
            } else if let session = connection.session {
                GitHubRepositoryPicker(connection: connection, session: session, account: account,
                                       clone: clone, url: $url)
                    .id(session.userID)
            } else {
                signIn
            }
        }
        .navigationTitle(tr("mobile.vaults.github"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(model.cloning)
        .interactiveDismissDisabled(model.cloning)
        .task {
            await connection.restore(account)
            restoring = false
        }
        .onChange(of: phase) {
            guard phase == .active, let code = connection.code else { return }
            Task { await code.polling.resume() }
        }
        .onDisappear { connection.cancel() }
    }

    private var signIn: some View {
        Form {
            Section {
                Button {
                    connection.signIn(account, telemetry: model.state.telemetry)
                } label: {
                    Label { Text(tr("mobile.vaults.signIn")) } icon: { PhosphorMark("github-logo") }
                        .labelStyle(InspectorLabelStyle())
                }
                .disabled(connection.loading)
                .accessibilityIdentifier("github.sign-in")
                if connection.loading { ProgressView() }
                if let failure = connection.failure {
                    Label(tr(failure), systemImage: "exclamationmark.triangle").foregroundStyle(.secondary)
                }
            }
            Section(tr("mobile.vaults.repositoryUrl")) { GitHubURLFields(clone: clone, url: $url) }
        }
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
            HStack {
                ProgressView()
                Text(code.expiresAt, style: .timer)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                Spacer()
                Button(tr("pulse.retry")) { Task { await code.polling.resume() } }
                    .accessibilityIdentifier("github.recheck")
            }
            Button(tr("common.cancel"), role: .cancel) { connection.cancel() }
        }
        .onAppear { copied = false }
    }
}

struct GitHubURLFields: View {
    @Environment(Workspace.self) private var model
    let clone: (String) -> Void
    @Binding var url: String

    var body: some View {
        TextField(tr("mobile.vaults.repositoryUrl"), text: $url)
            .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
            .accessibilityIdentifier("github.url")
        Button(tr("mobile.vaults.clone"), systemImage: "arrow.down.circle") { clone(url) }
            .disabled((try? GitHubRepository.normalizedURL(url)) == nil || model.busy)
    }
}

@Observable @MainActor
final class GitHubConnection {
    var session: GitHubSession?
    var code: GitHubDeviceCode?
    var repos = [GitHubRepository]()
    var failure: String?
    var needsSignIn = false
    var loading = false
    @ObservationIgnored private var current: Task<Void, Never>?
    private var attempt = UUID()

    func restore(_ account: GitHubAccount) async {
        do {
            let restored = try await account.restore()
            try Task.checkCancellation()
            session = restored
            if restored != nil { load(account) }
        } catch {
            if !Task.isCancelled { failure = "mobile.vaults.credentialFailed" }
        }
    }

    func signIn(_ account: GitHubAccount, telemetry: MobileTelemetry) {
        run { [self] in
            do {
                let challenge = try await account.begin()
                try Task.checkCancellation()
                code = challenge
                let connected = try await account.finish(challenge)
                try Task.checkCancellation()
                repos = []
                code = nil
                needsSignIn = false
                session = connected
                telemetry.capture(.authorized(connected.provider == .app ? .gitHubApp : .oauth))
                telemetry.capture(.signIn(.success))
            } catch {
                let outcome: TelemetryEvent.SignIn = Task.isCancelled ? .cancelled : .failed(.init(account: error))
                telemetry.capture(.signIn(outcome))
                throw error
            }
            try await fetch(account)
        }
    }

    func load(_ account: GitHubAccount) {
        run { [self] in try await fetch(account) }
    }

    private func fetch(_ account: GitHubAccount) async throws {
        let catalog = try await account.repositories()
        try Task.checkCancellation()
        needsSignIn = false
        repos = catalog
    }

    func refresh(_ account: GitHubAccount) async {
        guard !loading else { return }
        load(account)
        await current?.value
    }

    func signOut(_ account: GitHubAccount) {
        run { [self] in
            try await account.signOut()
            try Task.checkCancellation()
            repos = []
            needsSignIn = false
            session = nil
        }
    }

    func cancel() {
        attempt = UUID()
        current?.cancel()
        current = nil
        code = nil
        loading = false
        if needsSignIn && failure == nil { failure = "mobile.vaults.authFailed" }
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
                    if failure == "mobile.vaults.authFailed" {
                        repos = []
                        needsSignIn = true
                    }
                }
            }
            if identity == attempt { cancel() }
        }
    }
}
