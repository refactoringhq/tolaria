import SwiftUI

/// The same columns for a field, linked note, or insertion action in a Properties form.
struct InspectorLabelStyle: LabelStyle {
    @ScaledMetric private var iconWidth = 24.0

    static let insets = EdgeInsets(top: 0, leading: 14, bottom: 0, trailing: 14)

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 9) {
            configuration.icon.frame(width: iconWidth, height: iconWidth)
            configuration.title
        }
    }
}

struct InspectorFilenameRow: View {
    let path: String
    let edit: () -> Void

    var body: some View {
        let name = tr("noteList.rename.nameLabel")
        let filename = FileAction.rename(path, folder: false).filename
        Button(action: edit) {
            LabeledContent {
                Text(verbatim: filename)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                    .truncationMode(.middle)
            } label: {
                Label {
                    Text(name).foregroundStyle(.primary)
                } icon: {
                    PhosphorMark("file-text").foregroundStyle(.tint)
                }
                .labelStyle(InspectorLabelStyle())
            }
            .frame(minHeight: 46)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(filename)
        .accessibilityHint(tr("editor.filename.rename"))
        .accessibilityIdentifier("inspector.filename")
    }
}
