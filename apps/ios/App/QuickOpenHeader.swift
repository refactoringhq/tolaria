import SwiftUI

struct QuickOpenHeader: View {
    let scopeTitle: String?
    let choices: [QuickOpenFilter]
    @Binding var local: Bool
    @Binding var filters: [QuickOpenFilter]

    var body: some View {
        VStack(spacing: 4) {
            if let scopeTitle {
                Picker(tr("noteList.searchAction"), selection: $local) {
                    Text(scopeTitle).tag(true)
                    Text(tr("sidebar.nav.allNotes")).tag(false)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("search.scope")
                .padding(.horizontal, 18)
            }
            if !choices.isEmpty {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 8) {
                        ForEach(choices, id: \.self) { choice in
                            chip(choice, selected: filters.contains(choice))
                        }
                    }
                    .padding(.horizontal, 18)
                }
                .scrollIndicators(.hidden)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.top, 12)
        .padding(.bottom, 4)
        .background(.bar)
    }

    private func chip(_ option: QuickOpenFilter, selected: Bool) -> some View {
        Button {
            if selected { filters.removeAll { $0 == option } } else { filters.append(option) }
        } label: {
            HStack(spacing: 6) {
                option.icon
                Text(option.title).lineLimit(1).truncationMode(.middle)
                if selected { PhosphorMark("x", size: 13) }
            }
            .font(.subheadline.weight(.medium))
            .foregroundStyle(selected ? Color.accentColor : Color.primary)
            .padding(.horizontal, 12)
            .frame(minHeight: 34)
            .background(selected ? Color.accentColor.opacity(0.13) : Color(uiColor: .tertiarySystemFill), in: Capsule())
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(option.title)
        .accessibilityIdentifier(option.identifier)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private extension QuickOpenFilter {
    var identifier: String {
        switch self {
        case .type(let name): "search.type." + name
        case .folder(let name): "search.folder." + name
        case .favorite: "search.favorite"
        }
    }

    var title: String {
        switch self {
        case .type(let name), .folder(let name): name
        case .favorite: tr("mobile.swipe.favorite")
        }
    }

    @ViewBuilder var icon: some View {
        switch self {
        case .type(let name): TypeBadge(name: name)
        case .folder: PhosphorMark("folder", size: 17).foregroundStyle(.tint)
        case .favorite: PhosphorMark("star", size: 17).foregroundStyle(.orange)
        }
    }
}
