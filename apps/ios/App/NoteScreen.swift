import SwiftUI
import UniformTypeIdentifiers

struct NoteScreen: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.layoutDirection) private var direction
    @Environment(\.horizontalSizeClass) private var width
    @Bindable var editor: EditorSession
    private var tools: NoteEditorTools { editor.tools }
    @Environment(\.tabletEditorWidth) private var tabletEditorWidth
    @State private var columnWidth: CGFloat = 0
    @State private var displayedSuggestions: SuggestionSnapshot?

    // Toolbar content outlives its dismissal transition. Its binding must remain readable.
    @State private var filename = NoteFilename("", occupied: [])
    @State private var renaming = false
    @State private var attachments = DocumentPickerSession<AttachmentRequest>()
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
        .onGeometryChange(for: CGFloat.self) { tabletEditorWidth ?? $0.size.width } action: {
            if $0 > 0 { columnWidth = $0 }
        }
        .simultaneousGesture(inspectorSwipe)
        .navigationTitle("")
        .toolbarRole(.editor)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(renaming)
        .toolbar {
            if renaming {
                FilenameToolbar(draft: $filename) { renaming = false }
            } else {
                actions
            }
        }
        .defersVaultChange(while: renaming || attachments.origin != nil || editor.deleting || editor.choosingIcon)
        .fileImporter(isPresented: $attachments.presented, allowedContentTypes: [.item],
                      allowsMultipleSelection: false) { result in
            guard let request = attachments.finish() else { return }
            model.receiveAttachment(FileSelection(result), from: request)
        } onCancellation: {
            attachments.cancel()
        }
        .sheet(isPresented: $editor.choosingIcon) { NoteIconSheet(editor: editor) }
        .sheet(item: $editor.export) { NoteExportPreview(export: $0) }
        .nativeFileActions(files)
        .confirmationDialog(tr("command.note.deleteNote"), isPresented: $editor.deleting) {
            Button(tr("command.note.deleteNote"), role: .destructive) {
                guard let id = model.active?.id, model.editor === editor else { return }
                model.remove(ListAdmission(vault: id, notes: [editor.currentNote()]))
            }
        } message: { Text(editor.note.title) }
    }

    private var inspectorSwipe: some Gesture {
        DragGesture(minimumDistance: 20).onEnded { drag in
            guard !editor.inspector, !renaming else { return }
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
        // Keep the text under the touch while TextKit places the first caret.
        if !editor.raw { context }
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
        let assets = model.assets
        let request = SuggestionSnapshot.Input(
            session: editor.id, revision: model.library.suggestionRevision, assets: model.assetRevision
        )
        let catalog = displayedSuggestions?.catalog(for: request) ?? SuggestionSnapshot.empty
        return NoteTextView(
            text: $editor.text, focused: $editor.focused, sourceMode: editor.raw,
            readOnly: editor.suspended, openLink: follow, currentMode: { editor.raw },
            attach: chooseAttachment, pictureSource: EditorPictureSource(model, editing: editor), tools: tools,
            suggestions: catalog, horizontalInset: inset, reading: editor.reading,
            onRefresh: model.editorRefresh(for: editor)
        )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .noteEditorTools(tools)
            .task(id: request) {
                await editor.prepareSuggestions(notes: model.library.notes, assets: assets)
                guard !Task.isCancelled else { return }
                displayedSuggestions = SuggestionSnapshot(request, catalog: editor.suggestions)
            }
            .motionProbe(.editor)
    }

    @ViewBuilder private var metadata: some View {
        let note = editor.note
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: [note.type, note.status].filter { !$0.isEmpty }.joined(separator: " · "))
                    .lineLimit(2).multilineTextAlignment(.leading)
                Text(note.modified, style: .time).font(.footnote)
            }
            .fixedSize(horizontal: false, vertical: true)
        } else {
            Text(note.type)
            if !note.status.isEmpty {
                Text("·")
                Text(note.status)
            }
            Text("·")
            Text(note.modified, style: .time)
        }
    }

    private var context: some View {
        let layout = measure(columnWidth)
        return HStack(spacing: 0) {
            filenameButton
            Button {
                editor.inspector = true
            } label: {
                HStack(spacing: 8) {
                    metadata
                    PhosphorMark("caret-down", size: 13)
                }
                .font(.subheadline.weight(.medium))
                .foregroundStyle(editor.inspector ? Color.accentColor : Color.secondary)
                .lineLimit(1)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .accessibilityHint(tr("inspector.title.properties"))
            .accessibilityIdentifier("note.metadata")
        }
        .buttonStyle(.plain)
        .padding(.leading, layout.inset - 12)
        .padding(.trailing, layout.inset)
        .frame(maxWidth: layout.column)
    }
}

extension NoteScreen {
    private var showsBottomTrail: Bool {
        width == .compact && !editor.focused && showsTrail
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        if showsBottomTrail {
            ToolbarItemGroup(placement: .bottomBar) { NoteTrail() }
        }
        if editor.focused {
            ToolbarItemGroup(placement: .topBarTrailing) {
                historyButton(redo: false)
                historyButton(redo: true)
            }
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button { editor.inspector.toggle() } label: {
                PhosphorMark("info", size: 23)
                    .foregroundStyle(editor.inspector ? Color.accentColor : Color.primary)
                    .motionProbe(.header)
            }
            .accessibilityLabel(tr("inspector.title.properties"))
            .accessibilityIdentifier("note.properties")
        }
        ToolbarItem(placement: .topBarTrailing) { more }
        if editor.focused {
            ToolbarItem(placement: .confirmationAction) {
                Button {
                    editor.focused = false
                    model.perform {}
                } label: {
                    PhosphorMark("check")
                        .foregroundStyle(.white)
                        .frame(width: 38, height: 38)
                        .background(Color.accentColor, in: Circle())
                }
                .accessibilityLabel(tr("common.done"))
                .accessibilityIdentifier("note.done")
            }
        }
    }

    private func historyButton(redo: Bool) -> some View {
        Button { tools.editor?.command(redo ? .redo : .undo) } label: {
            PhosphorMark(redo ? "arrow-u-up-right" : "arrow-u-up-left")
                .foregroundStyle(Color.primary)
        }
        .accessibilityLabel(tr(redo ? "command.note.redo" : "command.note.undo"))
        .accessibilityIdentifier(redo ? "note.redo" : "note.undo")
    }

    private var filenameButton: some View {
        Button {
            guard editor.finishComposition() else { return }
            editor.focused = false
            filename = model.filename(for: editor.note.path)
            renaming = true
        } label: {
            NoteIcon(value: editor.note.noteIcon, fallbackType: editor.note.type)
                .foregroundStyle(Phosphor.color(model.definitions[editor.note.type.folded]?.color))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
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
        let status = model.pendingRows.state(of: editor.note)
        return Button(tr(status.favorite ? "command.note.removeFavorite" : "command.note.addFavorite"),
               systemImage: status.favorite ? "star.fill" : "star") {
            model.flag(editor.note, "_favorite", enabled: !status.favorite)
        }
    }

    private var showsTrail: Bool {
        let trail = model.navigationTrail
        return !trail.hasLinkedRoute && (trail.previousNote != nil || trail.nextNote != nil)
    }

    @ViewBuilder private var history: some View {
        if model.navigationTrail.canGoBack {
            Button(tr("command.navigation.goBack"), systemImage: "chevron.backward") { model.travel(backward: true) }
        }
        if model.navigationTrail.canGoForward {
            Button(tr("command.navigation.goForward"), systemImage: "chevron.forward") { model.travel(backward: false) }
        }
    }

    private var more: some View {
        Menu {
            if editor.canToggleReading { readerToggle }
            favorite
            organization
            Divider()
            navigation
            NoteHistoryMenu(editor: editor)
            Button(tr("command.note.findInNote"), systemImage: "magnifyingglass") { tools.find() }
            Button(tr("command.note.replaceInNote"), systemImage: "arrow.triangle.2.circlepath") {
                tools.find(replace: true)
            }
            source
            if !model.appearanceActions(for: editor).isEmpty {
                Menu(tr("settings.appearance.title"), systemImage: "paintbrush") {
                    NoteAppearanceActions(editor: editor)
                }
            }
            if !editor.raw && !editor.reading { MarkdownBlockOptions(tools: tools, text: editor.text) }
            Divider()
            NoteFileMenus(editor: editor)
            Divider()
            Button(tr("command.note.deleteNote"), systemImage: "trash", role: .destructive) { editor.deleting = true }
        } label: {
            PhosphorMark("dots-three", size: 25).foregroundStyle(Color.primary).motionProbe(.toolbar)
        }
        .accessibilityLabel(tr("editor.toolbar.moreActions"))
        .accessibilityIdentifier("note.more")
    }

    @ViewBuilder private var organization: some View {
        let status = model.pendingRows.state(of: editor.note)
        Button(tr(status.organized ? "command.note.markUnorganized" : "command.note.markOrganized"),
               systemImage: "tray") { model.flag(editor.note, "_organized", enabled: !status.organized) }
        Button(tr(status.archived ? "command.note.unarchiveNote" : "command.note.archiveNote"),
               systemImage: "archivebox") { model.flag(editor.note, "_archived", enabled: !status.archived) }
    }

    private var navigation: some View {
        Menu(tr("command.group.navigation"), systemImage: "arrow.triangle.turn.up.right.diamond") {
            history
            if !editor.note.displaysAsSheet {
                Button(tr("editor.toolbar.openTableOfContents"), systemImage: "list.bullet.indent") {
                    tools.outline()
                }
            }
            Button(tr("editor.toolbar.openNeighborhood"), systemImage: "point.3.connected.trianglepath.dotted") {
                model.showNeighborhood(editor.note.path, split: tabletEditorWidth != nil)
            }
        }
        .accessibilityIdentifier("note.navigation")
    }

    private func follow(_ link: String) {
        if let url = URL(string: link), let scheme = url.scheme?.lowercased() {
            if scheme == "tolaria" { model.receive(url, from: editor) }
            if ["http", "https", "mailto"].contains(scheme) { openURL(url) }
        } else if let note = model.referenceLinks.resolveDocument(link, from: editor.note.path) {
            model.open(note, linked: true)
        } else if let file = AssetReference.resolve(link, from: editor.note.path, assets: model.assets) {
            model.linkedAsset = file
        } else {
            model.failed = "mobile.native.linkUnavailable"
        }
    }

    private func chooseAttachment(_ insertion: AttachmentInsertion) {
        guard let vault = model.active, model.editor === editor, !editor.suspended else { return }
        attachments.open(AttachmentRequest(vault: vault, editor: editor.id, insertion: insertion))
    }
}

struct PropertyPresentation: ViewModifier {
    @Environment(\.horizontalSizeClass) private var width
    @Bindable var editor: EditorSession
    @State private var detent: PresentationDetent = .medium

    func body(content: Content) -> some View {
        if width == .compact || UIDevice.current.userInterfaceIdiom == .phone {
            content.sheet(isPresented: $editor.inspector, onDismiss: { detent = .medium }, content: {
                NoteInspector(editor: editor, detent: $detent)
                    .id(editor.id)
                    .overlay(alignment: .bottom) { UndoNotice() }
                    .presentationDetents([.medium, .large], selection: $detent)
                    .presentationDragIndicator(.visible)
                    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
            })
        } else {
            content
        }
    }
}
