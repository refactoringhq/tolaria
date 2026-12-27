import Foundation

/// Resolve the local time at insertion, even if a suggestion has been visible for several minutes.
enum MarkdownTimestamp: String, Sendable {
    case date, time, datetime

    private var pattern: String {
        switch self {
        case .date: "yyyy-MM-dd"
        case .time: "HH:mm"
        case .datetime: "yyyy-MM-dd HH:mm"
        }
    }

    func text(at instant: Date = Date(), in zone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = zone
        formatter.dateFormat = pattern
        return formatter.string(from: instant)
    }

    /// Block commands own the heading marker, but timestamps only replace the slash query.
    func replacingQuery(in selection: MarkdownSelection) -> MarkdownEdit {
        let content = selection.content
        guard let start = content.firstIndex(of: "/") else { return MarkdownEdit(NSRange(), "") }
        return MarkdownEdit(NSRange(start..<content.endIndex, in: content.base), text())
    }
}

extension MarkdownAction {
    var timestamp: MarkdownTimestamp? { MarkdownTimestamp(rawValue: rawValue) }
}
