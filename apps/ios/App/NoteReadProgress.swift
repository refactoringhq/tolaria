import SwiftUI

struct NoteReadProgress: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let request = model.readRequest, request.waiting {
            DelayedReadNotice(request: request)
                .id(ObjectIdentifier(request))
        }
    }
}

private struct DelayedReadNotice: View {
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    let request: NoteReadRequest
    @State private var visible = false

    var body: some View {
        HStack(spacing: 12) {
            ProgressView().accessibilityHidden(true)
            Text(tr("mobile.editor.loading"))
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
            Button(tr("common.cancel")) { request.cancel() }
                .font(.subheadline.weight(.semibold))
                .frame(minWidth: 44, minHeight: 44)
                .accessibilityIdentifier("note.read.cancel")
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
            guard !Task.isCancelled, request.waiting else { return }
            UIAccessibility.post(notification: .announcement, argument: tr("mobile.editor.loading"))
            withAnimation(reducedMotion ? nil : .easeOut(duration: 0.15)) { visible = true }
        }
    }
}
