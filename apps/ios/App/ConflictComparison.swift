import SwiftUI
import TolariaGit

/// Both transports compare one file at a time. Decisions belong to this
/// immutable review and are submitted together, never on a picker change.
struct ConflictComparison: View {
    struct File: Identifiable {
        let path: String
        let local: GitPreview
        let remote: GitPreview
        var id: String { path }

        init(_ file: GitConflictPreview) {
            path = file.path
            local = file.local
            remote = file.remote
        }

        init(_ file: LinkedConflictFile) {
            path = file.path
            local = Self.preview(file.local)
            remote = Self.preview(file.remote)
        }

        private static func preview(_ version: LinkedConflictVersion) -> GitPreview {
            switch version.kind {
            case "text": .text(version.text, truncated: version.truncated)
            case "deleted": .deleted
            default: .binary
            }
        }
    }

    enum Choice: String, CaseIterable {
        case local, remote, both

        var title: String {
            switch self {
            case .local: tr("mobile.sync.localVersion")
            case .remote: tr("mobile.sync.remoteVersion")
            case .both: tr("mobile.sync.keepBoth")
            }
        }

        var git: GitChoice {
            switch self {
            case .local: .local
            case .remote: .remote
            case .both: .both
            }
        }
    }

    let files: [File]
    var revision: GitReview?
    let apply: ([String: Choice]) -> Void
    @State private var choices: [String: Choice] = [:]
    @State private var selected = 0
    @State private var wide = false
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        if files.indices.contains(selected) {
            let file = files[selected]
            Section {
                if files.count > 1 { fileMenu(file) } else { Text(verbatim: file.path).font(.headline) }
                Versions(file: file, columns: wide && type <= .xxLarge)
                    .id(file.path)
                    .onGeometryChange(for: Bool.self) { $0.size.width >= 430 } action: { wide = $0 }
                Picker(tr("mobile.sync.review"), selection: $choices[file.path]) {
                    Text(verbatim: "—").tag(nil as Choice?)
                    ForEach(Choice.allCases, id: \.self) { choice in
                        Text(choice.title).tag(choice as Choice?)
                    }
                }
                .accessibilityIdentifier("conflict.choice")
            }
        }
        Section {
            Button(tr("mobile.sync.continue")) { apply(choices) }
                .disabled(files.isEmpty || files.contains { choices[$0.path] == nil })
        }
        .onChange(of: revision) {
            selected = 0
            choices.removeAll()
        }
    }

    @ViewBuilder private func fileMenu(_ file: File) -> some View {
        if type.isAccessibilitySize || files.count > 8 {
            NavigationLink {
                ConflictFileList(files: files, choices: choices, selected: $selected)
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: file.path).font(.headline)
                    position
                }
            }
            .accessibilityIdentifier("conflict.files")
        } else {
            menu(file)
        }
    }

    private var position: some View {
        Text(verbatim: tr("editor.find.matchCount")
            .replacingOccurrences(of: "{current}", with: (selected + 1).formatted())
            .replacingOccurrences(of: "{total}", with: files.count.formatted()))
            .font(.subheadline.monospacedDigit()).foregroundStyle(.secondary).fixedSize()
    }

    private func menu(_ file: File) -> some View {
        Menu {
            ForEach(files.indices, id: \.self) { index in
                let item = files[index]
                Button { selected = index } label: {
                    Text(verbatim: item.path)
                    if let choice = choices[item.path] { Text(choice.title) }
                    if selected == index { Image(systemName: "checkmark") }
                }
            }
        } label: {
            HStack {
                Text(verbatim: file.path).font(.headline).multilineTextAlignment(.leading)
                Spacer()
                position
                PhosphorMark("caret-down", size: 16)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("conflict.files")
    }
}

private struct ConflictFileList: View {
    @Environment(\.dismiss) private var dismiss
    let files: [ConflictComparison.File]
    let choices: [String: ConflictComparison.Choice]
    @Binding var selected: Int

    var body: some View {
        List(files.indices, id: \.self) { index in
            let path = files[index].path
            Button {
                selected = index
                dismiss()
            } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: path).foregroundStyle(.primary)
                        if let choice = choices[path] { Text(choice.title).font(.subheadline) }
                    }
                    Spacer()
                    if selected == index { Image(systemName: "checkmark") }
                }
            }
            .accessibilityAddTraits(selected == index ? .isSelected : [])
        }
        .navigationTitle(tr("status.sync.conflicts"))
    }
}

private struct Versions: View {
    let file: ConflictComparison.File
    let columns: Bool

    var body: some View {
        let layout = columns ? AnyLayout(HStackLayout(alignment: .top, spacing: 14))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
        layout {
            preview(file.local, key: "mobile.sync.localVersion")
            Divider()
            preview(file.remote, key: "mobile.sync.remoteVersion")
        }
        .padding(.vertical, 6)
    }

    private func preview(_ version: GitPreview, key: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(tr(key)).font(.headline)
            switch version {
            case .deleted: Text(tr("mobile.sync.deleted")).foregroundStyle(.secondary)
            case .binary: Text(tr("mobile.sync.binary")).foregroundStyle(.secondary)
            case .text(let body, let truncated):
                let text = Text(verbatim: body)
                    .font(.system(.footnote, design: .monospaced)).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                ViewThatFits(in: .vertical) {
                    text.fixedSize(horizontal: false, vertical: true)
                    ScrollView { text }
                }
                .frame(maxHeight: columns ? 240 : 154, alignment: .topLeading)
                if truncated { Text(tr("mobile.sync.previewTruncated")).font(.caption) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
