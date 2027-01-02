import SwiftUI

struct WritingWorkflowSettings: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Form {
            if let vault = model.active {
                WorkflowControls(vault: vault.id).id(vault.id)
            }
            Section {
                DefaultNoteWidthPicker()
                NavigationLink { EditorExamples() } label: {
                    SettingsLabel(tr("tableOfContents.examples"), "file-text", .orange)
                }
                .accessibilityIdentifier("settings.examples")
                ShortcutSettingsLink()
            } header: {
                SettingsHeading(tr("mobile.native.editor"))
            }
        }
        .navigationTitle(tr("mobile.native.writingWorkflow"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct WorkflowControls: View {
    @Environment(Workspace.self) private var model
    @AppStorage private var organize: Bool
    @AppStorage private var advance: Bool
    let vault: String

    init(vault: String) {
        self.vault = vault
        let workflow = WritingWorkflow(vault: vault)
        _organize = AppStorage(wrappedValue: true, workflow.organizeKey)
        _advance = AppStorage(wrappedValue: false, workflow.advanceKey)
    }

    var body: some View {
        Section {
            Toggle(isOn: binding($organize, event: .organizeExplicitly)) {
                label("mobile.native.organizeExplicitly", "mobile.native.organizeExplicitlyHint", "tray", .blue)
            }
            .accessibilityIdentifier("settings.organizeExplicitly")
            Toggle(isOn: binding($advance, event: .advanceAfterFiling)) {
                label("mobile.native.advanceAfterFiling", "mobile.native.advanceAfterFilingHint",
                      "arrow-circle-right", .green)
            }
            .accessibilityIdentifier("settings.advanceAfterFiling")
        } header: {
            SettingsHeading(tr("sidebar.nav.inbox"))
        }
    }

    private func label(_ title: String, _ detail: String, _ symbol: String, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            SettingsLabel(tr(title), symbol, color)
            Text(tr(detail))
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.leading, 37)
        }
    }

    private func binding(_ value: Binding<Bool>, event: TelemetryEvent.Setting) -> Binding<Bool> {
        Binding(get: { value.wrappedValue }, set: { enabled in
            guard vault == model.active?.id, value.wrappedValue != enabled else { return }
            value.wrappedValue = enabled
            if value.wrappedValue == enabled { model.state.telemetry.capture(.setting(event)) }
        })
    }
}
