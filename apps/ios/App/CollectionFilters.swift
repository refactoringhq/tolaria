import SwiftUI

/// The inline query and order are temporary. Editing a saved definition or
/// changing the stored list fields still requires that editor's Save action.
struct CollectionFilters: View {
    @Environment(Workspace.self) private var model
    @State var query: String
    @State var byTitle: Bool
    let canSort: Bool
    let choose: (CollectionOptions.Action) -> Void

    var body: some View {
        Form {
            Section(tr("mobile.native.filter")) {
                TextField(tr("noteList.mobileSearchPlaceholder"), text: $query)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .accessibilityIdentifier("organize.query")
                    .onSubmit(apply)
            }
            if canSort {
                let key = model.scope == .favorites ? "mobile.native.favoriteOrder" : "noteList.sort.modified"
                Picker(tr("noteList.title.notes"), selection: $byTitle) {
                    Text(tr(key)).tag(false)
                    Text(tr("noteList.sort.title")).tag(true)
                }
                .pickerStyle(.inline)
                .labelsHidden()
            }
            if model.currentView?.editable == true || model.selectedType != nil {
                Section {
                    CollectionDefinitionLink(fields: false)
                }
            }
            Button(tr("mobile.native.searchReset")) {
                query = ""
                byTitle = false
            }
            .disabled(query.isEmpty && (!canSort || !byTitle))
        }
        .navigationTitle(tr("mobile.native.filtersSorting"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.done"), action: apply)
                    .accessibilityIdentifier("organize.apply")
            }
        }
    }

    private func apply() {
        choose(.filter(query.trimmingCharacters(in: .whitespacesAndNewlines), byTitle))
    }
}

struct CollectionFieldsLink: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Group {
            if model.currentView?.editable == true || model.selectedType != nil {
                CollectionDefinitionLink(fields: true)
            } else {
                NavigationLink {
                    if model.scope == .all || model.scope == .inbox {
                        PrimaryListDestination(scope: model.scope)
                    } else {
                        List {
                            primary(.inbox)
                            primary(.all)
                        }
                        .navigationTitle(tr("mobile.native.listFields"))
                    }
                } label: {
                    OptionLabel("mobile.native.listFields", "list-bullets")
                }
            }
        }
        .accessibilityIdentifier("organize.fields")
    }

    private func primary(_ scope: CollectionScope) -> some View {
        NavigationLink(scope.title) { PrimaryListDestination(scope: scope) }
    }
}

private struct CollectionDefinitionLink: View {
    @Environment(Workspace.self) private var model
    @State private var view: SavedView?
    @State private var type: TypeDraft?
    let fields: Bool

    var body: some View {
        Button {
            if let current = model.currentView, current.editable {
                view = current
            } else {
                type = model.selectedType?.draft
            }
        } label: {
            if fields {
                OptionLabel("mobile.native.listFields", "list-bullets", action: true)
            } else if let section = model.selectedType {
                Label(section.label, phosphor: "pencil-simple")
            } else {
                Label(tr("sidebar.action.editView"), phosphor: "sliders-horizontal")
            }
        }
        .sheet(item: $view) { SavedViewEditor(view: $0).workspaceSheet() }
        .sheet(item: $type) { TypeEditor(draft: $0).workspaceSheet() }
    }
}

struct CollectionSorting: View {
    @Environment(Workspace.self) private var model
    @Binding var sortByTitle: Bool
    @Binding var editingView: SavedView?

    var body: some View {
        if let current = model.currentView {
            if current.editable {
                Button(tr("sidebar.action.editView"), phosphor: "sliders-horizontal") { editingView = current }
            }
        } else if model.board == nil && (model.selectedType?.definition?.sort ?? "").isEmpty {
            let order = model.scope == .favorites ? "mobile.native.favoriteOrder" : "noteList.sort.modified"
            Picker(tr("noteList.title.notes"), selection: $sortByTitle) {
                Text(tr(order)).tag(false)
                Text(tr("noteList.sort.title")).tag(true)
            }
        }
    }
}
