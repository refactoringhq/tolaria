import SwiftUI

struct UndoNotice: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Group {
            if let feedback = model.feedback {
                notice(feedback)
                    .id(feedback.id)
                    .transition(reduced ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    .task {
                        UIAccessibility.post(notification: .announcement, argument: tr(feedback.key))
                        try? await Task.sleep(for: .seconds(voiceOver ? 12 : 5))
                        if !Task.isCancelled, model.feedback?.id == feedback.id { model.feedback = nil }
                    }
            }
        }
        .padding(.horizontal)
        .padding(.bottom, 54)
        .animation(reduced ? .easeOut(duration: 0.15) : .snappy(duration: 0.32), value: model.feedback?.id)
    }

    private func notice(_ feedback: VaultFeedback) -> some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 18))
        return layout {
            Text(tr(feedback.key)).font(.subheadline.weight(.medium))
            Button {
                guard model.feedback?.id == feedback.id else { return }
                model.undo(notice: feedback.id)
            } label: {
                Text(tr("command.note.undo"))
                    .font(.subheadline.bold())
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .disabled(model.busy)
            .accessibilityIdentifier("workspace.undo")
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 3)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: .black.opacity(0.10), radius: 8, y: 3)
    }
}
