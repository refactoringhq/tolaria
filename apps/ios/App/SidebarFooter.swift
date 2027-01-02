import SwiftUI

/// Keep enough scroll room to uncover the last row, while letting the list show behind the plus.
struct SidebarFooter: View {
    @Environment(Workspace.self) private var model
    let split: Bool

    var body: some View {
        VStack(spacing: 0) {
            BrowseCreateButton(split: split)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .padding(.trailing, split ? 16 : 21)
                .padding(.top, 10)
                .padding(.bottom, split ? 12 : 29)
            if split {
                VStack(spacing: 0) {
                    Divider().padding(.horizontal, 12)
                    settings
                }
                .background(.bar)
            }
        }
    }

    private var settings: some View {
        Button { model.presented = .settings } label: {
            HStack(spacing: 8) {
                PhosphorMark("gear-six", size: 20)
                Text(tr("settings.title")).font(.subheadline)
                Spacer(minLength: 0)
                PhosphorMark(statusIcon, size: 21)
            }
            .padding(.horizontal, 21)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.bottom, 8)
        .accessibilityLabel(tr("settings.title"))
        .accessibilityValue(model.syncStatus)
        .accessibilityIdentifier("sidebar.settings")
    }

    private var statusIcon: String {
        if model.syncing { return "arrows-clockwise" }
        guard model.remoteVault else { return "cloud-slash" }
        if model.uploadReview?.vault == model.active?.id { return "cloud-warning" }
        switch model.syncPresentation {
        case .never: return "cloud"
        case .pending, .committed: return "cloud-arrow-up"
        case .localOnly: return "cloud-slash"
        case .synced: return "cloud-check"
        default: return "cloud-warning"
        }
    }
}
