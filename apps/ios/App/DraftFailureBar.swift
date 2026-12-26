import SwiftUI

struct DraftFailureBar: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession

    var body: some View {
        VStack(spacing: 8) {
            Label(tr(editor.hasConflict ? "editor.banner.conflict" : "mobile.vaults.saveFailed"),
                  systemImage: "exclamationmark.triangle")
                .foregroundStyle(.red)
            HStack(spacing: 20) {
                Button(tr("pulse.retry")) { model.perform { model.retryDestination(for: editor) } }
                if editor.hasConflict {
                    Button(tr("mobile.sync.keepBoth"), action: keepBoth)
                        .accessibilityIdentifier("note.keepBoth")
                        .buttonStyle(.borderedProminent)
                }
            }
        }
        .font(.footnote.weight(.medium))
        .disabled(model.busy)
        .padding(10)
        .frame(maxWidth: .infinity)
        .background(.bar)
    }

    private func keepBoth() {
        model.perform(recovering: editor) {
            try await model.reload()
            model.retryDestination(for: editor)
            model.history.visit(Location(scope: model.scope, path: editor.note.path, archived: model.showArchived))
        }
    }
}
