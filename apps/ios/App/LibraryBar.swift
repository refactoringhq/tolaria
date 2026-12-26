import SwiftUI

struct LibraryBar: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @FocusState private var focused: Bool
    @Binding var filtering: Bool
    @Binding var query: String

    var body: some View {
        HStack(spacing: 12) {
            if filtering {
                filter
            } else {
                search
                compose
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 8)
        .background {
            LinearGradient(colors: [.clear, Color(uiColor: .systemBackground).opacity(0.94)],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea(edges: .bottom)
                .allowsHitTesting(false)
        }
        .animation(reduced ? nil : .snappy(duration: 0.24), value: filtering)
    }

    private var search: some View {
        Button { model.presented = .search } label: {
            HStack(spacing: 9) {
                PhosphorMark("magnifying-glass")
                Text(tr("noteList.mobileSearchPlaceholder")).lineLimit(1)
            }
            .foregroundStyle(.secondary)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .librarySurface()
        .accessibilityIdentifier("library.search")
    }

    private var compose: some View {
        Button { model.create() } label: {
            PhosphorMark("note-pencil", size: 25)
                .foregroundStyle(.white)
                .frame(width: 54, height: 54)
                .contentShape(Circle())
                .motionProbe(.compose)
        }
        .buttonStyle(.plain)
        .librarySurface(accent: true)
        .accessibilityLabel(tr("command.note.newNote"))
        .accessibilityIdentifier("library.compose")
    }

    @ViewBuilder private var filter: some View {
        HStack(spacing: 8) {
            PhosphorMark("funnel").foregroundStyle(.secondary)
            TextField(tr("mobile.native.filter"), text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.done)
                .focused($focused)
                .onAppear { focused = true }
                .accessibilityIdentifier("library.filterField")
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 52)
        .librarySurface()
        Button(tr("common.cancel")) {
            query = ""
            filtering = false
        }
        .frame(minHeight: 44)
        .accessibilityIdentifier("library.clearFilter")
    }
}

private extension View {
    @ViewBuilder func librarySurface(accent: Bool = false) -> some View {
        if #available(iOS 26, *) {
            glassEffect(accent ? .regular.tint(.accentColor).interactive() : .regular.interactive(), in: .capsule)
        } else {
            background {
                Capsule()
                    .fill(accent ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.regularMaterial))
                    .overlay { Capsule().strokeBorder(.quaternary, lineWidth: 0.5) }
                    .shadow(color: .black.opacity(0.11), radius: 8, y: 4)
            }
        }
    }
}
