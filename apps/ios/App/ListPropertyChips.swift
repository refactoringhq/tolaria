import SwiftUI

struct ListPropertyChips: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    let note: Note
    let keys: [String]

    var body: some View {
        let chips = model.listPreferences.chips(
            for: note, keys: keys, library: model.library, definitions: model.definitions
        )
        if !chips.isEmpty {
            PropertyFlow(stacked: textSize.isAccessibilitySize) {
                ForEach(chips.indices, id: \.self) { index in
                    let chip = chips[index]
                    let tint = Phosphor.color(chip.tone)
                    Text(verbatim: chip.label)
                        .font(.caption.weight(.medium))
                        .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 3)
                        .foregroundStyle(.primary)
                        .background(tint.opacity(0.15), in: Capsule())
                }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

private struct PropertyFlow: Layout {
    let stacked: Bool
    private let gap: CGFloat = 5

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(subviews, proposal: proposal, origin: nil)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        _ = arrange(subviews, proposal: ProposedViewSize(bounds.size), origin: bounds.origin)
    }

    private func arrange(_ items: Subviews, proposal: ProposedViewSize, origin: CGPoint?) -> CGSize {
        var offset = CGPoint.zero
        var width: CGFloat = 0
        var bottom: CGFloat = 0
        let child = ProposedViewSize(width: proposal.width, height: nil)
        for item in items {
            let size = item.sizeThatFits(child)
            let wraps = offset.x + size.width > (proposal.width ?? .infinity)
            if offset.x > 0, stacked || wraps { offset = CGPoint(x: 0, y: bottom + gap) }
            if let origin {
                let position = CGPoint(x: origin.x + offset.x, y: origin.y + offset.y)
                item.place(at: position, anchor: .topLeading, proposal: child)
            }
            width = max(width, offset.x + size.width)
            bottom = max(bottom, offset.y + size.height)
            offset.x += size.width + gap
        }
        return CGSize(width: width, height: bottom)
    }
}
