import SwiftUI

struct LibraryDate: View {
    let date: Date
    let tablet: Bool

    var body: some View {
        DayHeading(date: date, tablet: tablet)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 0, leading: tablet ? 16 : 20, bottom: 4, trailing: 16))
    }
}

extension View {
    func reportsTitleVisibility(_ collapsed: Binding<Bool>) -> some View {
        onGeometryChange(for: Bool.self) { proxy in
            proxy.frame(in: .scrollView).maxY <= 0
        } action: { hidden in
            collapsed.wrappedValue = hidden
        }
    }
}
