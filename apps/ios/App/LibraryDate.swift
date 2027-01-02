import SwiftUI

/// Keep the cached and live collection titles on the same baseline above the first date.
struct LibraryCollectionHeader: View {
    let title: String
    let count: Int
    let tablet: Bool
    @Binding var collapsed: Bool

    var body: some View {
        CollectionHeading(title: title, tablet: tablet, count: count)
            .reportsTitleVisibility($collapsed)
            .selectionDisabled()
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 0, leading: tablet ? 16 : 20, bottom: 4, trailing: 16))
    }
}

struct LibraryDate: View {
    let heading: LibraryDatePolicy.Heading
    let tablet: Bool

    var body: some View {
        DayHeading(label: heading.label, tablet: tablet)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: tablet ? 0 : (heading.first ? 8 : 14), leading: 20,
                                     bottom: tablet ? 1 : 4, trailing: 16))
    }
}

struct LibraryStamp: View {
    let date: Date

    var body: some View {
        switch LibraryDatePolicy().stamp(date) {
        case .time: Text(date, style: .time)
        case .weekday: Text(date, format: .dateTime.weekday(.abbreviated))
        case .monthDay: Text(date, format: .dateTime.month(.abbreviated).day())
        case .date: Text(date, format: .dateTime.year(.twoDigits).month(.twoDigits).day(.twoDigits))
        }
    }
}

extension View {
    /// Keep a section end identical before and after the full index loads.
    func libraryRowInsets(lastOnPhone: Bool) -> some View {
        listRowInsets(EdgeInsets())
            .listRowSeparator(lastOnPhone ? .hidden : .automatic, edges: .bottom)
    }

    func reportsTitleVisibility(_ collapsed: Binding<Bool>) -> some View {
        onGeometryChange(for: Bool.self) { proxy in
            proxy.frame(in: .scrollView).maxY <= 0
        } action: { hidden in
            collapsed.wrappedValue = hidden
        }
    }
}
