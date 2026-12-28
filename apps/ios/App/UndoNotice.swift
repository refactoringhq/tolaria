import SwiftUI

struct UndoNotice: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.dynamicTypeSize) private var size

    var inline = false

    private var renameAction: String {
        tr("command.note.undoAction").replacingOccurrences(of: "{action}", with: tr("noteList.rename.confirm"))
    }

    var body: some View {
        Group {
            if let feedback = model.feedback {
                content(feedback)
                    .id(feedback.id)
                    .transition(reduced || inline ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    .task {
                        let announcement = inline ? renameAction : tr(feedback.key)
                        UIAccessibility.post(notification: .announcement, argument: announcement)
                        try? await Task.sleep(for: .seconds(voiceOver || (inline && size.isAccessibilitySize) ? 12 : 5))
                        if !Task.isCancelled, model.feedback?.id == feedback.id { model.feedback = nil }
                    }
            }
        }
        .padding(.horizontal, inline ? 0 : nil)
        .padding(.bottom, inline ? 0 : 54)
        .animation(reduced ? .easeOut(duration: 0.15) : .snappy(duration: 0.32), value: model.feedback?.id)
    }

    @ViewBuilder private func content(_ feedback: VaultFeedback) -> some View {
        if inline {
            undo(feedback) {
                ViewThatFits(in: .horizontal) {
                    Text(renameAction).fixedSize()
                    Text(renameAction).font(.footnote.weight(.semibold)).fixedSize()
                    Text(tr("command.note.undo")).fixedSize()
                    PhosphorMark("arrow-u-up-left", size: 22)
                }
                .foregroundStyle(.tint)
            }
            .accessibilityLabel(renameAction)
        } else {
            notice(feedback)
        }
    }

    private func undo<Label: View>(_ feedback: VaultFeedback, @ViewBuilder label: () -> Label) -> some View {
        Button {
            guard model.feedback?.id == feedback.id else { return }
            model.undo(notice: feedback.id)
        } label: {
            label()
                .font(.subheadline.bold())
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .disabled(model.busy)
        .accessibilityIdentifier("workspace.undo")
    }

    private func notice(_ feedback: VaultFeedback) -> some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 18))
        return layout {
            Text(tr(feedback.key)).font(.subheadline.weight(.medium))
            undo(feedback) { Text(tr("command.note.undo")) }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 3)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: .black.opacity(0.10), radius: 8, y: 3)
    }
}

extension Workspace {
    func showsRenameInHeader(compact: Bool) -> Bool {
        guard let path = feedback?.renamedNote, let editor = visibleEditor(compact: compact) else { return false }
        return !editor.raw && !editor.inspector && editor.note.path == path
    }
}
