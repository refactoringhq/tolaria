import SwiftUI

struct ShortcutSettingsLink: View {
    var body: some View {
        NavigationLink { SupportShortcuts() } label: {
            SettingsLabel(tr("mobile.native.keyboardShortcuts"), "keyboard", .gray)
        }
        .accessibilityIdentifier("settings.shortcuts")
    }
}

private struct SupportShortcuts: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        List {
            Section(tr("command.group.navigation")) {
                shortcut("menu.file.quickOpen", "⌘ O  /  ⌘ P")
                    .accessibilityIdentifier("shortcut.quickOpen")
                shortcut("menu.edit.findInVault", "⇧ ⌘ F")
                shortcut("menu.view.commandPalette", "⌘ K")
                shortcut("command.note.newNote", "⌘ N")
                shortcut("sidebar.action.createFolder", "⇧ ⌘ N")
                shortcut("settings.title", "⌘ ,")
                shortcut("update.dismiss", "Esc")
            }
            Section(tr("menu.edit")) {
                shortcut("inspector.title.properties", "⇧ ⌘ I")
                    .accessibilityIdentifier("shortcut.properties")
                shortcut("command.note.findInNote", "⌘ F")
                    .accessibilityIdentifier("shortcut.find")
                shortcut("command.note.replaceInNote", "⌥ ⌘ F")
                shortcut("editor.formatting.bold", "⌘ B")
                shortcut("editor.formatting.italic", "⌘ I")
                shortcut("command.note.undo", "⌘ Z")
                shortcut("command.note.redo", "⇧ ⌘ Z")
                shortcut("command.note.saveNote", "⌘ S")
                shortcut("editor.raw.label", "⌘ \\")
            }
            Section(tr("menu.view")) {
                shortcut(model.splitEditor ? "command.view.editorOnly" : "mobile.native.editor", "⌘ 1")
                shortcut(model.splitEditor ? "command.view.editorNoteList" : "mobile.native.noteList", "⌘ 2")
                shortcut(model.splitEditor ? "command.view.fullLayout" : "mobile.native.browse", "⌘ 3")
            }
        }
        .navigationTitle(tr("mobile.native.keyboardShortcuts"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func shortcut(_ key: String, _ symbols: String) -> some View {
        LabeledContent {
            Text(verbatim: symbols)
                .font(.system(.subheadline, design: .rounded).weight(.medium))
                .foregroundStyle(.primary)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 6))
                .environment(\.layoutDirection, .leftToRight)
        } label: {
            Text(tr(key))
        }
        .accessibilityElement(children: .combine)
    }
}
