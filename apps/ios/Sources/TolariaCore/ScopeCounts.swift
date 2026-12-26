struct ScopeCounts: Equatable {
    var open = 0
    var archived = 0
}

extension Library {
    func scopeCounts(
        _ scope: CollectionScope, catalog: TypeCollection? = nil, pending: ListProjection? = nil
    ) -> ScopeCounts {
        switch scope {
        case .type(let raw):
            let types = catalog ?? TypeCollection(notes: notes)
            let name = types.canonical(raw)
            return counts(pending) { types.canonical($0.type) == name }
        case .folder(let name):
            let prefix = name + "/"
            return counts(pending) { $0.path.hasPrefix(prefix) }
        default: return ScopeCounts()
        }
    }

    private func counts(_ pending: ListProjection?, where belongs: (Note) -> Bool) -> ScopeCounts {
        var totals = ScopeCounts()
        for note in notes where belongs(note) {
            let state = pending?.state(of: note)
            if state?.removed == true { continue }
            if state?.archived ?? note.archived { totals.archived += 1 } else { totals.open += 1 }
        }
        return totals
    }
}
