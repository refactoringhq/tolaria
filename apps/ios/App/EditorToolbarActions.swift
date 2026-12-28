import SwiftUI

struct EditorToolbarActions<Actions: View>: ToolbarContent {
    let editing: Bool
    let finishEditing: () -> Void
    @ViewBuilder let actions: () -> Actions

    var body: some ToolbarContent {
        if #available(iOS 18, *) {
            ToolbarItemGroup(placement: .topBarTrailing) { actions() }
        } else {
            // iOS 17 overflows Done into a second More menu with five trailing items.
            // Keep the 44-point controls together and leave confirmation to the system.
            ToolbarItem(placement: .topBarTrailing) {
                HStack(spacing: 0) { actions() }
            }
        }
        if editing {
            ToolbarItem(placement: .confirmationAction) {
                doneButton.accessibilityIdentifier("note.done")
            }
        }
    }

    @ViewBuilder private var doneButton: some View {
        if #available(iOS 26, *) {
            Button(role: .confirm, action: finishEditing)
        } else {
            Button(tr("common.done"), action: finishEditing)
        }
    }
}
