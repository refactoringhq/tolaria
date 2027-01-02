import SwiftUI

struct QuickOpenHeader: View {
    let scopeTitle: String?
    let choices: [QuickOpenFilter]
    @Binding var scope: QuickOpenScope
    @Binding var filters: [QuickOpenToken]
    @Binding var showingFilters: Bool

    private var tokens: [QuickOpenToken] {
        filters + choices.map(QuickOpenToken.quick).filter { !filters.contains($0) }
    }

    var body: some View {
        VStack(spacing: 4) {
            Picker(tr("noteList.searchAction"), selection: $scope) {
                Text(tr("sidebar.nav.allNotes")).tag(QuickOpenScope.all)
                if let scopeTitle { Text(scopeTitle).tag(QuickOpenScope.collection) }
                Text(tr("sidebar.nav.archive")).tag(QuickOpenScope.archive)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("search.scope")
            .padding(.horizontal, 14)
            HStack(spacing: 0) {
                filterButton.padding(.leading, 7)
                ScrollViewReader { reader in
                    ScrollView(.horizontal) {
                        LazyHStack(spacing: 8) {
                            ForEach(tokens, id: \.self) { choice in
                                chip(choice, selected: filters.contains(choice)).id(choice)
                            }
                        }
                        .padding(.trailing, 14)
                    }
                    .scrollIndicators(.hidden)
                    .fixedSize(horizontal: false, vertical: true)
                    .onChange(of: filters) { _, selected in
                        if let choice = selected.last ?? tokens.first { reader.scrollTo(choice, anchor: .leading) }
                    }
                }
            }
        }
        .padding(.top, 2)
        .padding(.bottom, 2)
    }

    private var filterButton: some View {
        Button {
            showingFilters = true
        } label: {
            PhosphorMark("funnel", size: 21, filled: !filters.isEmpty)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr("viewDialog.filtersLabel"))
        .accessibilityIdentifier("search.filters")
    }

    private func chip(_ option: QuickOpenToken, selected: Bool) -> some View {
        Button {
            filters.toggle(option)
        } label: {
            HStack(spacing: 6) {
                option.icon
                Text(option.title).lineLimit(1).truncationMode(.middle).frame(maxWidth: 200)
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

extension QuickOpenToken {
    var identifier: String {
        switch self {
        case .quick(.type(let name)): "search.type." + name
        case .quick(.folder(let name)): "search.folder." + name
        case .quick(.favorite): "search.favorite"
        case .relationship(let mode): "search.relationship." + mode.rawValue
        case .content(let flag): "search.includes." + flag.rawValue
        case .property: "search.property"
        }
    }

    var title: String {
        switch self {
        case .quick(.type(let name)), .quick(.folder(let name)): name
        case .quick(.favorite): tr("mobile.swipe.favorite")
        case .relationship(.linked): tr("mobile.native.searchLinked")
        case .relationship(.unlinked): tr("mobile.native.searchUnlinked")
        case .relationship(.parent): tr("mobile.native.searchParent")
        case .content(.tasks): tr("mobile.native.searchTasks")
        case .content(.images): tr("mobile.native.searchImages")
        case .content(.links): tr("mobile.native.searchLinks")
        case .property(let property): property.label
        }
    }

    @ViewBuilder var icon: some View {
        switch self {
        case .quick(.type(let name)): TypeBadge(name: name)
        case .quick(.folder): PhosphorMark("folder", size: 17).foregroundStyle(.tint)
        case .quick(.favorite): PhosphorMark("star", size: 17).foregroundStyle(.orange)
        case .relationship(let mode): PhosphorMark(mode.symbol, size: 17).foregroundStyle(.tint)
        case .content(let flag): PhosphorMark(flag.symbol, size: 17).foregroundStyle(.tint)
        case .property: PhosphorMark("tag", size: 17).foregroundStyle(.tint)
        }
    }
}

private extension QuickOpenRelationship {
    var symbol: String {
        switch self {
        case .linked: "link"
        case .unlinked: "link-break"
        case .parent: "tree-structure"
        }
    }
}

private extension QuickOpenContent {
    var symbol: String {
        switch self {
        case .tasks: "check-circle"
        case .images: "image"
        case .links: "link-simple"
        }
    }
}

private extension QuickOpenProperty {
    var label: String {
        if value.isEmpty { return field + " " + tr("viewDialog.filter.operator.is_not_empty") }
        let operation = contains ? tr("viewDialog.filter.operator.contains") : tr("viewDialog.filter.operator.equals")
        return [field, operation, value].joined(separator: " ")
    }
}
