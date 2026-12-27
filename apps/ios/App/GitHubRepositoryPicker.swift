import SwiftUI

struct GitHubRepositoryPicker: View {
    @Environment(Workspace.self) private var model
    @Environment(\.scenePhase) private var phase
    let connection: GitHubConnection
    let session: GitHubSession
    let account: GitHubAccount
    let clone: (String) -> Void
    @Binding var url: String
    @State private var search = ""
    @State private var searching = false
    @State private var cursor: Int?
    @State private var selected: GitHubRepository?
    @State private var manual = false
    @State private var checkingAccess = false

    var body: some View {
        let matches = searchResults
        ScrollViewReader { reader in
            List {
                if !searching { accountSection }
                Section {
                    catalog(matches)
                } header: {
                    if !searching { Text(tr("mobile.vaults.repositories")) }
                }
            }
            .onChange(of: search) {
                cursor = nil
                if searching, let first = matches.first { reader.scrollTo(first.id, anchor: .top) }
            }
            .onChange(of: cursor) { _, value in
                if let value, matches.indices.contains(value) { reader.scrollTo(matches[value].id) }
            }
            .onChange(of: connection.loading) { cursor = nil }
        }
        .searchable(text: $search, isPresented: $searching, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: Text(tr("mobile.vaults.searchRepositories")))
        .resultKeys(selection: $cursor, count: matches.count, searchPresented: searching, enabled: selected == nil) {
            cursor = nil
            search = ""
            searching = false
        }
        .onSubmit(of: .search) { reviewSelection() }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .scrollDismissesKeyboard(.interactively)
        .refreshable { await connection.refresh(account) }
        .onAppear { manual = !url.isEmpty }
        .onChange(of: phase) { _, value in
            if value == .active && checkingAccess {
                checkingAccess = false
                connection.load(account)
            }
        }
        .alert(selected?.fullName ?? "", isPresented: confirming, presenting: selected) { repo in
            Button(tr("mobile.vaults.clone")) { clone(repo.cloneURL.absoluteString) }
            Button(tr("common.cancel"), role: .cancel) {}
        } message: { repo in
            Text(visibility(repo))
        }
    }

    private var searchResults: [GitHubRepository] {
        guard !connection.loading, connection.failure == nil else { return [] }
        if search.isEmpty { return connection.repos }
        return connection.repos.filter { $0.matches(search) }
    }

    private func reviewSelection() {
        guard searching, selected == nil, !model.busy else { return }
        let matches = searchResults
        let index = cursor ?? 0
        guard matches.indices.contains(index) else { return }
        selected = matches[index]
    }

    private var confirming: Binding<Bool> {
        Binding(get: { selected != nil }, set: { if !$0 { selected = nil } })
    }

    private var accountSection: some View {
        Section {
            accountMenu
            DisclosureGroup(isExpanded: $manual) {
                GitHubURLFields(clone: clone, url: $url)
            } label: {
                Label { Text(tr("mobile.vaults.repositoryUrl")) } icon: { PhosphorMark("link") }
                    .labelStyle(InspectorLabelStyle())
            }
        }
    }

    private var accountMenu: some View {
        Menu {
            access
            if session.needsReconnect || connection.needsSignIn {
                reconnect
            }
            Button(tr("mobile.vaults.signOut"), role: .destructive) { connection.signOut(account) }
        } label: {
            HStack {
                Label {
                    Text(tr("mobile.vaults.connectedAs").replacingOccurrences(of: "{login}", with: session.login))
                        .foregroundStyle(Color.primary)
                        .multilineTextAlignment(.leading)
                } icon: {
                    PhosphorMark("github-logo").foregroundStyle(Color.primary)
                }
                .labelStyle(InspectorLabelStyle())
                Spacer()
                PhosphorMark("dots-three")
            }
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("github.account")
    }

    @ViewBuilder private var access: some View {
        if let url = GitHubAccount.installationSettings {
            Button(tr("mobile.vaults.configureRepositories"), systemImage: "arrow.up.right") {
                checkingAccess = true
                model.state.telemetry.capture(.installationsOpened)
                openURL(url)
            }
        }
    }

    @Environment(\.openURL) private var openURL

    private var reconnect: some View {
        Button(tr("mobile.vaults.signIn")) {
            connection.signIn(account, telemetry: model.state.telemetry)
        }
    }

    @ViewBuilder private func catalog(_ matches: [GitHubRepository]) -> some View {
        if connection.loading {
            HStack {
                Spacer()
                ProgressView().accessibilityLabel(tr("mobile.vaults.loadRepositories"))
                Spacer()
            }
        } else if let failure = connection.failure {
            Label(tr(failure), systemImage: "exclamationmark.triangle")
                .foregroundStyle(.secondary)
            if connection.needsSignIn { reconnect }
            reload
        } else if connection.repos.isEmpty {
            Text(tr("mobile.vaults.githubNoAccessibleRepositories"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            access
            reload
        } else {
            results(matches)
        }
    }

    private var reload: some View {
        Button(tr("pulse.retry"), systemImage: "arrow.clockwise") { connection.load(account) }
            .accessibilityIdentifier("github.reload")
    }

    @ViewBuilder private func results(_ matches: [GitHubRepository]) -> some View {
        let index = cursor ?? 0
        let active = searching && matches.indices.contains(index) ? matches[index].id : nil
        if matches.isEmpty {
            Label(tr("mobile.vaults.noRepositoryMatches"), systemImage: "magnifyingglass")
                .foregroundStyle(.secondary)
        }
        ForEach(matches) { repo in
            Button { selected = repo } label: {
                Label {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: repo.name).foregroundStyle(Color.primary)
                            Text(verbatim: repo.owner).font(.subheadline).foregroundStyle(Color.secondary)
                        }
                        .multilineTextAlignment(.leading)
                        Spacer()
                        PhosphorMark("arrow-circle-down")
                    }
                } icon: {
                    PhosphorMark(repo.isPrivate ? "lock" : "globe").foregroundStyle(Color.secondary)
                }
                .labelStyle(InspectorLabelStyle())
                .contentShape(Rectangle())
            }
            .accessibilityAddTraits(active == repo.id ? .isSelected : [])
            .listRowBackground(active == repo.id ? Color.accentColor.opacity(0.13) : nil)
            .accessibilityLabel(repo.fullName)
            .accessibilityValue(visibility(repo))
            .accessibilityHint(tr("mobile.vaults.clone"))
            .accessibilityIdentifier("github.repo.\(repo.id)")
        }
        .disabled(model.busy)
    }

    private func visibility(_ repo: GitHubRepository) -> String {
        tr(repo.isPrivate ? "mobile.vaults.privateRepository" : "mobile.vaults.publicRepository")
    }
}
