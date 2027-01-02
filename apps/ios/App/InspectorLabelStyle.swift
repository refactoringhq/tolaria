import SwiftUI

/// The same columns for a field, linked note, or insertion action in a Properties form.
struct InspectorLabelStyle: LabelStyle {
    @ScaledMetric private var iconWidth = 20.0

    @MainActor static var insets: EdgeInsets {
        let edge: CGFloat = UIDevice.current.userInterfaceIdiom == .pad ? 12 : 15
        return EdgeInsets(top: 0, leading: edge, bottom: 0, trailing: edge)
    }

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 9) {
            // Phosphor artwork stops growing at XXXL. Keep the column proportional to it.
            configuration.icon
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .frame(width: min(iconWidth, 34), height: min(iconWidth, 34))
            configuration.title
        }
    }
}

/// Keep short values on the same line. When either column runs out of space,
/// give the value the full row width, including the space below the icon.
struct InspectorValueRow<Icon: View, Value: View>: View {
    @Environment(\.dynamicTypeSize) private var textSize
    @ScaledMetric private var iconWidth = 20.0
    let name: String
    var expanded: Bool?
    @ViewBuilder let icon: () -> Icon
    @ViewBuilder let value: () -> Value

    var body: some View {
        ViewThatFits(in: .horizontal) {
            if !textSize.isAccessibilitySize {
                HStack(spacing: 0) {
                    heading.fixedSize()
                    Spacer(minLength: 8)
                    value().fixedSize()
                    disclosure
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 0) {
                    heading
                    Spacer(minLength: 0)
                    disclosure
                }
                value()
                    .padding(.leading, textSize.isAccessibilitySize ? 0 : min(iconWidth, 34) + 9)
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 9)
        }
        .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
        .contentShape(Rectangle())
    }

    private var heading: some View {
        Label {
            Text(verbatim: name).foregroundStyle(.primary)
        } icon: {
            icon().accessibilityHidden(true)
        }
        .labelStyle(InspectorLabelStyle())
    }

    @ViewBuilder private var disclosure: some View {
        if let expanded {
            PhosphorMark("caret-up-down", size: 15)
                .foregroundStyle(expanded ? Color.inspectorAction : .libraryDetail)
                .padding(.leading, 6)
        }
    }
}

extension Color {
    static var inspectorAction: Color {
        Color(uiColor: UIColor { traits in
            let colors = traits.modifyingTraits { $0.accessibilityContrast = .high }
            return UIColor.systemBlue.resolvedColor(with: colors)
        })
    }
}

struct InspectorActionLabel: View {
    let title: String
    let icon: String

    var body: some View {
        Label {
            Text(title).foregroundStyle(Color.inspectorAction)
                .fixedSize(horizontal: false, vertical: true)
        } icon: { PhosphorMark(icon, size: 19).foregroundStyle(Color.inspectorAction) }
        .labelStyle(InspectorLabelStyle())
        .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
        .contentShape(Rectangle())
    }
}

struct InspectorFilenameRow: View {
    let path: String
    let edit: () -> Void

    var body: some View {
        let name = tr("noteList.rename.nameLabel")
        let filename = FileAction.rename(path, folder: false).filename
        Button(action: edit) {
            InspectorValueRow(name: name) {
                PhosphorMark("file-text", size: 19).foregroundStyle(.tint)
            } value: {
                Text(verbatim: filename).foregroundStyle(.libraryDetail)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityValue(filename)
        .accessibilityHint(tr("editor.filename.rename"))
        .accessibilityIdentifier("inspector.filename")
    }
}
