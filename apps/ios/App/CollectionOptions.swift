import SwiftUI

struct CollectionPanel {
    enum Page: String, Identifiable {
        case fields, organize
        var id: String { rawValue }
    }

    var page: Page?
    var choice: CollectionOptions.Choice?
    var active: Bool { page != nil || choice != nil }
}

struct CollectionPresentation: ViewModifier {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    @Binding var panel: CollectionPanel
    @Binding var query: String
    @Binding var searching: Bool
    @Binding var sortByTitle: Bool
    @Binding var editMode: EditMode
    let title: String
    let canSelect: Bool
    let canSort: Bool

    func body(content: Content) -> some View {
        content.sheet(item: $panel.page, onDismiss: runChoice) { page in
            switch page {
            case .fields:
                PrimaryListSettings(scope: model.scope).workspaceSheet()
            case .organize:
                CollectionOptions(title: title, canSelect: canSelect, query: query, byTitle: sortByTitle,
                                  canSort: canSort) { panel.choice = $0 }
                    .workspaceSheet()
                    .collectionSizing()
            }
        }
    }

    private func runChoice() {
        defer { panel.choice = nil }
        guard let choice = panel.choice, choice.vault == model.active?.id, choice.collection == model.collectionChoice,
              model.presented == nil, model.fileAction == nil else { return }
        apply(choice.action)
    }

    private func select() {
        guard canSelect, model.canOrganizeSelection else { return }
        withAnimation(reducedMotion ? nil : .snappy) { editMode = .active }
    }

    private func filter(_ text: String, byTitle: Bool) {
        query = text
        searching = !text.isEmpty
        if canSort { sortByTitle = byTitle }
    }

    private func apply(_ action: CollectionOptions.Action) {
        switch action {
        case .select: select()
        case .filter(let text, let byTitle): filter(text, byTitle: byTitle)
        case .create(let name): model.create(type: name, in: model.currentFolder)
        case .folder(let file): model.fileAction = file
        case .show(let destination): model.show(destination)
        }
    }
}

struct CollectionOptions: View {
    /// Hand off navigation only after the organizer sheet has actually dismissed.
    struct Choice {
        let vault: String
        let collection: UUID
        let action: Action
    }

    enum Action {
        case select
        case filter(String, Bool)
        case create(String)
        case folder(FileAction)
        case show(CollectionScope)
    }

    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let title: String
    let canSelect: Bool
    let query: String
    let byTitle: Bool
    let canSort: Bool
    let choose: (Choice) -> Void

    private func finish(_ action: Action) {
        guard let vault = model.active?.id else { return }
        choose(Choice(vault: vault, collection: model.collectionChoice, action: action))
        dismiss()
    }

    var body: some View {
        NavigationStack {
            List {
                current
                browse
                workspace
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(Color(uiColor: .systemGroupedBackground))
            .listSectionSpacing(12)
            .environment(\.defaultMinListRowHeight, 49)
            .navigationTitle(tr("mobile.swipe.organize"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("window.close"), phosphor: "x") { dismiss() }
                        .labelStyle(.iconOnly)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("common.done")) { dismiss() }
                }
            }
        }
        .presentationBackground(Color(uiColor: .systemGroupedBackground))
    }

    private var current: some View {
        Section {
            Button { finish(.select) } label: {
                OptionLabel("mobile.native.selectNotes", "list-checks", action: true)
            }
            .accessibilityIdentifier("organize.select")
            .disabled(!canSelect || !model.canOrganizeSelection || model.listRows.isEmpty)
            NavigationLink {
                CollectionFilters(query: query, byTitle: byTitle, canSort: canSort, choose: finish)
            } label: {
                OptionLabel("mobile.native.filtersSorting", "sliders-horizontal")
            }
            .accessibilityIdentifier("organize.filters")
            CollectionFieldsLink()
            NavigationLink {
                CollectionTypes(create: true, choose: finish)
            } label: {
                OptionLabel("mobile.native.fromTemplate", "note-pencil")
            }
            .accessibilityIdentifier("organize.templates")
        } header: {
            OptionHeading(title: title)
        }
        .listRowSeparator(.hidden)
    }

    private var browse: some View {
        Section {
            NavigationLink {
                CollectionFolders(choose: finish)
            } label: {
                OptionLabel("sidebar.group.folders", "folder")
            }
            .accessibilityIdentifier("organize.folders")
            NavigationLink {
                CollectionViews()
            } label: {
                OptionLabel("mobile.native.savedViews", "bookmark")
            }
            .accessibilityIdentifier("organize.views")
            NavigationLink {
                CollectionTypes(create: false, choose: finish)
            } label: {
                OptionLabel("mobile.native.noteTypes", "tag")
            }
            .accessibilityIdentifier("organize.types")
            NavigationLink {
                CollectionFavorites()
            } label: {
                OptionLabel("mobile.native.reorderFavorites", "star")
            }
            .accessibilityIdentifier("organize.favorites")
        } header: {
            OptionHeading(title: tr("mobile.native.browse"))
        }
        .listRowSeparator(.hidden)
    }

    private var workspace: some View {
        Section {
            NavigationLink {
                CollectionEditHistory { dismiss() }
            } label: {
                OptionLabel("mobile.native.editHistory", "clock-counter-clockwise")
            }
            .accessibilityIdentifier("organize.history")
            NavigationLink {
                BaseListSettings(choose: finish)
            } label: {
                OptionLabel("mobile.native.obsidianBases", "table")
            }
            .accessibilityIdentifier("organize.bases")
        } header: {
            OptionHeading(title: model.active?.label ?? "")
        }
        .listRowSeparator(.hidden)
    }
}

struct OptionLabel: View {
    let title: String
    let icon: String
    let action: Bool

    init(_ key: String, _ icon: String, action: Bool = false) {
        title = sidebarHeading(key)
        self.icon = icon
        self.action = action
    }

    var body: some View {
        HStack(spacing: 12) {
            PhosphorMark(icon, size: 20)
            Text(title).font(.custom("InterVariable-Text", size: 15, relativeTo: .body))
            if action {
                Spacer()
                PhosphorMark("caret-right", size: 15).foregroundStyle(.tertiary)
            }
        }
        .foregroundStyle(.primary)
        .contentShape(Rectangle())
    }
}

struct OptionHeading: View {
    let title: String

    var body: some View {
        Text(verbatim: title)
            .font(.custom("InterVariable-TextSemiBold", size: 14, relativeTo: .subheadline))
            .foregroundStyle(.secondary)
            .textCase(nil)
    }
}

private extension View {
    func collectionSizing() -> some View { modifier(CollectionSheetSize()) }
}

private struct CollectionSheetSize: ViewModifier {
    @Environment(\.dynamicTypeSize) private var type

    func body(content: Content) -> some View {
        if #available(iOS 18, *), UIDevice.current.userInterfaceIdiom == .pad {
            content.presentationSizing(OrganizerSize(expanded: type > .large))
        } else {
            content.presentationDetents(type.isAccessibilitySize ? [.large] : [.fraction(0.88), .large])
        }
    }
}

@available(iOS 18, *)
private struct OrganizerSize: PresentationSizing {
    let expanded: Bool

    func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
        let page = PagePresentationSizing.page.proposedSize(for: root, context: context)
        if expanded { return page }
        return ProposedViewSize(width: min(page.width ?? 520, 520), height: min(page.height ?? 696, 696))
    }
}
