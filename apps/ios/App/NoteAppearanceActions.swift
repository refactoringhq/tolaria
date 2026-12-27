import SwiftUI

struct NoteAppearanceActions: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession

    var body: some View {
        ForEach(model.appearanceActions(for: editor), id: \.self) { action in
            switch action {
            case .chooseIcon:
                Button(tr("command.note.setIcon"), systemImage: action.symbol) {
                    model.applyAppearance(action, to: editor)
                }
                .accessibilityIdentifier("note.icon.set")
            case .removeIcon:
                Button(tr("command.note.removeIcon"), systemImage: action.symbol) {
                    model.applyAppearance(action, to: editor)
                }
                .accessibilityIdentifier("note.icon.remove")
            case .width:
                widthChoice
            }
        }
    }

    private var widthChoice: some View {
        let selection = Binding(
            get: { editor.note.noteWidth },
            set: { model.setNoteWidth($0, in: editor) }
        )
        return Section(tr("editor.whiteboard.width")) {
            Picker(tr("editor.whiteboard.width"), selection: selection) {
                Text(tr("settings.noteWidth.default")).tag(NoteWidth?.none)
                Label(tr("settings.noteWidth.normal"), systemImage: NoteAppearanceAction.width(.normal).symbol)
                    .tag(NoteWidth?.some(.normal))
                Label(tr("settings.noteWidth.wide"), systemImage: NoteAppearanceAction.width(.wide).symbol)
                    .tag(NoteWidth?.some(.wide))
            }
            .pickerStyle(.inline)
        }
    }
}

enum NoteAppearanceAction: Hashable {
    case chooseIcon
    case removeIcon
    case width(NoteWidth)

    var symbol: String {
        switch self {
        case .chooseIcon: "face.smiling"
        case .removeIcon: "minus.circle"
        case .width(.normal): "arrow.right.and.line.vertical.and.arrow.left"
        case .width(.wide): "arrow.left.and.right"
        }
    }

    func command(handler: @escaping () -> Void) -> PaletteCommand {
        switch self {
        case .width(let width):
            let key = width == .wide ? "command.view.noteWidthWide" : "command.view.noteWidthNormal"
            return PaletteCommand(key, symbol, "menu.view", handler: handler)
        case .chooseIcon, .removeIcon:
            let key = self == .chooseIcon ? "command.note.setIcon" : "command.note.removeIcon"
            return PaletteCommand(key, symbol, keywords: ["editor.formatting.emoji"], handler: handler)
        }
    }
}

extension Workspace {
    func canEditAppearance(_ session: EditorSession) -> Bool {
        guard editor === session, !busy, !syncing, !session.suspended, !session.hasConflict else { return false }
        guard session.raw else { return true }
        let marked = session.tools.editor?.input?.markedTextRange != nil
        return session.note.allowsRawAppearanceEdit(session.source, marked: marked)
    }

    func appearanceActions(for session: EditorSession) -> [NoteAppearanceAction] {
        guard canEditAppearance(session) else { return [] }
        let note = session.note
        var actions = [NoteAppearanceAction]()
        if note.acceptsNoteIcon {
            actions.append(.chooseIcon)
            if note.noteIcon != nil { actions.append(.removeIcon) }
        }
        if note.acceptsNoteWidth {
            actions.append(.width(note.resolvedWidth(in: listPreferences).opposite))
        }
        return actions
    }

    func setNoteWidth(_ width: NoteWidth?, in session: EditorSession) {
        guard canEditAppearance(session), session.note.canSetWidth(width) else { return }
        do {
            try session.change("_width", to: width?.rawValue, kind: width == nil ? nil : .text)
            state.telemetry.capture(.noteWidth(width))
        } catch {
            failed = "inspector.empty.invalidProperties"
        }
    }

    func applyAppearance(_ action: NoteAppearanceAction, to editor: EditorSession) {
        guard appearanceActions(for: editor).contains(action) else { return }
        do {
            switch action {
            case .chooseIcon:
                editor.choosingIcon = true
            case .removeIcon:
                try editor.change("_icon", to: nil)
            case .width(let width):
                setNoteWidth(width, in: editor)
            }
        } catch {
            failed = "inspector.empty.invalidProperties"
        }
    }
}

extension PaletteCatalog {
    func noteAppearance(_ editor: EditorSession) -> [PaletteCommand] {
        model.appearanceActions(for: editor).map { action in
            action.command { model.applyAppearance(action, to: editor) }
        }
    }

    var defaultNoteWidthCommand: [PaletteCommand] {
        guard let vault = model.active, !model.busy, !model.syncing else { return [] }
        let width = (model.listPreferences.defaultNoteWidth ?? .normal).opposite
        let key = width == .wide ? "command.view.defaultNoteWidthWide" : "command.view.defaultNoteWidthNormal"
        return [PaletteCommand(key, NoteAppearanceAction.width(width).symbol, "menu.view") {
            model.saveDefaultNoteWidth(width, in: vault)
        }]
    }
}

struct DefaultNoteWidthPicker: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let vault = model.active {
            let mode = Binding(
                get: { model.listPreferences.defaultNoteWidth ?? .normal },
                set: { model.saveDefaultNoteWidth($0, in: vault) }
            )
            Section {
                Picker(tr("settings.noteWidth.default"), selection: mode) {
                    Text(tr("settings.noteWidth.normal")).tag(NoteWidth.normal)
                    Text(tr("settings.noteWidth.wide")).tag(NoteWidth.wide)
                }
                .disabled(model.busy || model.syncing)
                .accessibilityIdentifier("settings.noteWidth.default")
                if model.failed == "mobile.settings.saveFailed" {
                    Text(tr("mobile.settings.saveFailed")).foregroundStyle(.red)
                }
            } footer: {
                Text(tr("settings.noteWidth.defaultDescription"))
            }
        }
    }
}
