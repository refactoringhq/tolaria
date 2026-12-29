import SwiftUI

struct NoteReadProgress: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let id = model.listRequests.pendingCreation {
            DelayedNoteNotice(message: tr("command.note.newNote"), cancelID: "note.create.cancel",
                              waiting: { model.listRequests.pendingCreation == id },
                              cancel: { model.listRequests.cancelCreation(id) })
                .id(id)
        } else if let request = model.readRequest, request.waiting {
            DelayedNoteNotice(message: tr("mobile.editor.loading"), cancelID: "note.read.cancel",
                              waiting: { request.waiting }, cancel: { request.cancel() })
                .id(ObjectIdentifier(request))
        }
    }
}

private struct DelayedNoteNotice: View {
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    let message: String
    let cancelID: String
    let waiting: () -> Bool
    let cancel: () -> Void
    @State private var visible = false

    var body: some View {
        HStack(spacing: 12) {
            ProgressView().accessibilityHidden(true)
            Text(message)
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
            Button(tr("common.cancel"), action: cancel)
                .font(.subheadline.weight(.semibold))
                .frame(minWidth: 44, minHeight: 44)
                .accessibilityIdentifier(cancelID)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: .black.opacity(0.10), radius: 8, y: 3)
        .padding(12)
        .motionProbe(.loading)
        .opacity(visible ? 1 : 0)
        .allowsHitTesting(visible)
        .accessibilityHidden(!visible)
        .task {
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled, waiting() else { return }
            UIAccessibility.post(notification: .announcement, argument: message)
            withAnimation(reducedMotion ? nil : .easeOut(duration: 0.15)) { visible = true }
        }
    }
}
