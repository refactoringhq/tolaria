import SwiftUI

/// These presentation choices follow this device across vaults and Quick Find.
struct ListAppearancePreferences: DynamicProperty {
    @Environment(\.dynamicTypeSize) private var textSize
    @AppStorage("tolaria.library.previewLines") private var lines = 0
    @AppStorage("tolaria.library.showThumbnails") private var images = true

    @MainActor var style: ListPreviewStyle {
        ListPreviewStyle(lines: lines, images: images, tablet: UIDevice.current.userInterfaceIdiom == .pad,
                         accessibilityText: textSize.isAccessibilitySize)
    }

    @MainActor var lineSelection: Binding<Int> {
        Binding(get: { style.lineLimit }, set: { lines = $0 })
    }

    var imageSelection: Binding<Bool> { $images }
}

/// Device preferences only. The editor and reader consume the same immutable snapshot.
struct EditorTypographyPreferences: DynamicProperty {
    @AppStorage("tolaria.editor.family") private var family = MarkdownTypography.Family.system
    @AppStorage("tolaria.editor.pointSize") private var pointSize = Int(MarkdownTypography.bodySize)

    var value: MarkdownTypography { MarkdownTypography(family: family, pointSize: pointSize) }
    var familySelection: Binding<MarkdownTypography.Family> { $family }
    var sizeSelection: Binding<Int> {
        Binding(get: { value.pointSize }, set: { pointSize = $0 })
    }
}

struct ListAppearanceSettings: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var showSample = false
    private var typography = EditorTypographyPreferences()
    private var preferences = ListAppearancePreferences()
    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    var body: some View {
        Section {
            theme
            if tablet { editorOptions } else { listOptions }
        } header: {
            SettingsHeading(tr(tablet ? "mobile.native.editor" : "settings.appearance.title"))
        }
        Section {
            if tablet { listOptions } else { editorOptions }
        } header: {
            SettingsHeading(tr(tablet ? "mobile.native.noteList" : "mobile.native.editor"))
        }
    }

    @ViewBuilder private var editorOptions: some View {
        setting("mobile.native.font", icon: "text-aa", tint: .blue, width: tablet ? 130 : 176) {
            Picker(tr("mobile.native.font"), selection: typography.familySelection) {
                Text(tr("settings.theme.system")).tag(MarkdownTypography.Family.system)
                Text(tr("mobile.native.serif")).tag(MarkdownTypography.Family.serif)
            }
            .accessibilityIdentifier("settings.font")
        }
        let size = tr("mobile.native.pointSize")
            .replacingOccurrences(of: "{size}", with: typography.value.pointSize.formatted())
        Stepper(value: typography.sizeSelection, in: MarkdownTypography.sizes) {
            ViewThatFits(in: .horizontal) {
                HStack {
                    SettingsLabel(tr("mobile.native.textSize"), "text-t", .gray).fixedSize()
                    Spacer(minLength: 0)
                    Text(size).foregroundStyle(.secondary).monospacedDigit().fixedSize()
                }
                VStack(alignment: .leading) {
                    SettingsLabel(tr("mobile.native.textSize"), "text-t", .gray)
                    Text(size).foregroundStyle(.secondary).monospacedDigit()
                }
            }
        }
        .accessibilityIdentifier("settings.textSize")
        .accessibilityLabel(tr("mobile.native.textSize"))
        .accessibilityValue(size)
        .onChange(of: typography.value) { showSample = true }
        if showSample {
            VStack(alignment: .leading, spacing: 6) {
                Text(tr("mobile.native.welcomeInboxTitle"))
                    .font(Font(typography.value.headingFont(1, tablet: tablet)))
                Text(tr("mobile.native.welcomeInboxBody"))
                    .font(Font(typography.value.bodyFont))
            }
            .padding(.vertical, 8)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("settings.editorSample")
        }
    }

    private var theme: some View {
        let system = MobileSettings.Theme.system
        return setting("settings.theme.label", icon: "circle-half", tint: .gray, width: tablet ? 185 : 176) {
            Picker(tr("settings.theme.label"), selection: model.state.binding(\.theme)) {
                if !tablet { Text(tr("settings.theme.system")).tag(system) }
                Text(tr("settings.theme.light")).tag(MobileSettings.Theme.light)
                Text(tr("settings.theme.dark")).tag(MobileSettings.Theme.dark)
                if tablet { Text(tr("settings.theme.system")).tag(system) }
            }
            .accessibilityIdentifier("settings.theme")
        }
        .disabled(!model.state.loaded || model.state.saving)
    }

    @ViewBuilder private var listOptions: some View {
        setting("mobile.native.previewLines", icon: "list-bullets", tint: .teal, width: 126) {
            Picker(tr("mobile.native.previewLines"), selection: preferences.lineSelection) {
                ForEach(1...3, id: \.self) { value in Text(value, format: .number).tag(value) }
            }
            .accessibilityIdentifier("settings.previewLines")
        }
        Toggle(isOn: preferences.imageSelection) {
            SettingsLabel(tr("mobile.native.showThumbnails"), "image", .orange)
        }
        .accessibilityIdentifier("settings.showThumbnails")
    }

    private func setting<Control: View>(
        _ key: String, icon: String, tint: Color, width: CGFloat, @ViewBuilder control: () -> Control
    ) -> some View {
        let label = SettingsLabel(tr(key), icon, tint)
        let picker = control().labelsHidden()
        return HStack {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    label.fixedSize()
                    Spacer(minLength: 0)
                    picker.pickerStyle(.segmented).frame(width: width)
                }
                VStack(alignment: .leading, spacing: 6) {
                    label
                    if textSize.isAccessibilitySize {
                        picker.pickerStyle(.menu)
                    } else {
                        picker.pickerStyle(.segmented)
                    }
                }
            }
        }
    }
}
