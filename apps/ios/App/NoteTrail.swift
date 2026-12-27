import SwiftUI

struct NoteTrail: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let prior = model.navigationTrail.previousNote, let note = model.library[prior] {
            destination(note, backward: true)
        }
        Spacer()
        if let next = model.navigationTrail.nextNote, let note = model.library[next] {
            destination(note, backward: false)
        }
    }

    private func destination(_ note: Note, backward: Bool) -> some View {
        Button {
            model.travel(backward: backward)
        } label: {
            HStack(spacing: 5) {
                if backward { Image(systemName: "chevron.backward") }
                Text(note.title)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .font(.subheadline.weight(.medium))
                if !backward { Image(systemName: "chevron.forward") }
            }
            .frame(maxWidth: 152, minHeight: 44, alignment: backward ? .leading : .trailing)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(tr(backward ? "command.navigation.goBack" : "command.navigation.goForward"))
        .accessibilityValue(note.title)
        .accessibilityIdentifier(backward ? "trail.back" : "trail.forward")
        .disabled(model.busy)
    }
}
