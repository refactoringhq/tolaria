import SwiftUI

struct NeighborhoodSections<Row: View>: View {
    let neighborhood: Neighborhood
    let sortByTitle: Bool
    @ViewBuilder let row: (Note) -> Row

    var body: some View {
        row(neighborhood.source)
        ForEach(neighborhood.groups) { group in
            Section {
                ForEach(orderedNotes(in: group)) { note in
                    row(note).id(NeighborhoodRowID(group: group.id, path: note.path))
                }
            } header: {
                heading(group)
            }
        }
    }

    private func orderedNotes(in group: NeighborhoodGroup) -> [Note] {
        guard sortByTitle else { return group.notes }
        return group.notes.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
    }

    private func heading(_ group: NeighborhoodGroup) -> some View {
        HStack {
            Text(verbatim: group.title).foregroundStyle(.primary)
            Spacer()
            Text(group.notes.count, format: .number).monospacedDigit()
        }
        .textCase(nil)
        .font(.headline)
        .accessibilityElement(children: .combine)
    }
}

private struct NeighborhoodRowID: Hashable {
    let group: String
    let path: String
}

struct NeighborhoodReferences<Row: View>: View {
    let groups: [NeighborhoodGroup]
    @ViewBuilder let row: (Note) -> Row

    var body: some View {
        ForEach(groups) { group in
            NeighborhoodDisclosure(group: group, row: row)
        }
    }
}

private struct NeighborhoodDisclosure<Row: View>: View {
    let group: NeighborhoodGroup
    let row: (Note) -> Row
    @State private var expanded = true

    var body: some View {
        DisclosureGroup(isExpanded: $expanded) {
            ForEach(group.notes) { note in
                row(note).id(NeighborhoodRowID(group: group.id, path: note.path))
            }
        } label: {
            LabeledContent {
                Text(group.notes.count, format: .number).monospacedDigit()
            } label: {
                Label(group.title, phosphor: group.symbol)
            }
        }
    }
}

private extension NeighborhoodGroup {
    var symbol: String {
        switch kind {
        case .instances: "doc.on.doc"
        case .inverse: "arrow.turn.down.left"
        case .direct: "arrow.up.right"
        case .backlinks: "link"
        }
    }

    @MainActor var title: String {
        switch label {
        case .instances: tr("neighborhood.instances")
        case .children: tr("neighborhood.children")
        case .events: tr("neighborhood.events")
        case .referencedBy: tr("neighborhood.referencedBy")
        case .backlinks: tr("neighborhood.backlinks")
        default: relationshipTitle
        }
    }

    @MainActor private var relationshipTitle: String {
        let arrow = kind == .inverse ? "← " : ""
        switch label {
        case .belongsTo: return tr("neighborhood.belongsTo")
        case .relatedTo: return tr("neighborhood.relatedTo")
        case .has: return arrow + tr("neighborhood.has")
        case .custom(let name): return arrow + name
        default: return ""
        }
    }
}
