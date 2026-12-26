import SwiftUI

/// The file sheet owns its commands. Perform the chosen action after the
/// palette leaves the screen so an edit sheet or a system picker can open.
struct FilePalette: ViewModifier {
    @Binding var presented: Bool
    let commands: [PaletteCommand]
    @State private var pending: (() -> Void)?

    func body(content: Content) -> some View {
        content
            .background {
                Button(tr("menu.view.commandPalette")) { presented = true }
                    .keyboardShortcut("k")
                    .frame(width: 0, height: 0)
                    .clipped()
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .sheet(isPresented: $presented, onDismiss: runPending) {
                NavigationStack {
                    CommandPalette(local: commands) { action in
                        pending = action
                        presented = false
                    }
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(tr("common.cancel")) { presented = false }
                                .keyboardShortcut(.cancelAction)
                        }
                    }
                }
            }
    }

    private func runPending() {
        let action = pending
        pending = nil
        action?()
    }
}

@MainActor
final class LiteralSearch {
    weak var input: UITextView?

    func find(replace: Bool) {
        guard let input else { return }
        input.becomeFirstResponder()
        input.findInteraction?.presentFindNavigator(showingReplace: replace)
    }
}
