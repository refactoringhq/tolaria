import SwiftUI

/// The accessory uses the text view’s undo manager. This menu acts on the shared vault history.
struct NoteHistoryMenu: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    @Binding var showingVersions: Bool

    private var available: Bool {
        model.editor === editor && !model.busy && !model.syncing && !editor.suspended && !editor.hasConflict
    }

    private func perform(redo: Bool) {
        // A menu can be dismissed after a deep link has replaced the session.
        guard available, let latest = model.lastOperation else { return }
        guard redo ? latest.canRedo : latest.canUndo else { return }
        model.undo(redo: redo)
    }

    var body: some View {
        Button(tr("mobile.versions.title"), phosphor: "clock-counter-clockwise") {
            guard available, model.operations != nil else { return }
            showingVersions = true
            model.state.telemetry.capture(.editor(.versions))
        }
        .accessibilityIdentifier("note.versions")
        .disabled(!available || model.operations == nil)

        if let change = model.lastOperation, change.canUndo || change.canRedo {
            Menu(tr("menu.edit"), phosphor: "arrow-u-up-left") {
                Section(tr("menu.vault")) {
                    Button(tr("command.note.undo"), phosphor: "arrow-u-up-left") { perform(redo: false) }
                        .disabled(!change.canUndo)
                    Button(tr("command.note.redo"), phosphor: "arrow-u-up-right") { perform(redo: true) }
                        .disabled(!change.canRedo)
                }
            }
            .disabled(!available)
        }
    }
}

struct NoteTravelCommands: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if model.navigationTrail.canGoBack {
            Button(tr("command.navigation.goBack"), phosphor: "caret-left") { model.travel(backward: true) }
        }
        if model.navigationTrail.canGoForward {
            Button(tr("command.navigation.goForward"), phosphor: "caret-right") { model.travel(backward: false) }
        }
    }
}
