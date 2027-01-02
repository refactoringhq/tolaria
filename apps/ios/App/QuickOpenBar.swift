import SwiftUI

struct QuickOpenBar: View {
    @Environment(\.colorScheme) private var scheme
    @ScaledMetric(relativeTo: .body) private var inputHeight: CGFloat = 32
    @Binding var query: String
    let submit: (String) -> Void
    let cancel: () -> Void
    let removeFilter: () -> Void
    let focusRevision: Int

    private var fieldFill: Color {
        scheme == .dark ? Color(uiColor: .tertiarySystemGroupedBackground) : Color(uiColor: .secondarySystemBackground)
    }

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                PhosphorMark("magnifying-glass", size: 18).foregroundStyle(.secondary)
                QuickOpenField(query: $query, submit: submit, removeFilter: removeFilter, focusRevision: focusRevision)
                    .frame(height: max(44, inputHeight))
            }
            .padding(.leading, 14)
            .padding(.trailing, 8)
            .frame(minHeight: 44)
            .background(fieldFill, in: Capsule())
            .overlay {
                Capsule().strokeBorder(Color(uiColor: .separator).opacity(0.42), lineWidth: 0.75)
            }
            QuickOpenCloseButton(action: cancel)
        }
        .padding(.horizontal, 14)
        .padding(.top, 10)
        .padding(.bottom, 4)
    }
}

private struct QuickOpenCloseButton: View {
    @Environment(\.colorScheme) private var scheme
    let action: () -> Void

    private var fill: Color {
        scheme == .dark ? Color(uiColor: .tertiarySystemGroupedBackground) : Color(uiColor: .systemBackground)
    }

    var body: some View {
        Button(action: action) {
            PhosphorMark("x", size: 18)
                .foregroundStyle(.primary)
                .frame(width: 44, height: 44)
                .background(fill, in: Circle())
                .overlay {
                    Circle().strokeBorder(Color(uiColor: .separator).opacity(0.42), lineWidth: 0.75)
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("common.cancel"))
    }
}

/// Keep UISearchTextField's clear button, input methods and responder chain for result keys.
private struct QuickOpenField: UIViewRepresentable {
    @Binding var query: String
    let submit: (String) -> Void
    let removeFilter: () -> Void
    let focusRevision: Int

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
        field.leftViewMode = .never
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
        if field.focusRevision != focusRevision {
            field.focusRevision = focusRevision
            if !UIAccessibility.isVoiceOverRunning { field.requestFocus() }
        }
    }
}

private final class SearchInput: UISearchTextField, UISearchTextFieldDelegate {
    var input: Binding<String>?
    var submit: ((String) -> Void)?
    var removeFilter: (() -> Void)?
    var focusRevision = 0

    override func leftViewRect(forBounds bounds: CGRect) -> CGRect { .zero }

    override func textRect(forBounds bounds: CGRect) -> CGRect {
        trimLeading(super.textRect(forBounds: bounds), in: bounds)
    }

    override func editingRect(forBounds bounds: CGRect) -> CGRect {
        trimLeading(super.editingRect(forBounds: bounds), in: bounds)
    }

    override func placeholderRect(forBounds bounds: CGRect) -> CGRect {
        trimLeading(super.placeholderRect(forBounds: bounds), in: bounds)
    }

    private func trimLeading(_ rect: CGRect, in bounds: CGRect) -> CGRect {
        if effectiveUserInterfaceLayoutDirection == .rightToLeft {
            return CGRect(x: rect.minX, y: rect.minY, width: max(0, bounds.width - rect.minX), height: rect.height)
        }
        return CGRect(x: 0, y: rect.minY, width: max(0, rect.maxX), height: rect.height)
    }

    override func deleteBackward() {
        if markedTextRange == nil && !hasText { removeFilter?() }
        super.deleteBackward()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil else { return }
        requestFocus()
    }

    func requestFocus() {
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
