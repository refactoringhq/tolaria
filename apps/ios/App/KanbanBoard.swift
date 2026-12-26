import SwiftUI

struct KanbanBoard: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var visible: String?
    let layout: KanbanLayout
    let notes: [Note]

    var body: some View {
        let columns = layout.columns(notes)
        if columns.isEmpty {
            ContentUnavailableView(tr("noteList.empty.noNotes"), systemImage: "rectangle.split.3x1")
        } else {
            GeometryReader { area in
                let split = area.size.width >= 620 && !textSize.isAccessibilitySize && columns.count > 1
                let width = split ? (area.size.width - 36) / 2 : area.size.width - 24
                VStack(spacing: 0) {
                    if columns.count > 1 { navigator(columns) }
                    ScrollView(.horizontal) {
                        LazyHStack(alignment: .top, spacing: 12) {
                            ForEach(columns) { column in
                                columnView(column)
                                    .frame(width: max(width, 1))
                                    .id(column.id)
                            }
                        }
                        .scrollTargetLayout()
                    }
                    .contentMargins(.horizontal, 12, for: .scrollContent)
                    .scrollTargetBehavior(.viewAligned)
                    .scrollPosition(id: $visible, anchor: .leading)
                    .scrollIndicators(.hidden)
                    .background(Color(uiColor: .systemGroupedBackground))
                }
            }
        }
    }

    private func navigator(_ columns: [KanbanColumn]) -> some View {
        let first = columns.firstIndex { $0.id == visible } ?? 0
        return Menu {
            ForEach(columns) { column in
                Button {
                    visible = column.id
                } label: {
                    if column.id == columns[first].id {
                        Label(label(column), systemImage: "checkmark")
                    } else {
                        Text(label(column))
                    }
                }
            }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: "rectangle.split.3x1")
                Text(layout.groupBy)
                Image(systemName: "chevron.up.chevron.down").imageScale(.small)
                Spacer()
                Text("\(first + 1) / \(columns.count)").monospacedDigit().foregroundStyle(.secondary)
            }
            .font(.subheadline.weight(.medium))
            .padding(.horizontal)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("board.columns")
    }

    private func label(_ column: KanbanColumn) -> String {
        column.id.isEmpty ? tr("inspector.properties.none") : column.id
    }

    private func columnView(_ column: KanbanColumn) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if column.collapsed { Image(systemName: "rectangle.compress.vertical") }
                Text(label(column)).font(.headline)
                Spacer(minLength: 0)
                Text(column.notes.count, format: .number)
                    .font(.subheadline.monospacedDigit().weight(.medium))
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            .padding(.horizontal, 6)
            .padding(.vertical, 12)
            if !column.collapsed {
                ScrollView {
                    LazyVStack(spacing: 10) {
                        ForEach(column.notes) { note in
                            card(note)
                        }
                    }
                    .padding(.bottom)
                }
                .overlay {
                    if column.notes.isEmpty {
                        Text(tr("noteList.empty.noNotes")).font(.callout).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .accessibilityIdentifier("board.column." + column.id)
    }

    private func card(_ note: Note) -> some View {
        let selected = model.selected?.id == note.id
        return Button {
            model.open(note)
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline) {
                    Text(note.title).font(.body.weight(.semibold))
                    Spacer(minLength: 2)
                    PendingIndicator(path: note.path)
                }
                ViewProperties(note: note, keys: layout.properties)
            }
            .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
            .padding(14)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: .rect(cornerRadius: 16))
            .overlay {
                if selected { RoundedRectangle(cornerRadius: 16).strokeBorder(.tint, lineWidth: 2) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("note." + note.path)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct ViewProperties: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let note: Note
    let keys: [String]

    var body: some View {
        ForEach(keys, id: \.self) { key in
            let value = note.value(for: key)
            if !value.isEmpty {
                let arrangement = textSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                    : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8))
                arrangement {
                    Text(key).foregroundStyle(.secondary)
                    Text(value)
                }
                .font(.subheadline)
                .accessibilityElement(children: .combine)
            }
        }
    }
}
