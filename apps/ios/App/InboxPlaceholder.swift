import SwiftUI

struct InboxPlaceholder: View {
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.colorScheme) private var scheme
    @ScaledMetric(relativeTo: .subheadline) private var measure: CGFloat = 255

    var body: some View {
        if UIDevice.current.userInterfaceIdiom == .pad && model.library.awaitingFirstNote {
            if width == .regular {
                // In a split workspace the detail column owns the first-note actions.
                Text(tr("mobile.native.emptyInboxList"))
                    .font(.system(.subheadline).weight(.regular))
                    .foregroundStyle(.libraryDetail)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .padding(.top, typeSize.isAccessibilitySize ? 112 : 76)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .allowsHitTesting(false)
            } else {
                FirstNoteWelcome()
            }
        } else {
            InboxComposition(inList: true) { cleared }
        }
    }

    private var blue: Color { Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF") }

    private var cleared: some View {
        VStack(spacing: 0) {
            InboxArtwork()
                .padding(.bottom, 12)
            Text(tr("mobile.native.emptyInboxTitle"))
                .font(.title2.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            Text(tr("mobile.native.emptyInboxBody"))
                .font(.subheadline)
                .lineSpacing(3)
                .foregroundStyle(scheme == .dark ? Color.secondary : Phosphor.color("#626574"))
                .frame(maxWidth: measure)
                .padding(.top, 6)
            Button { model.create() } label: {
                Text(tr("mobile.native.browseNote"))
                    .font(.subheadline.weight(.medium))
                    .padding(.horizontal, 18)
                    .frame(minWidth: 102, minHeight: 44)
                    .background(blue.opacity(0.09), in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(.borderless)
            .tint(blue)
            .padding(.top, 13)
            .accessibilityIdentifier("inbox.newNote")
            if !model.library.awaitingFirstNote {
                Button(tr("sidebar.nav.allNotes")) { model.show(.all) }
                    .font(.subheadline)
                    .buttonStyle(.borderless)
                    .frame(minHeight: 44)
            }
        }
    }
}

struct FirstNoteWelcome: View {
    @Environment(Workspace.self) private var model
    @Environment(\.tabletEditorWidth) private var editorWidth
    @ScaledMetric(relativeTo: .subheadline) private var caption: CGFloat = 14

    var body: some View {
        InboxComposition(inList: editorWidth == nil) {
            VStack(spacing: 0) {
                TolariaDrop().fill(Phosphor.color("#155DFF"), style: FillStyle(eoFill: true))
                    .frame(width: 44, height: 60)
                    .accessibilityHidden(true)
                    .padding(.bottom, 23)
                Text(tr("mobile.native.newVaultReady"))
                    .font(.title3.weight(.semibold))
                    .accessibilityAddTraits(.isHeader)
                Text(tr("mobile.native.newVaultHint"))
                    .font(.system(size: caption))
                    .foregroundStyle(.libraryDetail)
                    .padding(.top, 7)
                Button { model.create() } label: {
                    HStack(spacing: 7) {
                        PhosphorMark("note-pencil", size: 20)
                        Text(tr("mobile.native.browseNote")).font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 24)
                    .frame(minWidth: 142, minHeight: 44)
                    .background(Phosphor.color("#155DFF"), in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .padding(.top, 18)
                .accessibilityIdentifier("inbox.newNote")
                templates.padding(.top, 6)
            }
        }
    }

    private var templates: some View {
        let options = model.typeCatalog.templates
        return Menu {
            Button(tr("mobile.native.browseNote"), phosphor: "note-pencil") { model.create() }
            Divider()
            if options.isEmpty {
                Text(tr("mobile.native.noTemplates"))
            } else {
                ForEach(options) { type in
                    Button(type.name, phosphor: "file-text") { model.create(type: type.name) }
                }
                Divider()
            }
            Button(tr("mobile.native.browseType"), phosphor: "plus") { model.presented = .newType }
        } label: {
            Text(tr("mobile.native.browseTemplates"))
                .font(.subheadline.weight(.medium))
                .frame(minHeight: 44)
        }
        .accessibilityIdentifier("inbox.templates")
    }
}

/// A short window or an accessibility text size may need scrolling. Keep
/// unused space transparent to pull-to-sync when the complete state fits.
private struct InboxComposition<Content: View>: View {
    let inList: Bool
    @ViewBuilder let content: () -> Content

    var body: some View {
        ViewThatFits(in: .vertical) {
            message
                .padding(.top, inList ? 60 : 12)
                .padding(.bottom, inList ? 120 : 76)
            ScrollView {
                message.padding(.vertical, 16)
            }
            .padding(.top, inList ? 64 : 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var message: some View {
        content()
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: 340)
            .padding(.horizontal, 20)
            .frame(maxWidth: .infinity)
    }
}
