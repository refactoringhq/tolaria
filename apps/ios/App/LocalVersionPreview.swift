import SwiftUI

struct LocalVersionPreview: View {
    let title: String
    let path: String
    let source: String
    let current: String?
    let close: () -> Void
    let allowsRestore: Bool
    let restoreHere: () -> Void
    let restore: () -> Void
    @State private var replacing = false
    @State private var canRestore = false
    @State private var confirming = false
    @State private var canCopy = false
    @State private var changes = false
    @State private var comparison: VersionComparison?
    @State private var loaded = false
    @State private var export: NoteExport?

    var body: some View {
        VStack(spacing: 0) {
            if current != nil {
                Picker(title, selection: $changes) {
                    Text(tr("mobile.native.preview")).tag(false)
                    Text(tr("menu.go.changes")).tag(true)
                }
                .pickerStyle(.segmented)
                .padding()
            }
            if changes {
                differences
            } else {
                ScrollView {
                    Text(verbatim: source)
                        .font(.system(.body, design: .monospaced))
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding()
                        .accessibilityIdentifier("versions.source")
                }
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.done"), action: close)
                    .accessibilityIdentifier("versions.close")
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 8) {
                if canRestore {
                    Button(tr("mobile.versions.restoreHere")) {
                        replacing = true
                        confirming = true
                    }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("versions.restoreHere")
                }
                if canCopy {
                    Button(tr("mobile.versions.restore")) {
                        replacing = false
                        confirming = true
                    }
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("versions.restore")
                }
                Button(tr("mobile.versions.export"), phosphor: "export") {
                    export = NoteExport(path: path, source: source, format: .markdown)
                }
                .accessibilityIdentifier("versions.export")
            }
            .controlSize(.large)
            .padding()
            .frame(maxWidth: .infinity)
            .background(.bar)
        }
        .alert(tr(replacing ? "mobile.versions.restorePrompt" : "mobile.versions.confirm"), isPresented: $confirming) {
            Button(tr("common.cancel"), role: .cancel) {}
            if replacing {
                Button(tr("noteList.changes.restore"), action: restoreHere)
            } else {
                Button(tr("mobile.versions.createCopy"), action: restore)
            }
        } message: {
            Text(tr(replacing ? "mobile.versions.restoreDetail" : "mobile.versions.confirmDetail"))
        }
        .sheet(item: $export) { NoteExportPreview(export: $0).workspaceSheet() }
        .task {
            guard let current, !loaded else { return }
            let result = await Task.detached(priority: .userInitiated) { [source, path] in
                let prior = Note(path: path, source: source, modified: .distantPast)
                let allowed = !prior.isAttachment && !TypeName(prior.type).isDefinition
                    && !current.utf8.elementsEqual(source.utf8)
                return (VersionComparison(previous: source, current: current), allowed,
                        allowed && LocalVersionSnapshot.allows(prior))
            }.value
            guard !Task.isCancelled else { return }
            comparison = result.0
            canCopy = result.1
            canRestore = allowsRestore && result.2
            loaded = true
        }
    }

    @ViewBuilder private var differences: some View {
        if let comparison, !comparison.rows.isEmpty {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(comparison.rows) { VersionLineView(row: $0) }
                }
            }
        } else if loaded {
            Text(tr(comparison == nil ? "mobile.versions.large" : "mobile.versions.same"))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding()
                .frame(maxHeight: .infinity)
        } else {
            ProgressView().frame(maxHeight: .infinity)
        }
    }
}

private struct VersionLineView: View {
    let row: VersionComparison.Row

    private var accent: Color {
        switch row.kind {
        case .context: .secondary
        case .removed: .red
        case .added: .green
        }
    }

    private var mark: String {
        switch row.kind {
        case .context: ""
        case .removed: "−"
        case .added: "+"
        }
    }

    private var terminator: String {
        switch row.ending {
        case "\r\n": "CRLF"
        case "\r": "CR"
        case "\n": "LF"
        default: "∅"
        }
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: "\(row.line)").foregroundStyle(.secondary).frame(minWidth: 32, alignment: .trailing)
            Text(verbatim: mark).fontWeight(.bold).foregroundStyle(accent).frame(width: 14)
            Text(verbatim: row.text).frame(maxWidth: .infinity, alignment: .leading)
            if row.kind != .context {
                Text(verbatim: terminator).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .font(.system(.subheadline, design: .monospaced))
        .padding(.horizontal, 12)
        .padding(.vertical, 4)
        .background(accent.opacity(row.kind == .context ? 0 : 0.11))
    }
}
