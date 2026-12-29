import SwiftUI

struct EditorToolbarActions<Actions: View>: ToolbarContent {
    let editing: Bool
    let finishEditing: () -> Void
    @ViewBuilder let actions: () -> Actions

    var body: some ToolbarContent {
        if #available(iOS 26, *), editing {
            groupedActions
        } else if #available(iOS 18, *) {
            ToolbarItemGroup(placement: .topBarTrailing) { actions() }
        } else {
            groupedActions
        }
        if editing {
            ToolbarItem(placement: .confirmationAction) {
                doneButton.accessibilityIdentifier("note.done")
            }
        }
    }

    // Five individual trailing items can put Done in a second overflow
    // menu on iOS 17 and with Liquid Glass. Keep confirmation separate.
    private var groupedActions: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            HStack(spacing: 0) { actions() }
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
