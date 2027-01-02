import SwiftUI

struct PicturePreview: View {
    @State private var controls = LocalPicture.Controls()
    let snapshot: AssetSnapshot
    let asset: AssetReference
    let rotation: PreviewRotation
    let retry: () -> Void

    var body: some View {
        if let image = snapshot.image {
            GeometryReader { area in
                let horizontal = area.size.height < 350 && area.size.width >= 460
                let layout = horizontal ? AnyLayout(HStackLayout(spacing: 18)) : AnyLayout(VStackLayout(spacing: 16))
                layout {
                    LocalPicture(image: image, label: asset.name, rotation: rotation, controls: controls)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .clipShape(.rect(cornerRadius: 15))
                    ViewThatFits(in: .vertical) {
                        details.fixedSize(horizontal: false, vertical: true)
                        ScrollView { details }
                    }
                    .frame(width: horizontal ? area.size.width * 0.41 : nil)
                    .frame(maxHeight: horizontal ? .infinity : area.size.height * 0.49)
                    .layoutPriority(1)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(Color(uiColor: .systemGroupedBackground))
        } else {
            FileRetry(retry: retry)
        }
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 10) {
            let path = asset.path.replacingOccurrences(of: "/", with: " / ")
            Text(verbatim: path + " · " + tr("mobile.native.imageReadOnly"))
                .font(.footnote)
                .foregroundStyle(.secondary)
                .lineLimit(2)
                .truncationMode(.middle)
                .padding(.horizontal, 4)
                .accessibilityIdentifier("file.image.path")
            VStack(spacing: 0) {
                Button(action: controls.toggle) {
                    action(controls.zoomed ? "mobile.native.imageFit" : "mobile.native.imageZoomDouble",
                           icon: "magnifying-glass")
                }
                .accessibilityIdentifier("file.image.zoom")
                Divider().padding(.leading, 44)
                ShareLink(item: snapshot.file.url) {
                    action("mobile.native.imageShare", icon: "file-arrow-down")
                }
                .accessibilityIdentifier("file.share")
            }
            .buttonStyle(.plain)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 16))
        }
    }

    private func action(_ key: String, icon: String) -> some View {
        HStack(spacing: 12) {
            PhosphorMark(icon, size: 19).foregroundStyle(Color.accentColor)
            Text(verbatim: tr(key))
                .font(.callout)
                .multilineTextAlignment(.leading)
                .foregroundStyle(.primary)
            Spacer(minLength: 0)
            PhosphorMark("caret-right", size: 14).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .frame(minHeight: 50)
        .contentShape(Rectangle())
    }
}
