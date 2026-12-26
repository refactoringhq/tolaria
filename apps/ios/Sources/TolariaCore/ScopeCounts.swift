struct ScopeCounts: Equatable {
    var open = 0
    var archived = 0
}

extension Library {
    func scopeCounts(_ scope: CollectionScope, catalog: TypeCollection? = nil) -> ScopeCounts {
        switch scope {
        case .type(let raw):
            let types = catalog ?? TypeCollection(notes: notes)
            let name = types.canonical(raw)
            return counts { types.canonical($0.type) == name }
        case .folder(let name):
            let prefix = name + "/"
            return counts { $0.path.hasPrefix(prefix) }
        default: return ScopeCounts()
        }
    }

    private func counts(where belongs: (Note) -> Bool) -> ScopeCounts {
        var totals = ScopeCounts()
        for note in notes where belongs(note) {
            if note.archived { totals.archived += 1 } else { totals.open += 1 }
        }
        return totals
    }
}
