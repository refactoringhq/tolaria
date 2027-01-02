import PDFKit
import SwiftUI

@MainActor @Observable
final class PDFReader {
    let file: PreparedFile
    let document: PDFDocument
    @ObservationIgnored weak var view: PDFView?
    @ObservationIgnored private var work: Task<Void, Never>?
    @ObservationIgnored private var last: PDFTextSearch.Hit?

    private(set) var page = 0
    private(set) var searching = false
    private(set) var message: String?
    var query = "" {
        didSet { clearSearch() }
    }

    init?(file: PreparedFile) {
        guard let document = PDFDocument(url: file.url), !document.isLocked, document.pageCount > 0 else { return nil }
        self.file = file
        self.document = document
    }

    var countLabel: String {
        tr("mobile.vaults.cloneCount")
            .replacingOccurrences(of: "{loaded}", with: (page + 1).formatted())
            .replacingOccurrences(of: "{total}", with: document.pageCount.formatted())
    }

    func pageChanged(_ sender: PDFView?) {
        guard let sender, sender === view, sender.document === document, let shown = sender.currentPage else { return }
        let index = document.index(for: shown)
        guard index != page, index < document.pageCount else { return }
        clearSearch()
        page = index
    }

    func move(_ step: Int) {
        let index = page + step
        guard let view, (0..<document.pageCount).contains(index), let target = document.page(at: index) else { return }
        clearSearch()
        page = index
        view.go(to: target)
        UIAccessibility.post(notification: .announcement, argument: countLabel)
    }

    func clearSearch() {
        work?.cancel()
        work = nil
        last = nil
        searching = false
        message = nil
        view?.highlightedSelections = nil
    }

    func findNext() {
        guard !searching, let request = PDFTextSearch(query: query, from: page, after: last) else { return }
        searching = true
        message = nil
        let count = document.pageCount
        work = Task { [weak self, file] in
            do {
                let hit = try await ReaderWork.run { try request.find(in: file, pageCount: count) }
                guard !Task.isCancelled else { return }
                self?.show(hit)
            } catch {
                guard !Task.isCancelled else { return }
                self?.report("filePreview.previewUnavailable")
            }
        }
    }

    private func show(_ hit: PDFTextSearch.Hit?) {
        guard let hit else { return report("editor.find.noMatches") }
        guard let view, view.document === document, let target = document.page(at: hit.page),
              NSMaxRange(hit.range) <= target.numberOfCharacters,
              let selection = target.selection(for: hit.range) else { return report("filePreview.previewUnavailable") }
        searching = false
        last = hit
        page = hit.page
        selection.color = UIColor.systemYellow.withAlphaComponent(0.55)
        view.highlightedSelections = [selection]
        view.go(to: selection)
        UIAccessibility.post(notification: .announcement, argument: countLabel)
    }

    private func report(_ key: String) {
        clearSearch()
        message = tr(key)
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

private extension PDFTextSearch {
    /// Keep PDFKit objects on their owning thread. The private snapshot stays alive until the scan returns.
    func find(in file: PreparedFile, pageCount: Int) throws -> Hit? {
        try Task.checkCancellation()
        guard let pdf = PDFDocument(url: file.url), !pdf.isLocked, pdf.pageCount == pageCount else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return try next(pageCount: pageCount) { index in
            try Task.checkCancellation()
            return autoreleasepool { pdf.page(at: index)?.string }
        }
    }
}

struct PDFFindBar: View {
    @Bindable var reader: PDFReader
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 2) {
            HStack(spacing: 4) {
                field
                Button(action: find) {
                    Group {
                        if reader.searching { ProgressView() } else { Image(phosphor: "arrow-down") }
                    }
                    .frame(width: 44, height: 44)
                }
                .keyboardShortcut("g")
                .accessibilityLabel(tr("editor.find.nextMatch"))
                .accessibilityIdentifier("file.pdf.findNext")
                .disabled(reader.searching || reader.query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            if let message = reader.message {
                Text(message).font(.footnote).foregroundStyle(.secondary)
                    .accessibilityIdentifier("file.pdf.noMatches")
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.regularMaterial)
    }

    private var field: some View {
        HStack(spacing: 0) {
            Button { focused = true } label: {
                Image(phosphor: "magnifying-glass").foregroundStyle(.secondary).frame(width: 44, height: 44)
            }
            .keyboardShortcut("f")
            .accessibilityLabel(tr("mobile.native.findInPdf"))
            TextField(tr("mobile.native.findInPdf"), text: $reader.query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focused)
                .submitLabel(.search)
                .onSubmit(find)
                .accessibilityIdentifier("file.pdf.query")
            if !reader.query.isEmpty {
                Button { reader.query = "" } label: {
                    Image(phosphor: "x-circle").foregroundStyle(.secondary).frame(width: 44, height: 44)
                }
                .accessibilityLabel(tr("noteList.clearSearch"))
                .accessibilityIdentifier("file.pdf.clear")
            }
        }
        .background(Color(uiColor: .tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12))
    }

    private func find() {
        focused = false
        reader.findNext()
    }
}

struct PDFPageBar: View {
    let reader: PDFReader

    var body: some View {
        HStack(spacing: 12) {
            Button { reader.move(-1) } label: {
                Image(phosphor: "caret-left").flipsForRightToLeftLayoutDirection(true).frame(width: 44, height: 44)
            }
            .accessibilityLabel(tr("mobile.native.previousPage"))
            .accessibilityIdentifier("file.pdf.previous")
            .disabled(reader.page == 0)
            Text(reader.countLabel)
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("file.pdf.page")
            Button { reader.move(1) } label: {
                Image(phosphor: "caret-right").flipsForRightToLeftLayoutDirection(true).frame(width: 44, height: 44)
            }
            .accessibilityLabel(tr("mobile.native.nextPage"))
            .accessibilityIdentifier("file.pdf.next")
            .disabled(reader.page + 1 >= reader.document.pageCount)
        }
        .frame(maxWidth: .infinity)
        .background(.regularMaterial)
    }
}
