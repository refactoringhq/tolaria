import SwiftUI
import UniformTypeIdentifiers

struct NoteScreen: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openURL) private var openURL
    @Environment(\.layoutDirection) private var direction
    @Environment(\.horizontalSizeClass) private var width
    @Bindable var editor: EditorSession
    private var tools: NoteEditorTools { editor.tools }
    @State private var columnWidth: CGFloat = 0

    private var expanded: Bool {
        width == .regular && columnWidth >= (editor.focused ? 690 : 630)
    }
    // Toolbar content outlives its dismissal transition. Its binding must remain readable.
    @State private var filename = NoteFilename("", occupied: [])
    @State private var renaming = false
    @State private var attaching = false
    @State private var insertion: AttachmentInsertion?
    private var files: NativeFileActions { editor.fileActions }

    var body: some View {
        VStack(spacing: 0) {
            editorHeader
            if !editor.raw && editor.note.displaysAsSheet {
                SpreadsheetFallback(editor: editor)
            } else {
                GeometryReader { proxy in
                    let layout = measure(proxy.size.width)
                    editorContent(inset: layout.inset)
                        .frame(width: layout.column, height: proxy.size.height)
                        .frame(maxWidth: .infinity)
                        .transaction { $0.animation = nil }
                }
            }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { columnWidth = $0 }
        .simultaneousGesture(inspectorSwipe)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(renaming)
        .toolbar {
            if renaming {
                FilenameToolbar(draft: $filename) { renaming = false }
            } else {
                actions
            }
        }
        .defersVaultChange(while: renaming || attaching || editor.deleting || editor.choosingIcon)
        .modifier(PropertyPresentation(editor: editor))
        .fileImporter(isPresented: $attaching, allowedContentTypes: [.item]) { result in
            if case .success(let url) = result { importFile(url) }
        }
        .sheet(isPresented: $editor.choosingIcon) { NoteIconSheet(editor: editor) }
        .sheet(item: $editor.export) { NoteExportPreview(export: $0) }
        .nativeFileActions(files)
        .confirmationDialog(tr("command.note.deleteNote"), isPresented: $editor.deleting) {
            Button(tr("command.note.deleteNote"), role: .destructive) { model.remove(editor.note) }
        } message: { Text(editor.note.title) }
    }

    private var inspectorSwipe: some Gesture {
        DragGesture(minimumDistance: 20).onEnded { drag in
            guard !editor.inspector, !renaming else { return }
            if width == .regular && UIDevice.current.userInterfaceIdiom == .pad {
                let edge = PanelGesture(start: drag.startLocation.x, width: columnWidth, rtl: direction == .rightToLeft)
                if let stage = edge.stage(from: TabletLayout.Stage(model.columns),
                                          horizontal: drag.translation.width, vertical: drag.translation.height) {
                    model.chooseLayout(stage, compact: false)
                    return
                }
            }
            let swipe = InspectorSwipe(start: drag.startLocation.x, width: columnWidth, rtl: direction == .rightToLeft)
            guard swipe.opens(horizontal: drag.translation.width, vertical: drag.translation.height) else { return }
            editor.focused = false
            editor.inspector = true
        }
    }

    @ViewBuilder private var editorHeader: some View {
        if renaming, let error = filename.status.errorKey {
            Text(tr(error)).font(.footnote).foregroundStyle(.red).padding(.horizontal)
        }
        if editor.failed {
            DraftFailureBar(editor: editor)
        }
        if editor.raw && editor.note.invalidFrontmatter {
            Label(tr("inspector.empty.invalidProperties"), systemImage: "exclamationmark.triangle")
                .font(.footnote.weight(.medium))
                .foregroundStyle(.orange)
                .accessibilityIdentifier("source.propertyWarning")
        }
        if !editor.focused && !editor.raw { context }
    }

    private var title: String {
        (editor.note.path as NSString).lastPathComponent
    }

    private func measure(_ available: CGFloat) -> NoteMeasure {
        NoteMeasure(width: editor.note.resolvedWidth(in: model.listPreferences), available: available,
                    compact: width == .compact || UIDevice.current.userInterfaceIdiom == .phone)
    }

    private func editorContent(inset: CGFloat) -> some View {
        textInput(inset: inset)
            .opacity(editor.reading ? 0 : 1)
            .allowsHitTesting(!editor.reading)
            .accessibilityHidden(editor.reading)
            .overlay {
                if editor.reading && !editor.raw {
                    MarkdownReader(
                        editor: editor, inset: inset, writable: !editor.suspended, openLink: follow,
                        change: { mutation in
                            guard editor.applyReadingChange(mutation) else { return }
                            if let checked = mutation.checked {
                                model.state.telemetry.capture(.task(checked: checked))
                            }
                        },
                        editBlock: { category, offset in
                            tools.blockSession = MarkdownBlockSession(
                                tools: tools, blocks: MarkdownBlocks(editor.text), category: category, at: offset
                            )
                        }
                    )
                    .id(editor.id)
                    .transition(.opacity)
                }
            }
    }

    private var readerToggle: some View {
        Button(tr(editor.readingAction), systemImage: editor.readingSymbol) {
            withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.18)) { editor.toggleReading() }
        }
        .accessibilityIdentifier("note.reader.toggle")
    }

    private func textInput(inset: CGFloat) -> some View {
        NoteTextView(text: $editor.text, focused: $editor.focused, sourceMode: editor.raw,
                     readOnly: editor.suspended, openLink: follow, currentMode: { editor.raw },
                     attach: { position in insertion = position; attaching = true }, tools: tools,
                     suggestions: editor.suggestions, horizontalInset: inset,
                     onRefresh: model.editorRefresh(for: editor))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .noteEditorTools(tools)
            .task(id: SuggestionInput(session: editor.id, assets: model.assets)) {
                await editor.prepareSuggestions(notes: model.library.notes, assets: model.assets)
            }
            .accessibilityIdentifier("note-text")
            .motionProbe(.editor)
    }

    private struct SuggestionInput: Equatable {
        let session: UUID
        let assets: [String]
    }

    private var context: some View {
        Button {
            editor.inspector = true
        } label: {
            HStack(spacing: 9) {
                TypeBadge(name: editor.note.type)
                Text(editor.note.type)
                if !editor.note.status.isEmpty {
                    Circle().frame(width: 3, height: 3)
                    Text(editor.note.status)
                }
                Spacer()
                Text(editor.note.modified.formatted(.relative(presentation: .named, unitsStyle: .abbreviated)))
            }
            .font(.subheadline)
            .foregroundStyle(Color.secondary)
            .lineLimit(1)
            .padding(.horizontal, measure(columnWidth).inset)
            .frame(maxWidth: measure(columnWidth).column, minHeight: 44)
        }
        .buttonStyle(.plain)
    }
}

extension NoteScreen {
    private var showsBottomTrail: Bool {
        width == .compact && !editor.focused && showsTrail
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .principal) { filenameButton }
        if showsBottomTrail {
            ToolbarItemGroup(placement: .bottomBar) {
                NoteTrail()
            }
        }
        if expanded {
            ToolbarItem(placement: .topBarLeading) {
                Button(tr("command.navigation.goBack"), systemImage: "chevron.backward") {
                    model.travel(backward: true)
                }
                    .disabled(!model.history.canGoBack)
            }
            ToolbarItem(placement: .topBarLeading) {
                Button(tr("command.navigation.goForward"), systemImage: "chevron.forward") {
                    model.travel(backward: false)
                }
                    .disabled(!model.history.canGoForward)
            }
            if !editor.note.displaysAsSheet {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(tr("editor.toolbar.openTableOfContents"), systemImage: "list.bullet.indent") {
                        tools.outline()
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) { favorite }
            ToolbarItem(placement: .topBarTrailing) { source }
        }
        if editor.canToggleReading && !editor.focused {
            ToolbarItem(placement: .topBarTrailing) { readerToggle }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button {
                editor.inspector.toggle()
            } label: {
                Label(tr("inspector.title.properties"), systemImage: "info.circle")
                    .labelStyle(.iconOnly)
                    .motionProbe(.header)
            }
            .accessibilityIdentifier("note.properties")
        }
        ToolbarItem(placement: .topBarTrailing) { more }
        if editor.focused {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.done"), systemImage: "checkmark") {
                    editor.focused = false
                    model.perform {}
                }
                .accessibilityIdentifier("note.done")
            }
        }
    }

    private var filenameButton: some View {
        Button {
            guard editor.finishComposition() else { return }
            editor.focused = false
            filename = model.filename(for: editor.note.path)
            renaming = true
        } label: {
            HStack(spacing: 5) {
                NoteIcon(value: editor.note.noteIcon, fallbackType: editor.note.type)
                    .foregroundStyle(Phosphor.color(model.definitions[editor.note.type.folded]?.color))
                Text(title).font(.headline).lineLimit(1).truncationMode(.middle)
                    .accessibilityIdentifier("editor-toolbar-title")
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(editor.suspended || model.busy)
        .accessibilityLabel(title)
        .accessibilityHint(tr("editor.filename.rename"))
        .accessibilityIdentifier("editor-filename-action")
    }

    private var source: some View {
        Button(tr(editor.raw ? "editor.toolbar.rawReturn" : "editor.toolbar.rawOpen"),
               systemImage: editor.raw ? "textformat" : "chevron.left.forwardslash.chevron.right") {
            editor.toggleSource()
        }
    }

    private var favorite: some View {
        Button(tr(editor.note.favorite ? "command.note.removeFavorite" : "command.note.addFavorite"),
               systemImage: editor.note.favorite ? "star.fill" : "star") {
            model.flag(editor.note, "_favorite", enabled: !editor.note.favorite)
        }
    }

    private var showsTrail: Bool {
        model.history.previousNote != nil || model.history.nextNote != nil
    }

    @ViewBuilder private var history: some View {
        if model.history.canGoBack {
            Button(tr("command.navigation.goBack"), systemImage: "chevron.backward") { model.travel(backward: true) }
        }
        if model.history.canGoForward {
            Button(tr("command.navigation.goForward"), systemImage: "chevron.forward") { model.travel(backward: false) }
        }
    }

    @ViewBuilder private var navigationActions: some View {
        Button(tr("command.note.findInNote"), systemImage: "magnifyingglass") {
            tools.find()
        }
        Button(tr("command.note.replaceInNote"), systemImage: "arrow.triangle.2.circlepath") {
            tools.find(replace: true)
        }
        if !expanded && !editor.note.displaysAsSheet {
            Button(tr("editor.toolbar.openTableOfContents"), systemImage: "list.bullet.indent") { tools.outline() }
        }
    }

    private var more: some View {
        Menu {
            if !expanded {
                favorite
                history
            }
            Button(tr(editor.note.organized ? "command.note.markUnorganized" : "command.note.markOrganized"),
                   systemImage: "tray") { model.flag(editor.note, "_organized", enabled: !editor.note.organized) }
            Button(tr(editor.note.archived ? "command.note.unarchiveNote" : "command.note.archiveNote"),
                   systemImage: "archivebox") { model.flag(editor.note, "_archived", enabled: !editor.note.archived) }
            Button(tr("editor.toolbar.openNeighborhood"), systemImage: "point.3.connected.trianglepath.dotted") {
                model.show(.neighborhood(editor.note.path))
            }
            Divider()
            NoteAppearanceActions(editor: editor)
            if !expanded { source }
            if !editor.raw && !editor.reading { MarkdownBlockOptions(tools: tools, text: editor.text) }
            navigationActions
            Button(tr("command.note.saveNote"), systemImage: "checkmark") { model.perform {} }
            Button(tr("filePreview.copyDeepLink"), systemImage: "link") { model.copyLink(editor.note) }
            Button(tr("editor.toolbar.copyFilePath"), systemImage: "doc.on.doc") {
                UIPasteboard.general.string = editor.note.path
            }
            Button(tr("mobile.native.showInFiles"), systemImage: "folder") {
                files.reveal((editor.note.path as NSString).deletingLastPathComponent, in: model)
            }
            .accessibilityIdentifier("note.reveal")
            Button(tr("mobile.native.openIn"), systemImage: "arrow.up.forward.app") {
                files.open(editor, in: model)
            }
            .accessibilityIdentifier("note.openIn")
            NoteExportActions(editor: editor, export: $editor.export)
            NoteLocationActions(note: editor.note)
            Divider()
            Button(tr("command.note.deleteNote"), systemImage: "trash", role: .destructive) { editor.deleting = true }
        } label: {
            Label(tr("editor.toolbar.moreActions"), systemImage: "ellipsis").motionProbe(.toolbar)
        }
        .accessibilityIdentifier("note.more")
    }

    private func follow(_ link: String) {
        if let url = URL(string: link), let scheme = url.scheme?.lowercased() {
            if scheme == "tolaria" { model.receive(url) }
            if ["http", "https", "mailto"].contains(scheme) { openURL(url) }
        } else if let note = model.referenceLinks.resolve(link) {
            model.open(note)
        } else if let file = AssetReference.resolve(link, from: editor.note.path, assets: model.assets) {
            model.linkedAsset = file
        } else {
            model.failed = "mobile.native.linkUnavailable"
        }
    }

    private func importFile(_ file: URL) {
        guard let vault = model.active, let insertion, !model.syncing else { return }
        model.perform {
            guard model.active == vault, model.editor === editor else { return }
            let protection = try await model.attachmentProtection(for: editor.note.path, in: vault)
            let store = AttachmentStore(root: vault.root)
            let imported = try await store.importFile(file, protectingWith: protection)
            model.markChanged([imported.path])
            try await model.reload()
            guard model.editor === editor else { throw WorkspaceFileError.externalChange }
            try await editor.insert(imported.markup, at: insertion)
        }
    }
}

private struct PropertyPresentation: ViewModifier {
    @Environment(\.horizontalSizeClass) private var width
    @Bindable var editor: EditorSession

    func body(content: Content) -> some View {
        if width == .compact || UIDevice.current.userInterfaceIdiom == .phone {
            content.sheet(isPresented: $editor.inspector) {
                NoteInspector(editor: editor)
                    .overlay(alignment: .bottom) { UndoNotice() }
                    .presentationDetents([.medium, .large])
                    .presentationDragIndicator(.visible)
                    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
            }
        } else {
            content
        }
    }
}
