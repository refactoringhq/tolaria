import SwiftUI

struct QuickOpenCommands: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Button { model.presented = .commands } label: {
            HStack(spacing: 12) {
                PhosphorMark("command", size: 18).foregroundStyle(.tint)
                Text(tr("mobile.native.allCommands"))
                    .font(.custom("InterVariable-TextMedium", size: 15, relativeTo: .body))
                Spacer()
                PhosphorMark("caret-right", size: 14).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 20)
            .frame(minHeight: 46)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("search.commands")
    }
}

struct QuickOpenEmpty: View {
    @Environment(Workspace.self) private var model
    let query: String
    let header: QuickOpenHeader
    let restricted: Bool
    let loading: Bool

    var body: some View {
        ViewThatFits(in: .vertical) {
            content.fixedSize(horizontal: false, vertical: true)
            ScrollView { content }
        }
    }

    @ViewBuilder private var content: some View {
        if loading {
            ProgressView()
        } else if restricted {
            TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass",
                              description: Text(tr("mobile.native.tryOtherScope"))) {
                Button(tr("sidebar.nav.allNotes")) {
                    header.scope = .all
                    header.filters = []
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("search.broaden")
            }
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
        } else if !query.folded.isEmpty {
            let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
            let label = tr("noteList.quickOpenCreate").replacingOccurrences(of: "{title}", with: trimmed)
            TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass",
                              description: Text(verbatim: trimmed)) {
                Button {
                    model.create(title: trimmed)
                } label: {
                    HStack(spacing: 6) {
                        PhosphorMark("plus", size: 17).foregroundStyle(.white)
                        Text(label)
                    }
                }
                .buttonStyle(.borderedProminent)
            }
        }
    }
}
