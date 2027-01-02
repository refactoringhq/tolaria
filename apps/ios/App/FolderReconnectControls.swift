import SwiftUI
import UniformTypeIdentifiers

struct FolderReconnectControls: View {
    enum Status {
        case ready, checking, restored, mismatch, failed

        var message: String {
            switch self {
            case .ready, .checking: "mobile.native.reconnectHint"
            case .restored: "mobile.native.reconnectSuccess"
            case .mismatch: "mobile.native.reconnectMismatch"
            case .failed: "mobile.native.reconnectFailed"
            }
        }
    }

    @Environment(Workspace.self) private var model
    @State private var picker = DocumentPickerSession<FolderReconnect>()
    @State private var operation: Task<Void, Never>?
    @Binding var status: Status
    let vault: Vault
    let store: VaultStore

    var body: some View {
        Section {
            Button(action: choose) {
                HStack {
                    Label(tr("mobile.native.reconnectFolder"), phosphor: "folder-open")
                    if status == .checking {
                        Spacer()
                        ProgressView().controlSize(.small)
                    }
                }
            }
            .disabled(!available || operation != nil || picker.origin != nil)
            .accessibilityIdentifier("sync.reconnectFolder")
        } footer: {
            Text(tr(status.message))
                .accessibilityIdentifier(status == .restored ? "sync.reconnectSuccess" : "sync.reconnectHint")
        }
        .fileImporter(isPresented: $picker.presented, allowedContentTypes: [.folder],
                      allowsMultipleSelection: false) { result in
            receive(FileSelection(result))
        } onCancellation: {
            picker.cancel()
        }
        .onDisappear { operation?.cancel() }
    }

    private var available: Bool {
        model.store === store && model.active == vault && model.linked && !model.busy && !model.syncing
    }

    private func choose() {
        guard available, operation == nil, picker.origin == nil else { return }
        run {
            let ticket = try await store.prepareReconnect(vault)
            try Task.checkCancellation()
            guard available else { return }
            model.state.telemetry.capture(.folder(.reconnect))
            picker.open(ticket)
        }
    }

    private func receive(_ selection: FileSelection) {
        guard let ticket = picker.finish(), ticket.vault == vault, available else { return }
        switch selection {
        case .cancelled: break
        case .failed: status = .failed
        case .selected(let folder):
            run {
                try await store.reconnectFolder(ticket, choosing: folder)
                if available { status = .restored }
            }
        }
    }

    private func run(_ action: @escaping @MainActor () async throws -> Void) {
        status = .checking
        operation = Task {
            defer {
                operation = nil
                if status == .checking { status = .ready }
            }
            do {
                try await action()
            } catch FolderReconnect.Failure.differentFolder {
                status = .mismatch
            } catch {
                if !FileSelection.isCancellation(error) { status = .failed }
            }
        }
    }
}
