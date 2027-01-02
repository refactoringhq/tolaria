import SwiftUI

/// Observe the button's own press. A second long-press recognizer on a List
/// row prevents the list pan from beginning on iOS 17.
struct NotePressStyle: ButtonStyle {
    let selecting: Bool
    let preview: @MainActor () -> Void

    func makeBody(configuration: Configuration) -> some View {
        let pressed = configuration.isPressed && !selecting
        return configuration.label
            .opacity(pressed ? 0.62 : 1)
            .task(id: pressed) {
                guard pressed else { return }
                // A release, swipe or disappearing row cancels this task.
                do {
                    try await Task.sleep(for: .milliseconds(480))
                    try Task.checkCancellation()
                    preview()
                } catch { return }
            }
    }
}
