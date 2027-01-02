import SwiftUI
import UniformTypeIdentifiers

extension SupportBuild {
    @MainActor static var installed: SupportBuild {
        SupportBuild(info: Bundle.main.infoDictionary ?? [:], systemVersion: UIDevice.current.systemVersion)
    }

    fileprivate var app: String {
        let unknown = tr("mobile.updates.unknown")
        return tr("mobile.updates.nativeBuild")
            .replacingOccurrences(of: "{version}", with: version ?? unknown)
            .replacingOccurrences(of: "{build}", with: number ?? unknown)
    }

    fileprivate var running: String {
        guard let channel else { return tr("mobile.native.development") }
        let name = tr(channel == .stable ? "settings.releaseStable" : "settings.releaseAlpha")
        let destination = switch distribution {
        case .store: "App Store"
        case .testflight: "TestFlight"
        case nil: tr("mobile.native.development")
        }
        return tr("mobile.updates.running").replacingOccurrences(of: "{channel}", with: name)
            .replacingOccurrences(of: "{update}", with: destination)
    }

    @MainActor fileprivate var runtime: String {
        let platform = UIDevice.current.userInterfaceIdiom == .pad ? "iPadOS" : "iOS"
        let value = platform + " " + (systemVersion ?? tr("mobile.updates.unknown"))
        return tr("mobile.updates.runtime").replacingOccurrences(of: "{runtime}", with: value)
    }
}

struct SettingsBuildRows: View {
    let build: SupportBuild

    var body: some View {
        SettingsLabel(build.app, "package", .gray)
            .textSelection(.enabled)
            .accessibilityIdentifier("settings-update-build")
        SettingsLabel(build.running, "info", .blue)
            .accessibilityIdentifier("settings-update-running")
        SettingsLabel(build.runtime, "device-mobile", .teal)
            .accessibilityIdentifier("settings-update-runtime")
    }
}

struct AboutTolaria: View {
    let build: SupportBuild
    @State private var copied: UUID?

    var body: some View {
        Form {
            VStack(spacing: 10) {
                TolariaEmblem(icon: "files", filled: true)
                Text(verbatim: "Tolaria")
                    .font(.custom("InterTight-Bold", size: 32, relativeTo: .largeTitle))
                    .accessibilityAddTraits(.isHeader)
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            Section(tr("mobile.native.diagnostics")) {
                SettingsBuildRows(build: build)
                Button(action: copyDiagnostics) {
                    Label(tr(copied == nil ? "feedback.copyDiagnostics" : "feedback.diagnosticsCopied"),
                          phosphor: copied == nil ? "copy" : "check-circle")
                }
                .accessibilityIdentifier("about.copyDiagnostics")
            }
            Section {
                NavigationLink { PrivacySettings() } label: {
                    SettingsLabel(tr("mobile.native.privacy"), "shield-check", .green)
                }
            }
        }
        .navigationTitle(tr("mobile.native.aboutTolaria"))
        .navigationBarTitleDisplayMode(.inline)
        .task(id: copied) {
            guard let receipt = copied else { return }
            UIAccessibility.post(notification: .announcement, argument: tr("feedback.diagnosticsCopied"))
            try? await Task.sleep(for: .seconds(2))
            if copied == receipt { copied = nil }
        }
    }

    private func copyDiagnostics() {
        // Copy exactly the three displayed strings, independently of any feedback draft.
        let text = [build.app, build.running, build.runtime].joined(separator: "\n")
        UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: text]],
                                      options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
        copied = UUID()
    }
}
