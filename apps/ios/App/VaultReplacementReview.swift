import SwiftUI

struct VaultReplacementReview: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.verticalSizeClass) private var height
    let flow: VaultReplacementSession
    let review: VaultReplacement
    @State private var selected: Set<String>
    @State private var wide = false
    @State private var confirming = false

    init(flow: VaultReplacementSession, review: VaultReplacement) {
        self.flow = flow
        self.review = review
        _selected = State(initialValue: Set(review.changes.map(\.path)))
    }

    private var inlineControls: Bool { typeSize.isAccessibilitySize || height == .compact }

    private var summary: String {
        tr("mobile.native.replaceCount")
            .replacingOccurrences(of: "{matches}", with: review.count(in: selected).formatted())
            .replacingOccurrences(of: "{notes}", with: selected.count.formatted())
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                Text(verbatim: flow.scope.title)
                    .font(.subheadline.weight(.medium))
                Text(tr("mobile.native.replaceHint"))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                ForEach(review.changes) { change in
                    VaultReplacementDiff(wide: wide, change: change, checked: selected.contains(change.path)) {
                        if !selected.insert(change.path).inserted { selected.remove(change.path) }
                    }
                }
                if inlineControls { actions }
            }
            .padding(16)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .onGeometryChange(for: Bool.self) { $0.size.width >= 510 } action: { wide = $0 }
        .safeAreaInset(edge: .bottom) {
            if !inlineControls {
                actions
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(.bar)
            }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(tr("menu.edit"), action: flow.edit)
                    .accessibilityIdentifier("replace.edit")
            }
        }
    }

    private var actions: some View {
        VStack(spacing: 8) {
            Text(verbatim: summary)
                .font(.subheadline.weight(.medium))
                .monospacedDigit()
                .accessibilityIdentifier("replace.count")
            Button { confirming = true } label: {
                Text(tr("mobile.native.replaceApply"))
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 34)
            }
            .buttonStyle(.borderedProminent)
            .buttonBorderShape(.roundedRectangle(radius: 13))
            .disabled(selected.isEmpty || !model.canApplySelection)
            .accessibilityIdentifier("replace.apply")
            .alert(tr("mobile.native.replaceConfirm"), isPresented: $confirming) {
                Button(tr("common.cancel"), role: .cancel) {}
                    .accessibilityIdentifier("replace.dismissConfirmation")
                Button(tr("editor.find.replace"), role: .destructive) { flow.apply(selected, in: model) }
                    .accessibilityIdentifier("replace.confirm")
            } message: {
                Text(verbatim: summary + "\n" + tr("mobile.native.replaceUndo"))
            }
        }
    }
}

private struct VaultReplacementDiff: View {
    let wide: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    let change: VaultReplacement.Change
    let checked: Bool
    let toggle: () -> Void

    private var columns: AnyLayout {
        if wide && typeSize <= .xLarge {
            return AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        }
        return AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(action: toggle) {
                HStack(spacing: 10) {
                    PhosphorMark(checked ? "check-circle" : "circle", size: 23, filled: checked)
                        .foregroundStyle(checked ? Color.accentColor : Color.secondary)
                    Text(verbatim: change.path)
                        .font(.subheadline.weight(.medium))
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Text(change.count.formatted()).font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
                }
                .padding(.horizontal, 12)
                .frame(minHeight: 46)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 13))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(checked ? .isSelected : [])
            .accessibilityIdentifier("replace.select." + change.path)
            columns {
                snippet("mobile.git.pulseBefore", content: change.lines.map(\.before), tint: .red)
                snippet("mobile.git.pulseAfter", content: change.lines.map(\.after), tint: .green)
            }
        }
    }

    private func snippet(_ key: String, content: [String], tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(tr(key)).font(.subheadline.weight(.semibold))
            Text(verbatim: content.joined(separator: "\n"))
                .font(.callout)
                .frame(maxWidth: .infinity, minHeight: 22, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(10)
                .background(tint.opacity(0.12), in: .rect(cornerRadius: 10))
        }
    }
}
