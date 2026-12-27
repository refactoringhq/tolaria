import SwiftUI

struct QuickOpenBar: View {
    @ScaledMetric(relativeTo: .body) private var inputHeight: CGFloat = 32
    @Binding var query: String
    let submit: (String) -> Void
    let cancel: () -> Void
    let removeFilter: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            HStack(spacing: 8) {
                PhosphorMark("magnifying-glass").foregroundStyle(.secondary)
                QuickOpenField(query: $query, submit: submit, removeFilter: removeFilter)
                    .frame(height: max(44, inputHeight))
            }
            .padding(.leading, 16)
            .padding(.trailing, 10)
            .frame(minHeight: 52)
            .librarySurface()
            Button(action: cancel) {
                PhosphorMark("x", size: 20)
                    .frame(width: 52, height: 52)
                    .contentShape(Circle())
            }
            .accessibilityLabel(tr("common.cancel"))
            .buttonStyle(.plain)
            .librarySurface()
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 8)
    }
}

/// Keep UISearchTextField's clear button, input methods and responder chain for result keys.
private struct QuickOpenField: UIViewRepresentable {
    @Binding var query: String
    let submit: (String) -> Void

    let removeFilter: () -> Void

    func makeUIView(context: Context) -> SearchInput {
        let field = SearchInput()
        field.placeholder = tr("noteList.searchAction")
        field.accessibilityLabel = field.placeholder
        field.accessibilityTraits.insert(.searchField)
        field.returnKeyType = .search
        field.autocorrectionType = .no
        field.autocapitalizationType = .none
        field.font = .preferredFont(forTextStyle: .body)
        field.adjustsFontForContentSizeCategory = true
        field.borderStyle = .none
        field.backgroundColor = .clear
        field.leftView = nil
        field.clearButtonMode = .whileEditing
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        field.delegate = field
        field.addTarget(field, action: #selector(SearchInput.changed), for: .editingChanged)
        return field
    }

    func updateUIView(_ field: SearchInput, context: Context) {
        field.input = $query
        field.submit = submit
        field.removeFilter = removeFilter
        if field.markedTextRange == nil && field.text != query { field.text = query }
    }
}

private final class SearchInput: UISearchTextField, UISearchTextFieldDelegate {
    var input: Binding<String>?
    var submit: ((String) -> Void)?
    var removeFilter: (() -> Void)?

    override func deleteBackward() {
        if markedTextRange == nil && !hasText { removeFilter?() }
        super.deleteBackward()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self, window != nil else { return }
            becomeFirstResponder()
        }
    }

    @objc func changed() { input?.wrappedValue = text ?? "" }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        guard markedTextRange == nil else { return false }
        submit?(text ?? "")
        return false
    }
}
