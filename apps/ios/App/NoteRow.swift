import SwiftUI

struct NoteRow: View {
    let note: Note
    var display: [String] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if note.favorite {
                    Image(systemName: "star.fill").font(.caption).foregroundStyle(.orange)
                }
                NoteIcon(value: note.noteIcon, fallbackType: note.type)
                Text(note.title).font(.body.weight(.semibold)).lineLimit(1)
                Spacer(minLength: 4)
                PendingIndicator(path: note.path)
                Text(note.modified, style: .time).font(.caption).foregroundStyle(.secondary)
            }
            if !note.snippet.isEmpty {
                Text(note.snippet).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
            }
            ListPropertyChips(note: note, keys: display)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct DayHeading: View {
    let date: Date
    let count: Int

    var body: some View {
        HStack {
            Text(label).foregroundStyle(.primary)
            Spacer()
            Text(count, format: .number).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
        }
        .textCase(nil)
        .font(.headline)
        .accessibilityElement(children: .combine)
    }

    var label: String {
        if Calendar.current.isDateInToday(date) { return tr("pulse.today") }
        if Calendar.current.isDateInYesterday(date) { return tr("pulse.yesterday") }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}
