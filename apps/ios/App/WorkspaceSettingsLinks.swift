import SwiftUI

struct WorkspaceSettingsLinks: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Section {
            if model.active != nil {
                NavigationLink {
                    PrimaryListDestination(scope: .all)
                        .navigationBarBackButtonHidden()
                } label: {
                    SettingsLabel(tr("mobile.native.vaultContent"), "files", Phosphor.color("#155dff"))
                }
                .accessibilityIdentifier("settings.vaultContent")
                NavigationLink { WritingWorkflowSettings() } label: {
                    SettingsLabel(tr("mobile.native.writingWorkflow"), "clock-counter-clockwise",
                                  Phosphor.color("#d47200"))
                }
                .accessibilityIdentifier("settings.writingWorkflow")
            }
            ExportFolderLink()
        } header: {
            SettingsHeading(tr("mobile.native.workspace"))
        }
    }
}

/// Keep a narrow reading width on iPad. Large text gets the full system form.
struct SettingsSheetSize: ViewModifier {
    @Environment(\.dynamicTypeSize) private var typeSize
    let enabled: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if #available(iOS 18.0, *), enabled {
            content.presentationSizing(SettingsSize(wide: typeSize >= .xxLarge))
        } else {
            content
        }
    }

    @available(iOS 18.0, *)
    private struct SettingsSize: PresentationSizing {
        let wide: Bool

        func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
            let form = FormPresentationSizing.form.proposedSize(for: root, context: context)
            let page = PagePresentationSizing.page.proposedSize(for: root, context: context)
            let width = wide ? form.width : form.width.map { min($0, 460) }
            return ProposedViewSize(width: width, height: page.height)
        }
    }
}
