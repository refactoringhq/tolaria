import SwiftUI

extension EnvironmentValues {
    @Entry var readerTypography = MarkdownTypography()
}

/// Overlay the live note input. Never create a second editor, reload from disk or change the selection.
struct MarkdownReader: View {
    @Environment(Workspace.self) private var model
    var typography = EditorTypographyPreferences()
    let editor: EditorSession
    let scrollTitle: EditorScrollTitle
    let inset: CGFloat
    let writable: Bool
    let openLink: (String) -> Void
    let change: (ReadingChange) -> Void
    let editBlock: (MarkdownBlockSession.Category, Int) -> Void

    @State private var document: ReadingDocument?
    @State private var sections = ReadingSections([])
    @State private var folded = Set<Int>()
    @State private var equation: ReadingEquation?

    var body: some View {
        let version = ReadingVersion(text: editor.source)
        Group {
            if let document {
                content(document)
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.background)
        .accessibilityIdentifier("note.reader")
        .task(id: version) { await load(version) }
        .sheet(item: $equation) { formula in
            if let document {
                ReadingEquationSheet(document: document, equation: formula) { mutation in
                    if mayChange(document) { change(mutation) }
                }
                .workspaceSheet()
            }
        }
    }

    private func content(_ document: ReadingDocument) -> some View {
        let actions = interactions(document)
        return ScrollView {
            if document.rows.isEmpty {
                PhosphorUnavailable(tr("mobile.native.previewEmpty"), phosphor: "file-text")
                    .containerRelativeFrame(.vertical)
            } else {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(sections.visible(folding: folded)) { row in
                        Group {
                            if sections.headings.contains(row.line) {
                                ReadingHeading(row: row, actions: actions, folded: $folded)
                            } else {
                                ReadingRowContent(row: row, actions: actions,
                                                  opening: row.line == document.rows.first?.line)
                            }
                        }
                            .padding(.horizontal, inset)
                            .padding(.top, row.line == document.rows.first?.line ? 8 : 0)
                            .padding(.bottom, gap(for: row))
                            .background {
                                GeometryReader { geometry in
                                    let visible = ReaderLandmark(line: row.line, geometry: geometry)
                                    Color.clear.preference(key: ReaderLandmarkKey.self,
                                                           value: visible.map { [$0] } ?? [])
                                }
                            }
                    }
                }
                .onGeometryChange(for: Bool.self) { $0.frame(in: .scrollView).minY < -8 } action: {
                    scrollTitle.readingScrolled = $0
                }
                .scrollTargetLayout()
                .padding(.bottom, 50)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .environment(\.readerTypography, typography.value)
        .modifier(ReaderPosition(editor: editor))
        .modifier(ReaderViewport(editor: editor))
        .pullToSync(model, editor: editor)
    }

    private func gap(for row: ReadingRow) -> CGFloat {
        switch row.kind {
        case .task: 0
        case .list: ListMarkerLayout.itemSpacing
        default: 14
        }
    }

    private func load(_ version: ReadingVersion) async {
        equation = nil
        let work = Task.detached(priority: .userInitiated) {
            let document = ReadingDocument(source: version.text)
            return (document, ReadingSections(document.rows))
        }
        let (result, layout) = await withTaskCancellationHandler {
            await work.value
        } onCancel: { work.cancel() }
        guard !Task.isCancelled, result.matches(editor.source) else { return }
        sections = layout
        folded.formIntersection(layout.headings)
        document = result
    }

    private func current(_ document: ReadingDocument) -> Bool {
        model.editor === editor && document.matches(editor.source)
    }

    private func mayChange(_ document: ReadingDocument) -> Bool {
        writable && !editor.raw && !editor.suspended && current(document)
    }

    private func interactions(_ document: ReadingDocument) -> ReadingActions {
        ReadingActions(
            editable: mayChange(document), path: editor.note.path,
            follow: { target in
                guard current(document) else { return }
                openLink(target)
            },
            toggle: { line in
                if mayChange(document), let result = document.toggle(line: line) { change(result) }
            },
            math: { item in
                if mayChange(document) { equation = item }
            },
            block: { category, offset in
                if mayChange(document) { editBlock(category, offset) }
            },
            cell: { table, position in
                if mayChange(document), let offset = document.offset(in: table, at: position) {
                    editBlock(.table, offset)
                }
            }
        )
    }
}

private struct ReaderPosition: ViewModifier {
    let editor: EditorSession
    @State private var line: Int?

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.modifier(ReaderOffset(editor: editor))
        } else {
            content
                .scrollPosition(id: $line, anchor: .top)
                .onAppear { line = editor.readingLine }
                .onChange(of: line) { if let line { editor.readingLine = line } }
        }
    }
}

@available(iOS 18.0, *)
private struct ReaderOffset: ViewModifier {
    let editor: EditorSession
    @State private var position: ScrollPosition
    @State private var returning: ReaderLandmark?
    @State private var measured: ReaderLandmark?
    @State private var adjustments = 0

    init(editor: EditorSession) {
        self.editor = editor
        _position = State(initialValue: ScrollPosition(y: editor.readingOffset))
        _returning = State(initialValue: editor.readingLandmark)
    }

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onPreferenceChange(ReaderLandmarkKey.self) { visible in
                guard let returning else { return }
                measured = visible.first { $0.line == returning.line }
            }
            .task(id: measured) {
                // Scroll geometry and lazy row preferences arrive separately during layout.
                // Wait for the matching offset and recheck when the stack revises its estimate.
                await Task.yield()
                guard !Task.isCancelled, let returning, let measured, adjustments < 3 else { return }
                let difference = measured.frame.minY - returning.frame.minY
                guard abs(difference) > 0.5 else { return }
                adjustments += 1
                position.scrollTo(y: max(0, editor.readingOffset + difference))
            }
            .task {
                guard returning != nil else { return }
                try? await Task.sleep(for: .milliseconds(500))
                returning = nil
            }
            .onScrollPhaseChange { _, phase in
                if phase == .tracking || phase == .interacting { returning = nil }
            }
            .onScrollGeometryChange(for: CGFloat.self) { geometry in
                max(0, geometry.contentOffset.y + geometry.contentInsets.top)
            } action: { _, offset in
                editor.readingOffset = offset
            }
    }
}

private struct ReadingVersion: Equatable {
    let text: String
    static func == (lhs: Self, rhs: Self) -> Bool { lhs.text.utf8.elementsEqual(rhs.text.utf8) }
}

struct ReadingActions {
    let editable: Bool
    let path: String
    let follow: (String) -> Void
    let toggle: (Int) -> Void
    let math: (ReadingEquation) -> Void
    let block: (MarkdownBlockSession.Category, Int) -> Void
    let cell: (MarkdownTable, MarkdownTable.Position) -> Void
}

private struct ReadingHeading: View {
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.layoutDirection) private var direction
    let row: ReadingRow
    let actions: ReadingActions
    @Binding var folded: Set<Int>

    var body: some View {
        let closed = folded.contains(row.line)
        HStack(alignment: .top, spacing: 4) {
            ReadingFlow(row: row, actions: actions, level: 2)
                .accessibilityAddTraits(.isHeader)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button {
                withAnimation(reduced ? nil : .snappy(duration: 0.2)) {
                    if closed { folded.remove(row.line) } else { folded.insert(row.line) }
                }
            } label: {
                PhosphorMark("caret-down", size: 18)
                    .foregroundStyle(closed ? Color.accentColor : Color.secondary)
                    .rotationEffect(.degrees(closed ? (direction == .rightToLeft ? 90 : -90) : 0))
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .padding(.trailing, -11)
            .padding(.vertical, -9)
            .buttonStyle(.plain)
            .accessibilityIdentifier("note.reader.section.\(row.line)")
            .accessibilityLabel(row.text)
            .accessibilityHint(tr(closed ? "editor.sideMenu.expandSection" : "editor.sideMenu.collapseSection"))
        }
        .padding(.top, row.line == 0 ? 0 : 10)
    }
}

private struct ReadingRowContent: View {
    @Environment(\.readerTypography) private var typography
    @ScaledMetric(relativeTo: .body) private var defaultSize = MarkdownTypography.bodySize
    let row: ReadingRow
    let actions: ReadingActions
    let opening: Bool

    var body: some View {
        switch row.kind {
        case .literal:
            ReadingLiteral(content: row.text)
        case .block(let source):
            ReadingSource(source: source, actions: actions)
        case .table(let table):
            ReadingTable(table: table, actions: actions)
        case .rule:
            Divider().padding(.vertical, 8)
        case .heading, .task, .quote, .list, .paragraph:
            textFlow
        }
    }

    @ViewBuilder private var textFlow: some View {
        switch row.kind {
        case .heading(let level):
            ReadingFlow(row: row, actions: actions, level: level)
                .padding(.top, opening ? 2 : 10)
                .accessibilityAddTraits(.isHeader)
        case .task(let checked, _):
            task(checked)
        case .quote:
            if let marker = row.callout {
                ReadingCallout(tone: marker.tone) {
                    if !row.text.isEmpty { ReadingFlow(row: row, actions: actions) }
                }
            } else {
                ReadingFlow(row: row, actions: actions)
                    .padding(.leading, 14)
                    .overlay(alignment: .leading) { Capsule().fill(Color(uiColor: .systemBlue)).frame(width: 3) }
            }
        case .list(let marker):
            let bodySize = typography.scaled(defaultSize)
            let layout = ListMarkerLayout(fontSize: bodySize, columns: row.indent)
            HStack(alignment: .top, spacing: layout.gap) {
                ReadingListMarker(marker: marker, bodySize: bodySize)
                    .font(.system(size: bodySize, design: typography.family == .serif ? .serif : .default))
                    .fixedSize()
                    .frame(minWidth: layout.column)
                    .foregroundStyle(Color(uiColor: .systemBlue))
                ReadingFlow(row: row, actions: actions)
            }
            .padding(.leading, layout.leading)
        default:
            ReadingFlow(row: row, actions: actions)
        }
    }

    private var inset: CGFloat { CGFloat(min(row.indent, 12)) * 6 }

    private func task(_ checked: Bool) -> some View {
        HStack(alignment: .top, spacing: 0) {
            Button { actions.toggle(row.line) } label: {
                Image(uiImage: checked ? TaskMark.complete : TaskMark.open)
                    .renderingMode(.template)
                    .foregroundStyle(Color(uiColor: .systemBlue))
                    .frame(width: MarkdownTaskMarker.targetSize, height: MarkdownTaskMarker.rowHeight)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(row.text.isEmpty ? tr("editor.formatting.taskList") : row.text)
            .accessibilityAddTraits(checked ? .isSelected : [])
            .accessibilityIdentifier("note.reader.task.\(row.line)")
            .disabled(!actions.editable)
            ReadingFlow(row: row, actions: actions, completed: checked).padding(.top, 7)
        }
        .padding(.leading, inset - 12)
    }
}

private struct ReadingListMarker: View {
    let marker: String
    let bodySize: CGFloat

    var body: some View {
        if let bullet = MarkdownListIndent.Bullet(rawValue: marker) {
            let box = CGRect(x: 0, y: 0, width: bodySize * 0.45, height: bodySize * 1.52)
            Path(bullet.path(in: box, fontSize: bodySize).cgPath)
                .fill()
                .frame(width: box.width, height: box.height)
                // Align to the text without increasing the height of single-line items.
                .offset(y: bodySize * 0.17)
                .accessibilityLabel(Text(verbatim: marker))
        } else {
            Text(verbatim: marker).offset(y: bodySize * 0.32)
        }
    }
}

private struct ReadingFlow: View {
    let row: ReadingRow
    let actions: ReadingActions
    var level = 0
    var completed = false

    var body: some View {
        let pieces = groups
        VStack(alignment: .leading, spacing: 9) {
            ForEach(pieces.indices, id: \.self) { index in
                let tokens = pieces[index]
                if let picture = tokens.first?.image {
                    ReadingPhoto(picture: picture, path: actions.path, follow: actions.follow)
                } else if let formula = tokens.first?.equation, formula.display {
                    ReadingFormula(equation: formula, actions: actions)
                } else {
                    ReadingRichText(parts: tokens, actions: actions, level: level, completed: completed)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var groups: [[ReadingInline]] {
        var result = [[ReadingInline]]()
        var prose = [ReadingInline]()
        for token in row.inline {
            if token.image != nil || token.equation?.display == true {
                if !prose.isEmpty { result.append(prose) }
                prose = []
                result.append([token])
            } else {
                prose.append(token)
            }
        }
        if !prose.isEmpty { result.append(prose) }
        return result
    }
}
