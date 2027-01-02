import SwiftUI

struct FileExclusionSettings: View {
    @Binding var text: String
    @Binding var files: AllNotesFiles
    @FocusState private var editing: Bool

    var body: some View {
        Section {
            TextField(tr("mobile.native.excludeFiles"), text: $text, axis: .vertical)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .lineLimit(1...4)
                .focused($editing)
                .accessibilityIdentifier("primaryList.exclusions")
            Button(tr("mobile.native.resetFiles")) {
                editing = false
                text = ""
                files = AllNotesFiles()
            }
            .disabled(text.isEmpty && files == AllNotesFiles())
            .accessibilityIdentifier("primaryList.resetFiles")
        } header: {
            SettingsHeading(tr("mobile.native.excludeFiles"))
        } footer: {
            Text(tr("mobile.native.excludeFilesHelp"))
        }
    }
}
