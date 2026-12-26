import SwiftUI

/// A fixed row boundary lets List collect identities without observing the model for every note.
struct DeferredListRow<Content: View>: View {
    @ViewBuilder let content: () -> Content

    var body: some View { content() }
}
