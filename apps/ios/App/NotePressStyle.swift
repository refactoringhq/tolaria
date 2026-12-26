import SwiftUI

/// Observe the button's own press. A second long-press recognizer on a List
/// row prevents the list pan from beginning on iOS 17.
struct NotePressStyle: ButtonStyle {
    let select: @MainActor () -> Void

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.62 : 1)
            .task(id: configuration.isPressed) {
                guard configuration.isPressed else { return }
                // A release, swipe or disappearing row cancels this task.
                do {
                    try await Task.sleep(for: .milliseconds(480))
                    try Task.checkCancellation()
                    select()
                } catch { return }
            }
    }
}
