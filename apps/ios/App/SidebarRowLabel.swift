import SwiftUI

/// A split sidebar already shows the destination alongside the selection.
struct SidebarRowLabel<Icon: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let title: String
    var detail: String?
    let count: Int
    let selected: Bool
    let split: Bool
    @ViewBuilder let icon: () -> Icon

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if typeSize.isAccessibilitySize {
                name.lineLimit(3)
                subtitle
                HStack(spacing: 8) {
                    mark
                    total.minimumScaleFactor(0.7)
                    Spacer(minLength: 0)
                    accessory
                }
            } else {
                HStack(spacing: split ? 8 : 14) {
                    mark
                    VStack(alignment: .leading, spacing: 2) {
                        standardLabel
                        subtitle
                    }
                    accessory
                }
            }
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder private var subtitle: some View {
        if let detail {
            Text(detail).font(.caption).foregroundStyle(.libraryDetail)
                .lineLimit(1).truncationMode(.middle)
        }
    }

    private var mark: some View {
        icon().frame(minWidth: 24).accessibilityHidden(true)
    }

    @ViewBuilder private var accessory: some View {
        if !split {
            if selected {
                PhosphorMark("check", size: 17).foregroundStyle(.tint)
            } else {
                PhosphorMark("caret-right", size: 15).foregroundStyle(.tertiary)
            }
        }
    }

    private var standardLabel: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 0) {
                name.fixedSize(horizontal: true, vertical: false)
                Spacer(minLength: 5)
                total
            }
            VStack(alignment: .leading, spacing: 2) {
                name.lineLimit(2)
                total
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var name: some View {
        Text(title).font(.body)
            .fontWeight(split && selected ? .semibold : .regular)
            .foregroundStyle(split && selected ? Color.accentColor : .primary)
    }

    private var total: some View {
        Text(count, format: .number)
            .font(.subheadline.monospacedDigit())
            .foregroundStyle(.libraryDetail)
            .lineLimit(1)
            .fixedSize(horizontal: !typeSize.isAccessibilitySize, vertical: false)
    }
}
