import SwiftUI

struct PaletteCommand {
    let title: String
    let icon: String
    let group: String
    let entry: PaletteEntry
    let action: Action

    enum Action {
        case run(() -> Void)
        case columns(PaletteColumns)
        case deleteFolder(String)
    }

    init(deletingFolder path: String) {
        self.init(tr("command.navigation.deleteFolder"), "trash", "menu.file",
                  keywords: [], action: .deleteFolder(path))
    }

    init(_ target: PaletteColumns) {
        self.init(target.title(tr), "slider.horizontal.3", "menu.view",
                  keywords: target.keywords(tr), action: .columns(target))
    }

    init(
        _ title: String, _ symbol: String, _ group: String = "menu.note",
        keywords: [String] = [], handler: @escaping () -> Void
    ) {
        self.init(tr(title), symbol, group, keywords: keywords.map(tr), action: .run(handler))
    }

    private init(_ title: String, _ symbol: String, _ group: String, keywords: [String], action: Action) {
        self.title = title
        icon = symbol
        self.group = tr(group)
        entry = PaletteEntry(self.title, group: self.group, keywords: keywords)
        self.action = action
    }
}

@MainActor
struct PaletteCatalog {
    let model: Workspace
    let compact: Bool

    func matching(_ query: String) -> [PaletteCommand] {
        var items = navigation + appearance + defaultNoteWidthCommand + fileCommands + scoped
        if model.active != nil, let target = PaletteColumns(
            scope: model.scope, type: model.selectedType, view: model.currentView
        ) {
            items.append(PaletteCommand(target))
        }
        if let editor = model.visibleEditor(compact: compact) {
            items += editing(editor) + noteAppearance(editor)
        }
        if model.lastOperation?.canUndo == true && !items.contains(where: { $0.title == tr("command.note.undo") }) {
            items.append(PaletteCommand("command.note.undo", "arrow.uturn.backward") { model.undo() })
        }
        if model.lastOperation?.canRedo == true && !items.contains(where: { $0.title == tr("command.note.redo") }) {
            items.append(PaletteCommand("command.note.redo", "arrow.uturn.forward") { model.undo(redo: true) })
        }
        return PaletteEntry.ranked(items.map(\.entry), for: query).map { items[$0] }
    }

    private var navigation: [PaletteCommand] {
        var result = [
            PaletteCommand("command.note.newNote", "square.and.pencil") { model.create() },
            PaletteCommand("command.note.newType", "tag") { model.presented = .newType },
            PaletteCommand("menu.file.quickOpen", "magnifyingglass", "menu.file",
                           keywords: ["command.navigation.searchNotes"]) { model.presented = .search },
            PaletteCommand("menu.edit.findInVault", "doc.text.magnifyingglass", "menu.edit") {
                model.presented = .search
            },
            PaletteCommand("command.navigation.goInbox", "tray", "menu.view") { model.show(.inbox) },
            PaletteCommand("command.navigation.goAllNotes", "doc.on.doc", "menu.view") { model.show(.all) },
            PaletteCommand(CollectionScope.favorites.title, "star", "menu.view") { model.show(.favorites) },
            PaletteCommand("command.navigation.goArchived", "archivebox", "menu.view") { model.show(.archive) }
        ]
        if model.navigationTrail.canGoBack {
            result.append(PaletteCommand("command.navigation.goBack", "chevron.left", "menu.view") {
                model.travel(backward: true)
            })
        }
        if model.navigationTrail.canGoForward {
            result.append(PaletteCommand("command.navigation.goForward", "chevron.right", "menu.view") {
                model.travel(backward: false)
            })
        }
        for type in model.shownTypes {
            let create = tr("command.note.newTypedNote").replacingOccurrences(of: "{type}", with: type)
            let show = tr("command.navigation.listType").replacingOccurrences(of: "{type}", with: type)
            if create != tr("command.note.newNote") && create != tr("command.note.newType") {
                result.append(PaletteCommand(create, "plus") { model.create(type: type) })
            }
            result.append(PaletteCommand(show, "tag", "menu.view") { model.show(.type(type)) })
        }
        return result
    }

    private var appearance: [PaletteCommand] {
        var options = [
            PaletteCommand("command.view.editorNoteList", "sidebar.left", "menu.view") {
                model.chooseLayout(.notes, compact: compact)
            },
            PaletteCommand("command.view.fullLayout", "rectangle.split.3x1", "menu.view") {
                model.chooseLayout(.library, compact: compact)
            }
        ]
        if model.editor != nil {
            options.append(PaletteCommand("command.view.editorOnly", "rectangle", "menu.view") {
                model.chooseLayout(.editor, compact: compact)
            })
        }
        return options
    }

    private var fileCommands: [PaletteCommand] {
        var list = [
            PaletteCommand("settings.title", "gearshape", "menu.vault") { model.presented = .settings },
            PaletteCommand("status.vault.manageWorkspaces", "folder", "menu.vault",
                           keywords: ["command.settings.openVault"]) { model.presented = .vaults },
            PaletteCommand("command.settings.createEmptyVault", "plus.rectangle", "menu.vault") {
                model.presented = .create
            },
            PaletteCommand("sidebar.action.createFolder", "folder.badge.plus", "menu.file") {
                model.fileAction = .createFolder(model.currentFolder)
            },
            PaletteCommand("command.settings.reloadVault", "arrow.clockwise", "menu.vault") {
                model.perform { try await model.reload() }
            }
        ]
        if model.remoteVault {
            list.append(PaletteCommand("status.sync.now", "icloud", "menu.vault") { model.synchronize() })
        }
        return list
    }

    private var scoped: [PaletteCommand] {
        switch model.scope {
        case .type: return [archiveFilter]
        case .folder(let name):
            return [
                archiveFilter,
                PaletteCommand("command.note.newNoteInCurrentFolder", "doc.badge.plus") { model.create() },
                PaletteCommand("command.navigation.renameFolder", "pencil", "menu.file") {
                    model.fileAction = .rename(name, folder: true)
                },
                PaletteCommand(deletingFolder: name),
                PaletteCommand("sidebar.action.copyFolderPathMenu", "doc.on.doc", "menu.file") {
                    UIPasteboard.general.string = name
                }
            ]
        case .view: return ordering
        default: return []
        }
    }

    private var archiveFilter: PaletteCommand {
        let key = model.showArchived ? "command.navigation.showOpenNotes" : "command.navigation.showArchivedNotes"
        return PaletteCommand(key, "archivebox", "menu.view") {
            model.show(model.scope, archived: !model.showArchived)
        }
    }

    private var ordering: [PaletteCommand] {
        guard let view = model.currentView else { return [] }
        return [-1, 1].compactMap { offset in
            let views = model.savedViews.filter(\.editable)
            guard let index = views.firstIndex(where: { $0.id == view.id }),
                  views.indices.contains(index + offset) else { return nil }
            let key = offset < 0 ? "command.view.moveNamedViewUp" : "command.view.moveNamedViewDown"
            let title = tr(key).replacingOccurrences(of: "{name}", with: view.name)
            return PaletteCommand(title, offset < 0 ? "arrow.up" : "arrow.down", "menu.view") {
                model.editViews(make: { try .move(view, offset: offset, in: views) })
            }
        }
    }
}
