import SwiftUI

struct NoteRow: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    let note: Note
    var display: [String] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if model.pendingRows.state(of: note).favorite {
                    Image(systemName: "star.fill").font(.caption).foregroundStyle(.orange)
                }
                NoteIcon(value: note.noteIcon, fallbackType: note.type)
                Text(note.title)
                    .font(.body.weight(.semibold))
                    .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                    .fixedSize(horizontal: false, vertical: true)
                if !textSize.isAccessibilitySize {
                    Spacer(minLength: 4)
                    metadata
                }
            }
            if textSize.isAccessibilitySize {
                HStack(alignment: .firstTextBaseline, spacing: 6) { metadata }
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

    @ViewBuilder private var metadata: some View {
        PendingIndicator(path: note.path)
        Text(note.modified, style: .time)
            .font(.caption)
            .foregroundStyle(.secondary)
            .fixedSize()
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
