import SwiftUI
import TolariaGit

struct CommitCandidate: View {
    let vault: Vault
    let review: GitCommitReview
    let file: GitCommitReview.File
    let selected: Bool
    let toggle: () -> Void

    @Environment(\.colorScheme) private var scheme

    private var blue: Color { Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF") }

    private var status: String {
        switch file.kind {
        case .added: tr("mobile.git.pulseAdded")
        case .modified: tr("noteList.sort.modified")
        case .deleted: tr("mobile.sync.deleted")
        }
    }

    private var detail: String {
        let directory = (file.path as NSString).deletingLastPathComponent
        return directory.isEmpty ? status : directory + " · " + status
    }

    var body: some View {
        HStack(spacing: 0) {
            Button(action: toggle) {
                HStack(spacing: 12) {
                    PhosphorMark(selected ? "check-circle" : "circle", size: 23)
                        .foregroundStyle(selected ? blue : Color.secondary)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: (file.path as NSString).lastPathComponent)
                            .font(.custom("InterVariable-TextMedium", size: 15, relativeTo: .body))
                        Text(verbatim: detail).font(.footnote).foregroundStyle(.secondary)
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .padding(.leading, 14)
                .padding(.vertical, 10)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(selected ? .isSelected : [])
            .accessibilityIdentifier("git.commit.file." + file.path)

            NavigationLink {
                PulseReader(vault: vault) { client in
                    try await client.commitPreview(at: vault.root, review: review, file: file)
                } content: { preview in
                    GitPreviewList(path: file.path, kind: file.kind, preview: preview)
                }
                .navigationTitle(tr("mobile.native.preview"))
                .navigationBarTitleDisplayMode(.inline)
            } label: {
                PhosphorMark("eye", size: 19)
                    .frame(width: 46, height: 46)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(tr("mobile.native.preview"))
            .accessibilityHint(Text(verbatim: file.path))
            .accessibilityIdentifier("git.commit.preview." + file.path)
        }
    }
}
