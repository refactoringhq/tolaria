import SwiftUI
import UniformTypeIdentifiers

struct NoteScreen: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.layoutDirection) private var direction
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.verticalSizeClass) private var height
    @Bindable var editor: EditorSession
    private var tools: NoteEditorTools { editor.tools }
    @Environment(\.tabletEditorWidth) private var tabletEditorWidth
    @Environment(\.tabletColumnSpace) private var columnSpace
    @State private var editHistory = EditorHistory()
    @State private var scrollTitle = EditorScrollTitle()
    @State private var columnWidth: CGFloat = 0
    @State private var displayedSuggestions: SuggestionSnapshot?

    // Toolbar content outlives its dismissal transition. Its binding must remain readable.
    @State private var filename = NoteFilename("", occupied: [])
    @State private var renaming = false
    @State private var showingVersions = false
    @State private var comparisonRequest: NoteComparisonRequest?
    @State private var attachments = DocumentPickerSession<AttachmentRequest>()

    var body: some View {
        VStack(spacing: 0) {
            editorHeader
                .background(.background)
                .overlay(alignment: .bottom) { if showHeaderDivider { Divider() } }
                .zIndex(1)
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
        .onChange(of: editor.focused, initial: true) { refreshHistory() }
        .onReceive(EditorHistory.changes) { refreshHistory($0) }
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
        .defersVaultChange(while: renaming || attachments.origin != nil || editor.deleting
                           || editor.choosingIcon || showingVersions)
        .fileImporter(isPresented: $attachments.presented, allowedContentTypes: [.item],
                      allowsMultipleSelection: false) { result in
            guard let request = attachments.finish() else { return }
            model.receiveAttachment(FileSelection(result), from: request)
        } onCancellation: {
            attachments.cancel()
        }
        .sheet(isPresented: $editor.choosingIcon) { NoteIconSheet(editor: editor).workspaceSheet() }
        .sheet(isPresented: $showingVersions) { LocalVersionList(editor: editor).workspaceSheet() }
        .sheet(item: $editor.export) { NoteExportPreview(export: $0).workspaceSheet() }
        .overlay(alignment: .top) { MarkdownCopyNotice(editor: editor) }
        .nativeFileActions(editor.fileActions)
        .modifier(NoteComparisonPanel(editor: editor, request: $comparisonRequest))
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
            Label(tr("inspector.empty.invalidProperties"), phosphor: "warning")
                .font(.footnote.weight(.medium))
                .foregroundStyle(.orange)
                .accessibilityIdentifier("source.propertyWarning")
        }
        // Keep the text under the touch while TextKit places the first caret.
        if !editor.raw && !toolbarContext { context }
    }

    private var showHeaderDivider: Bool {
        guard !editor.raw, !toolbarContext else { return false }
        return editor.reading ? scrollTitle.readingScrolled : scrollTitle.scrolled
    }

    // Enlarging the system Done label can push it into a second overflow menu.
    private var compactHistory: Bool {
        toolbarContext || (columnWidth < 600 && (textSize >= .xLarge || !navigationHeading.isEmpty))
    }

    private var navigationHeading: String {
        guard !renaming, !editor.raw else { return "" }
        guard editor.reading else { return scrollTitle.value }
        return scrollTitle.readingScrolled ? scrollTitle.current : ""
    }

    private var compact: Bool { width == .compact || UIDevice.current.userInterfaceIdiom == .phone }

    private func measure(_ available: CGFloat) -> NoteMeasure {
        NoteMeasure(width: editor.note.resolvedWidth(in: model.listPreferences), available: available, compact: compact)
    }

    private func editorContent(inset: CGFloat) -> some View {
        textInput(inset: inset)
            .allowsHitTesting(!editor.reading)
            .accessibilityHidden(editor.reading)
            .overlay {
                if editor.reading && !editor.raw {
                    MarkdownReader(
                        editor: editor, scrollTitle: scrollTitle, inset: inset, writable: !editor.suspended,
                        openLink: follow,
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
        Button(tr(editor.readingAction), phosphor: editor.readingSymbol) {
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
            attach: chooseAttachment, insertedTimestamp: { model.state.telemetry.capture(.timestamp($0)) },
            pictureSource: EditorPictureSource(model, editing: editor), tools: tools,
            suggestions: catalog, horizontalInset: inset, scrollTitle: scrollTitle, reading: editor.reading,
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

    // The landscape keyboard can leave less than one line of text below a separate header.
    private var toolbarContext: Bool {
        (height == .compact || columnSpace == .toolbar) && editor.focused && !editor.raw && !renaming
    }

    private var context: some View {
        let layout = measure(columnWidth)
        return HStack(spacing: 0) {
            filenameButton
            if toolbarContext && !navigationHeading.isEmpty {
                Text(navigationHeading).font(.headline).lineLimit(1).padding(.trailing, 10)
            }
            Button { editor.inspector = true } label: {
                HStack(spacing: 8) {
                    EditorMetadata(note: editor.note, inToolbar: toolbarContext)
                    PhosphorMark("caret-down", size: 13)
                }
                .font(.subheadline.weight(.medium)).welcomeTarget(.connect)
                .foregroundStyle(editor.inspector ? Color.inspectorAction : Color.libraryDetail)
                .lineLimit(1)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .frame(minWidth: 100, alignment: .leading)
            .accessibilityHint(tr("inspector.title.properties"))
            .accessibilityIdentifier("note.metadata")
            if model.editor === editor, model.showsRenameInHeader(compact: compact) {
                UndoNotice(inline: true).layoutPriority(1)
            }
            if !toolbarContext && !editor.note.displaysAsSheet {
                NoteJumpButton(tools: tools).padding(.trailing, -9)
            }
        }
        .buttonStyle(.plain)
        .padding(.leading, toolbarContext ? 0 : layout.inset - 12)
        .padding(.trailing, toolbarContext ? 0 : layout.inset)
        .frame(maxWidth: toolbarContext ? nil : layout.column)
    }
}

extension NoteScreen {
    private var showsBottomTrail: Bool {
        guard width == .compact, !editor.focused else { return false }
        let trail = model.navigationTrail
        return !trail.hasLinkedRoute && (trail.previousNote != nil || trail.nextNote != nil)
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        if toolbarContext {
            ToolbarItem(placement: .principal) {
                context.dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            }
        } else if !navigationHeading.isEmpty {
            ToolbarItem(placement: .principal) {
                Text(navigationHeading).font(.headline).lineLimit(1).truncationMode(.tail)
                    .frame(maxWidth: max(64, columnWidth - (editor.focused ? 278 : 210)))
            }
        }
        if showsBottomTrail {
            ToolbarItemGroup(placement: .bottomBar) { NoteTrail() }
        }
        EditorToolbarActions(editing: editor.focused, finishEditing: finishEditing) {
            if editor.focused && !compactHistory {
                EditorHistoryButton(tools: tools, redo: false, enabled: editHistory.canUndo)
                EditorHistoryButton(tools: tools, redo: true, enabled: editHistory.canRedo)
            }
            if !compact && !editor.focused && columnWidth >= 480 {
                favorite.labelStyle(.iconOnly).accessibilityIdentifier("note.favorite")
            }
            propertiesButton
            more
        }
    }

    private func refreshHistory(_ event: Notification? = nil) {
        if let event { editor.checkpointHistory(event) }
        guard editor.focused else { return }
        let updated = EditorHistory(tools.editor?.input?.undoManager)
        if updated != editHistory { editHistory = updated }
    }

    private func finishEditing() {
        editor.focused = false
        model.perform(activity: .finishingEdit) {}
    }

    private var propertiesButton: some View {
        Button { editor.inspector.toggle() } label: {
            PhosphorMark("info", size: 23)
                .frame(minWidth: 44, minHeight: 44)
                .motionProbe(.header)
        }
        .accessibilityLabel(tr("inspector.title.properties"))
        .accessibilityIdentifier("note.properties")
    }

    private var filenameButton: some View {
        Button {
            guard editor.finishComposition() else { return }
            editor.focused = false
            filename = model.filename(for: editor.note.path)
            renaming = true
        } label: {
            NoteIcon(value: editor.note.noteIcon, fallbackType: editor.note.type)
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .foregroundStyle(Phosphor.color(model.definitions[editor.note.type.folded]?.color))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .disabled(editor.suspended || model.busy)
        .accessibilityLabel((editor.note.path as NSString).lastPathComponent)
        .accessibilityHint(tr("editor.filename.rename"))
        .accessibilityIdentifier("editor-filename-action")
    }

    private var source: some View {
        Button(tr(editor.raw ? "editor.toolbar.rawReturn" : "editor.toolbar.rawOpen"),
               phosphor: editor.raw ? "textformat" : "chevron.left.forwardslash.chevron.right") {
            editor.toggleSource()
        }
    }

    private var favorite: some View {
        let status = model.pendingRows.state(of: editor.note)
        return Button(tr(status.favorite ? "command.note.removeFavorite" : "command.note.addFavorite"),
               phosphor: status.favorite ? "star.fill" : "star") {
            model.flag(editor.note, "_favorite", enabled: !status.favorite)
        }
    }

    private var more: some View {
        Menu {
            if editor.focused && compactHistory {
                EditorHistoryButton(tools: tools, redo: false, enabled: editHistory.canUndo, inMenu: true)
                EditorHistoryButton(tools: tools, redo: true, enabled: editHistory.canRedo, inMenu: true)
            }
            if editor.canToggleReading { readerToggle }
            favorite
            organization
            Divider()
            navigation
            NoteHistoryMenu(editor: editor, showingVersions: $showingVersions)
            NoteFileMenus(editor: editor)
            Divider()
            Button(tr("command.note.findInNote"), phosphor: "magnifying-glass") { tools.find() }
            Button(tr("command.note.replaceInNote"), phosphor: "arrows-clockwise") {
                tools.find(replace: true)
            }
            source
            if !model.appearanceActions(for: editor).isEmpty {
                Menu(tr("settings.appearance.title"), phosphor: "paint-brush") {
                    NoteAppearanceActions(editor: editor)
                }
            }
            if !editor.raw && !editor.reading { MarkdownBlockOptions(tools: tools, editor: editor) }
            Divider()
            Button(tr("mobile.native.moveToTrash"), phosphor: "trash", role: .destructive) { editor.deleting = true }
        } label: {
            PhosphorMark("dots-three", size: 25)
                .frame(minWidth: 44, minHeight: 44)
                .motionProbe(.toolbar)
        }
        .accessibilityLabel(tr("editor.toolbar.moreActions"))
        .accessibilityIdentifier("note.more")
        .confirmationDialog(tr("mobile.native.moveToTrash"), isPresented: $editor.deleting) {
            Button(tr("mobile.native.moveToTrash"), role: .destructive) {
                guard let id = model.active?.id, model.editor === editor else { return }
                model.remove(ListAdmission(vault: id, notes: [editor.currentNote()]))
            }
        } message: { Text(editor.note.title) }
    }

    @ViewBuilder private var organization: some View {
        let status = model.pendingRows.state(of: editor.note)
        Button(tr(status.organized ? "command.note.markUnorganized" : "command.note.markOrganized"),
               phosphor: "tray") { model.flag(editor.note, "_organized", enabled: !status.organized) }
        Button(tr(status.archived ? "command.note.unarchiveNote" : "command.note.archiveNote"),
               phosphor: "archive") { model.flag(editor.note, "_archived", enabled: !status.archived) }
    }

    private var navigation: some View {
        Menu(tr("command.group.navigation"), phosphor: "navigation-arrow") {
            NoteTravelCommands()
            CompareNoteCommand(editor: editor, request: $comparisonRequest)
            if !editor.note.displaysAsSheet {
                Button(tr("editor.toolbar.openTableOfContents"), phosphor: "list-dashes") {
                    tools.outline()
                }
            }
            Button(tr("editor.toolbar.openNeighborhood"), phosphor: "graph") {
                model.showNeighborhood(editor.note.path, split: tabletEditorWidth != nil)
            }
        }
        .accessibilityIdentifier("note.navigation")
    }

    private func follow(_ link: String) {
        if let url = URL(string: link), let scheme = url.scheme?.lowercased() {
            if scheme == "tolaria" { model.receive(url, from: editor) }
            if ["http", "https", "mailto"].contains(scheme) || url.isTelephoneLink { openURL(url) }
        } else if let target = model.referenceLinks.destinationForReading(link, from: editor.note.path) {
            model.openDocument(target, from: editor)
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
