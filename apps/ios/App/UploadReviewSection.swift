import SwiftUI
import TolariaGit

struct PendingUpload {
    let vault: String
    let review: GitUploadReview
    let message: String?
    let sync: Bool
}

struct UploadReviewSection: View {
    @Environment(Workspace.self) private var model
    @State private var confirming = false
    let request: PendingUpload

    var body: some View {
        Section(tr("mobile.native.privateFiles")) {
            Text(tr("mobile.native.uploadWarning")).font(.subheadline)
            ForEach(request.review.paths, id: \.self) { path in
                Label(path, systemImage: "lock.doc")
            }
            Button(tr("mobile.native.uploadConfirm")) { confirming = true }
                .disabled(model.busy)
                .confirmationDialog(tr("mobile.native.privateFiles"), isPresented: $confirming) {
                    Button(tr("mobile.native.uploadConfirm")) {
                        guard model.active?.id == request.vault else { return }
                        model.runGit(message: request.message, sync: request.sync, approval: request.review)
                    }
                } message: { Text(tr("mobile.native.uploadWarning")) }
        }
        .id(request.review.paths)
    }
}
