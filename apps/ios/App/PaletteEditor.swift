import SwiftUI

extension PaletteCatalog {
    func editing(_ session: EditorSession) -> [PaletteCommand] {
        let note = session.note
        var commands = [
            PaletteCommand("inspector.title.properties", "info.circle", "menu.view",
                           keywords: ["command.view.toggleProperties", "command.note.changeType"]) {
                session.inspector = true
            },
            PaletteCommand(session.raw ? "editor.toolbar.rawReturn" : "editor.toolbar.rawOpen",
                           "chevron.left.forwardslash.chevron.right", "menu.edit",
                           keywords: ["command.view.toggleRaw"]) {
                session.toggleSource()
            },
            PaletteCommand("editor.toolbar.openNeighborhood", "point.3.connected.trianglepath.dotted",
                           "menu.view", keywords: ["command.view.toggleBacklinks"]) {
                model.showNeighborhood(note.path, split: !compact)
            },
            PaletteCommand("command.note.saveNote", "checkmark") { model.perform {} }
        ]
        if session.canToggleReading {
            commands.append(PaletteCommand(session.readingAction, session.readingSymbol, "menu.view") {
                session.toggleReading()
            })
        }
        commands += fileActions(session)
        if !note.invalidFrontmatter { commands += flags(note) }
        if let coordinator = session.tools.editor, coordinator.input?.isEditable == true {
            commands += writing(session, on: coordinator)
        }
        return commands
    }

    private func flags(_ note: Note) -> [PaletteCommand] {
        let status = model.pendingRows.state(of: note)
        return [
            PaletteCommand(status.favorite ? "command.note.removeFavorite" : "command.note.addFavorite", "star") {
                model.flag(note, "_favorite", enabled: !status.favorite)
            },
            PaletteCommand(status.organized ? "command.note.markUnorganized" : "command.note.markOrganized", "tray") {
                model.flag(note, "_organized", enabled: !status.organized)
            },
            PaletteCommand(status.archived ? "command.note.unarchiveNote" : "command.note.archiveNote", "archivebox") {
                model.flag(note, "_archived", enabled: !status.archived)
            }
        ]
    }

    private func fileActions(_ session: EditorSession) -> [PaletteCommand] {
        let note = session.note
        return [
            PaletteCommand("noteList.rename.title", "pencil", "menu.file") {
                model.fileAction = .rename(note.path, folder: false)
            },
            PaletteCommand("editor.filename.renameToTitle", "textformat", "menu.file") {
                model.renameToTitle(note)
            },
            PaletteCommand("command.note.moveToFolder", "folder", "menu.file") {
                model.fileAction = .move(note.path)
            },
            PaletteCommand("command.note.copyDeepLink", "link", "menu.file") { model.copyLink(note) },
            PaletteCommand("mobile.native.copyMarkdown", "clipboard-text", "menu.file") {
                model.copyMarkdown(session)
            },
            PaletteCommand("editor.toolbar.copyFilePath", "doc.on.doc", "menu.file") {
                UIPasteboard.general.string = note.path
            },
            PaletteCommand("mobile.native.showInFiles", "folder", "menu.file",
                           keywords: ["editor.toolbar.revealFile"]) {
                session.fileActions.reveal((note.path as NSString).deletingLastPathComponent, in: model)
            },
            PaletteCommand("command.note.exportPdf", "doc.richtext", "menu.file") {
                session.export = model.snapshotForExport(session, format: .pdf)
            },
            PaletteCommand("sharing.share.button", "square.and.arrow.up", "menu.file") {
                session.export = model.snapshotForExport(session, format: .markdown)
            },
            PaletteCommand("command.note.deleteNote", "trash", "menu.file") { session.deleting = true }
        ]
    }

    private func writing(
        _ session: EditorSession, on coordinator: NoteTextView.Coordinator
    ) -> [PaletteCommand] {
        let tools = session.tools
        var actions = [
            PaletteCommand("command.note.findInNote", "magnifyingglass", "menu.edit") { tools.find() },
            PaletteCommand("command.note.replaceInNote", "arrow.triangle.2.circlepath", "menu.edit") {
                tools.find(replace: true)
            },
            PaletteCommand("editor.toolbar.openTableOfContents", "list.bullet.indent", "menu.view") {
                tools.outline()
            }
        ]
        guard !session.reading else { return actions }
        actions += [
            PaletteCommand("command.note.pastePlainText", "doc.on.clipboard", "menu.edit") {
                coordinator.command(.clipboard)
            },
            PaletteCommand("editor.formatting.attachment", "paperclip", "menu.edit") {
                coordinator.command(.attachment)
            }
        ]
        if coordinator.input?.undoManager?.canUndo == true {
            actions.append(PaletteCommand("command.note.undo", "arrow.uturn.backward", "menu.edit") {
                coordinator.command(.undo)
            })
        }
        if coordinator.input?.undoManager?.canRedo == true {
            actions.append(PaletteCommand("command.note.redo", "arrow.uturn.forward", "menu.edit") {
                coordinator.command(.redo)
            })
        }
        guard !session.raw, let input = coordinator.input else { return actions }
        let selection = input.selectedRange
        let origin = MarkdownSourceInsertion.Origin(note: session.id, source: session.source)
        return actions + MarkdownAction.allCases.map { action in
            PaletteCommand(action.label, "textformat", "editor.formatting.toolbar") { [weak input] in
                guard action.createsSourceBlock else { return coordinator.command(.apply(action)) }
                // The palette dismisses before this command runs. Never target a replacement editor or selection.
                guard model.visibleEditor(compact: compact) === session, let input, coordinator.input === input,
                      input.selectedRange == selection else { return }
                coordinator.stageSource(action, in: input, palette: origin)
            }
        }
    }
}
