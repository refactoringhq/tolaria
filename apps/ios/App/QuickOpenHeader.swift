import SwiftUI

struct QuickOpenHeader: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var textSize
    let scopeTitle: String?
    let choices: [QuickOpenFilter]
    @Binding var scope: QuickOpenScope
    @Binding var filters: [QuickOpenToken]
    @Binding var showingFilters: Bool

    private var blue: Color { Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF") }

    private var tokens: [QuickOpenToken] {
        filters + choices.map(QuickOpenToken.quick).filter { !filters.contains($0) }
    }

    var body: some View {
        let options = tokens
        VStack(spacing: 4) {
            Picker(tr("noteList.searchAction"), selection: $scope) {
                Text(tr("sidebar.nav.allNotes")).tag(QuickOpenScope.all)
                if let scopeTitle { Text(scopeTitle).tag(QuickOpenScope.collection) }
                Text(tr("sidebar.nav.archive")).tag(QuickOpenScope.archive)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("search.scope")
            ViewThatFits(in: .horizontal) {
                if options.count <= 5 && !textSize.isAccessibilitySize {
                    row(options, labelFilters: true, labelLinks: true)
                    row(options, labelFilters: true, labelLinks: false)
                }
                HStack(spacing: 6) {
                    filterButton(labeled: !textSize.isAccessibilitySize).layoutPriority(1)
                    if options.isEmpty {
                        Spacer(minLength: 0)
                    } else {
                        suggestions(options)
                    }
                    relationships(labeled: false)
                }
            }
            .font(.custom("InterVariable-TextMedium", size: 14, relativeTo: .subheadline))
            .tint(blue)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 2)
    }

    /// Keep a short set of facets whole. Compact the labels only as needed
    /// before falling back to scrolling for larger vaults or larger type.
    private func row(_ tokens: [QuickOpenToken], labelFilters: Bool, labelLinks: Bool) -> some View {
        HStack(spacing: 5) {
            filterButton(labeled: labelFilters)
            ForEach(tokens, id: \.self) { token in
                chip(token, selected: filters.contains(token), compact: false)
            }
            Spacer(minLength: 0)
            relationships(labeled: labelLinks)
        }
    }

    private func suggestions(_ tokens: [QuickOpenToken]) -> some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                LazyHStack(spacing: 6) {
                    ForEach(tokens, id: \.self) { choice in
                        chip(choice, selected: filters.contains(choice), compact: true).id(choice)
                    }
                }
            }
            .scrollIndicators(.hidden)
            .fixedSize(horizontal: false, vertical: true)
            .onChange(of: filters) { _, selected in
                if let choice = selected.last ?? tokens.first { reader.scrollTo(choice, anchor: .leading) }
            }
        }
    }

    private func filterButton(labeled: Bool) -> some View {
        Button {
            showingFilters = true
        } label: {
            HStack(spacing: 5) {
                PhosphorMark("funnel", size: 17, filled: !filters.isEmpty)
                if labeled {
                    Text(tr("viewDialog.filtersLabel"))
                        .lineLimit(1)
                        .fixedSize(horizontal: true, vertical: false)
                }
            }
            .foregroundStyle(blue)
            .padding(.horizontal, 7)
            .frame(minHeight: 34)
            .background(blue.opacity(filters.isEmpty ? 0.08 : 0.16), in: Capsule())
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .fixedSize(horizontal: true, vertical: false)
        .accessibilityLabel(tr("viewDialog.filtersLabel"))
        .accessibilityValue(filters.isEmpty ? "" : filters.count.formatted())
        .accessibilityIdentifier("search.filters")
    }

    private func relationships(labeled: Bool) -> some View {
        let title = tr("mobile.native.searchRelationships")
        let current = filters.searchRelationship
        return Menu {
            Picker(title, selection: $filters.searchRelationship) {
                Text(tr("noteList.filter.all")).tag(QuickOpenRelationship?.none)
                ForEach(QuickOpenRelationship.allCases, id: \.self) { mode in
                    Label(QuickOpenToken.relationship(mode).title, phosphor: mode.symbol)
                        .tag(QuickOpenRelationship?.some(mode))
                }
            }
        } label: {
            HStack(spacing: 4) {
                PhosphorMark(current?.symbol ?? "link", size: 17)
                if labeled {
                    Text(title).lineLimit(1).fixedSize(horizontal: true, vertical: false)
                }
                PhosphorMark("caret-down", size: 12)
            }
            .foregroundStyle(blue)
            .padding(.horizontal, 3)
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(Rectangle())
        }
        .fixedSize(horizontal: true, vertical: false)
        .accessibilityLabel(title)
        .accessibilityValue(current.map { QuickOpenToken.relationship($0).title } ?? tr("noteList.filter.all"))
        .accessibilityIdentifier("search.relationships")
        .help(title)
    }

    private func chip(_ option: QuickOpenToken, selected: Bool, compact: Bool) -> some View {
        Button {
            filters.toggle(option)
        } label: {
            HStack(spacing: 5) {
                option.icon
                chipLabel(option.title, compact: compact)
                if selected { PhosphorMark("x", size: 13) }
            }
            .foregroundStyle(selected ? blue : Color.primary)
            .padding(.horizontal, 7)
            .frame(minHeight: 34)
            .background(selected ? blue.opacity(0.13) : Color(uiColor: .tertiarySystemFill), in: Capsule())
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(option.title)
        .accessibilityIdentifier(option.identifier)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    @ViewBuilder private func chipLabel(_ title: String, compact: Bool) -> some View {
        if compact {
            Text(title).lineLimit(1).truncationMode(.middle).frame(maxWidth: 200)
        } else {
            Text(title).lineLimit(1).fixedSize(horizontal: true, vertical: false)
        }
    }
}

extension Array where Element == QuickOpenToken {
    /// Scope and property constraints survive changing the relationship picker.
    var searchRelationship: QuickOpenRelationship? {
        get {
            for case .relationship(let mode) in self { return mode }
            return nil
        }
        set {
            guard newValue != searchRelationship else { return }
            if let newValue {
                toggle(.relationship(newValue))
            } else if let current = searchRelationship {
                toggle(.relationship(current))
            }
        }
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
