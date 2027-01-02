import SwiftUI
import UniformTypeIdentifiers

struct FeedbackEditor: View {
    @Binding var text: String
    @State private var saving = false
    @State private var failure: String?

    var body: some View {
        let document = FeedbackDraft.markdown(text).map(FeedbackDocument.init(bytes:))
        Form {
            Section {
                TextEditor(text: $text)
                    .frame(minHeight: 160)
                    .accessibilityLabel(tr("mobile.native.feedbackPrompt"))
                    .accessibilityIdentifier("feedback.draft")
                Text(verbatim: "\(text.count.formatted()) / \(FeedbackDraft.limit.formatted())")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(text.count > FeedbackDraft.limit ? Color.red : Color.secondary)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            } header: {
                Text(tr("mobile.native.feedbackPrompt"))
            } footer: {
                Text(tr("mobile.native.feedbackPrivacy"))
            }
            if let failure {
                Section {
                    Text(tr("save.error.failed").replacingOccurrences(of: "{error}", with: failure))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(tr("mobile.native.draftFeedback"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.save")) {
                    failure = nil
                    saving = true
                }
                .disabled(document == nil)
                .accessibilityIdentifier("feedback.save")
            }
        }
        .fileExporter(isPresented: $saving, document: document, contentType: FeedbackDocument.markdown,
                      defaultFilename: tr("mobile.native.draftFeedback")) { result in
            if case .failure(let error) = result, (error as? CocoaError)?.code != .userCancelled {
                failure = error.localizedDescription
            }
        }
    }
}

private struct FeedbackDocument: FileDocument {
    static var markdown: UTType { UTType(filenameExtension: "md") ?? .plainText }
    static var readableContentTypes: [UTType] { [markdown] }
    let bytes: Data

    init(bytes: Data) { self.bytes = bytes }

    init(configuration: ReadConfiguration) throws {
        throw CocoaError(.fileReadUnsupportedScheme)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }
}
