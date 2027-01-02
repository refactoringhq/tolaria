import SwiftUI

struct WorkspaceSettingsLinks: View {
    @Environment(Workspace.self) private var model
    @State private var content = false

    var body: some View {
        Section {
            if model.active != nil {
                Button { content = true } label: {
                    HStack {
                        SettingsLabel(tr("mobile.native.vaultContent"), "gear-six", .blue)
                        Spacer()
                        PhosphorMark("caret-right", size: 15).foregroundStyle(.secondary)
                    }
                }
                .foregroundStyle(.primary)
                .accessibilityIdentifier("settings.vaultContent")
                NavigationLink { WritingWorkflowSettings() } label: {
                    SettingsLabel(tr("mobile.native.writingWorkflow"), "pencil-line", .orange)
                }
                .accessibilityIdentifier("settings.writingWorkflow")
            }
            ExportFolderLink()
        } header: {
            SettingsHeading(tr("mobile.native.workspace"))
        }
        .sheet(isPresented: $content) {
            PrimaryListSettings(scope: .all).workspaceSheet()
        }
    }
}

/// Keep form width on a regular iPad and borrow the native page height for long settings lists.
struct SettingsSheetSize: ViewModifier {
    let enabled: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if #available(iOS 18.0, *), enabled {
            content.presentationSizing(SettingsSize())
        } else {
            content
        }
    }

    @available(iOS 18.0, *)
    private struct SettingsSize: PresentationSizing {
        func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
            let form = FormPresentationSizing.form.proposedSize(for: root, context: context)
            let page = PagePresentationSizing.page.proposedSize(for: root, context: context)
            return ProposedViewSize(width: form.width, height: page.height)
        }
    }
}
