import SwiftUI
import TolariaGit

struct ReviewedCommit {
    let message: String
    let selection: GitCommitSelection

    var partialPaths: Set<String>? { selection.isComplete ? nil : selection.paths }
}

struct PendingUpload {
    let vault: String
    let review: GitUploadReview
    let commit: ReviewedCommit?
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
                Label(path, phosphor: "file-lock")
            }
            Button(tr("mobile.native.uploadConfirm")) { confirming = true }
                .disabled(model.busy)
                .confirmationDialog(tr("mobile.native.privateFiles"), isPresented: $confirming) {
                    Button(tr("mobile.native.uploadConfirm")) {
                        guard model.active?.id == request.vault else { return }
                        model.runGit(commit: request.commit, sync: request.sync, approval: request.review)
                    }
                } message: { Text(tr("mobile.native.uploadWarning")) }
        }
        .id(request.review.paths)
    }
}
