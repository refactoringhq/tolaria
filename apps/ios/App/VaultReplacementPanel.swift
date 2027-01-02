import SwiftUI

extension VaultReplacementScope {
    @MainActor init?(vault: Vault?, request: QuickFindRequest, header: QuickOpenHeader) {
        guard let vault else { return nil }
        let collection = switch header.scope {
        case .archive: tr("sidebar.nav.archive")
        case .collection: header.scopeTitle ?? tr("sidebar.nav.allNotes")
        case .all: tr("sidebar.nav.allNotes")
        }
        let parts = [vault.label, collection] + header.filters.map(\.title)
        self.vault = vault
        self.request = request
        self.title = parts.joined(separator: " · ")
    }
}

struct VaultReplacementPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @State private var flow: VaultReplacementSession

    init(scope: VaultReplacementScope) {
        _flow = State(initialValue: VaultReplacementSession(scope: scope))
    }

    private var title: String {
        tr(flow.review == nil ? "mobile.native.replaceVault" : "mobile.native.replaceReview")
    }

    var body: some View {
        NavigationStack {
            Group {
                if let error = flow.stopped {
                    VStack {
                        PhosphorUnavailable(tr(error), phosphor: "warning")
                        if flow.canRefresh {
                            Button(tr("command.settings.reloadVault")) { flow.refresh(in: model) }
                                .buttonStyle(.borderedProminent)
                                .disabled(model.busy)
                                .accessibilityIdentifier("replace.refresh")
                                .padding(.bottom)
                        }
                    }
                } else if flow.scanning || model.busy {
                    ProgressView().accessibilityLabel(title)
                } else if let review = flow.review {
                    VaultReplacementReview(flow: flow, review: review)
                } else {
                    form
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(uiColor: .systemGroupedBackground))
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.cancel")) {
                        flow.close(in: model)
                        dismiss()
                    }
                        .disabled(model.busy)
                        .accessibilityIdentifier("replace.close")
                }
            }
        }
        .task(id: flow.scanning) { await flow.scan(in: model) }
        .defersVaultChange(while: true)
        .interactiveDismissDisabled(model.busy || flow.canRefresh)
        .tint(Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF"))
        .presentationDetents([.fraction(0.82), .large])
    }

    private var form: some View {
        @Bindable var fields = flow
        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(verbatim: flow.scope.title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
                VStack(spacing: 0) {
                    input("editor.find.findLabel", icon: "magnifying-glass", text: $fields.find, id: "replace.query")
                    Divider().padding(.leading, 44)
                    input("editor.find.replaceLabel", icon: "swap", text: $fields.replacement, id: "replace.value")
                }
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 14))
                VStack(alignment: .leading, spacing: 6) {
                    Text(tr("mobile.native.replaceHint"))
                    Text(tr("mobile.native.replaceRemove"))
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
                Button(action: flow.start) {
                    Text(tr("mobile.native.replaceReview"))
                        .font(.body.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 34)
                }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.roundedRectangle(radius: 13))
                .disabled(!flow.query.valid || !model.canApplySelection)
                .accessibilityIdentifier("replace.review")
                if let issue = flow.issue {
                    Text(tr(issue))
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                        .accessibilityIdentifier("replace.message")
                }
            }
            .padding(18)
            .frame(maxWidth: 620)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func input(_ key: String, icon: String, text: Binding<String>, id: String) -> some View {
        HStack(spacing: 12) {
            PhosphorMark(icon, size: 19).foregroundStyle(.tint)
            TextField(tr(key), text: text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityLabel(tr(key))
                .accessibilityIdentifier(id)
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 50)
    }
}
