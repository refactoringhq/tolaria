import Foundation

/// Built from active note identities and assets. No body text is searched.
struct MarkdownCatalog {
    /// Only changes to these fields affect suggestions. Body edits keep the
    /// existing catalog even when a save changes the note's modification date.
    struct Source: Equatable {
        let path: String
        let title: String
        let type: String
        let aliases: [String]
        let tags: [String]

        init?(_ note: Note?) {
            guard let note, !note.archived else { return nil }
            path = note.path
            title = note.title
            type = note.type
            aliases = note.aliases
            tags = note.tags
        }
    }

    private let entries: [Identity]
    private let tags: [String]
    let id = UUID()
    let media: [MarkdownMedia]

    init(media: [MarkdownMedia]) {
        self.media = media
        entries = []
        tags = []
    }

    init(notes: [Note] = [], assets: [String] = [], from path: String = "") {
        let origin = VaultLinkOrigin(path)
        media = assets.compactMap { MarkdownMedia($0, from: origin) }
        var seenPaths = Set<String>()
        var seenTags = Set<String>()
        var available: [String] = []
        var identities: [Identity] = []
        for note in notes.lazy.compactMap(Source.init) where seenPaths.insert(note.path).inserted {
            identities.append(Identity(note))
            for tag in note.tags {
                let name = String(tag.drop(while: { $0 == "#" }))
                guard !name.isEmpty, name.allSatisfy(MarkdownCompletion.tagCharacter) else { continue }
                if seenTags.insert(name.folded).inserted { available.append(name) }
            }
        }
        entries = identities
        tags = available.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    typealias ActionLabel = (MarkdownAction) -> String

    func choices(
        for match: MarkdownCompletion,
        media: [MarkdownMedia]? = nil,
        emojis: @autoclosure () -> [MarkdownEmoji] = MarkdownEmoji.catalog,
        label: ActionLabel = { $0.rawValue },
        commandLabel: (MarkdownSlashCommand) -> String = { $0.rawValue }
    ) -> [MarkdownChoice] {
        switch match.trigger {
        case .wiki, .person: return notes(for: match)
        case .tag: return tagChoices(match)
        case .emoji: return MarkdownEmoji.choices(for: match.query.folded, in: emojis())
        case .media: return mediaChoices(match, source: media)
        case .slash:
            return slashChoices(match, label: label) + MarkdownSlashCommand.choices(for: match, label: commandLabel)
        }
    }

    private func tagChoices(_ match: MarkdownCompletion) -> [MarkdownChoice] {
        matching(tags, query: match.query.folded) { $0.folded }.map {
            MarkdownChoice(trigger: .tag, title: "#" + $0, insertion: "#" + $0)
        }
    }

    private func mediaChoices(_ match: MarkdownCompletion, source: [MarkdownMedia]?) -> [MarkdownChoice] {
        matching(source ?? media, query: match.query.folded) { $0.name.folded + " " + $0.path.folded }.map(\.choice)
    }

    private func slashChoices(_ match: MarkdownCompletion, label: ActionLabel) -> [MarkdownChoice] {
        let query = match.query.folded
        return MarkdownAction.slashOptions.compactMap { action in
            let title = label(action)
            let words = (title + " " + action.completionAliases).folded
            guard query.isEmpty || words.contains(query) else { return nil }
            return MarkdownChoice(trigger: .slash, title: title, insertion: "", action: action)
        }
    }

    private func notes(for match: MarkdownCompletion) -> [MarkdownChoice] {
        let query = match.query.folded
        guard !query.isEmpty else { return [] }
        let person = match.trigger == .person
        var top = [Ranked]()
        var titleCounts = [String: Int]()
        for entry in entries {
            if person && !entry.isPerson(matching: query) { continue }
            guard let score = entry.rank(query) else { continue }
            titleCounts[entry.title, default: 0] += 1
            insert(Ranked(identity: entry, rank: score), into: &top)
        }
        return top.map {
            let item = $0.identity
            let title = (titleCounts[item.title] ?? 0) > 1 ? item.qualifiedTitle : item.title
            return MarkdownChoice(trigger: match.trigger, title: title, insertion: "[[" + item.linkTarget + "]]")
        }
    }

    private func insert(_ candidate: Ranked, into top: inout [Ranked]) {
        if top.count == 10, let last = top.last, candidate.rank >= last.rank { return }
        let index = top.firstIndex { candidate.rank < $0.rank } ?? top.endIndex
        top.insert(candidate, at: index)
        if top.count > 10 { top.removeLast() }
    }

    private func matching<Item>(_ items: [Item], query: String, key: (Item) -> String) -> [Item] {
        if query.isEmpty { return Array(items.prefix(10)) }
        let keyed = items.map { (item: $0, name: key($0)) }
        let matching = keyed.filter { $0.name.contains(query) }
        let sorted = matching.sorted { $0.name.hasPrefix(query) && !$1.name.hasPrefix(query) }
        return sorted.prefix(10).map(\.item)
    }

    private struct Ranked {
        let identity: Identity
        let rank: Int
    }

    private struct Identity {
        let path: String
        let title: String
        let name: String
        let aliases: [String]
        let filename: String
        let person: Bool
        let metadata: String

        init(_ note: Source) {
            path = note.path
            title = note.title
            name = note.title.folded
            aliases = note.aliases.map(\.folded)
            filename = (note.path as NSString).lastPathComponent.folded
            person = note.type == "Person"
            metadata = ([note.type, note.path] + note.tags).joined(separator: " ").folded
        }

        var linkTarget: String { path.wikilinkPath }

        var qualifiedTitle: String {
            let directory = (path as NSString).deletingLastPathComponent
            let folder = (directory as NSString).lastPathComponent
            return title + " (" + (folder.isEmpty ? "/" : folder) + ")"
        }

        func isPerson(matching query: String) -> Bool {
            person && ([name] + aliases).contains { $0.contains(query) }
        }

        func rank(_ query: String) -> Int? {
            if name == query { return 0 }
            let alternatives = aliases + [filename, filename.stem]
            if alternatives.contains(query) { return 1 }
            if name.hasPrefix(query) { return 2 }
            if alternatives.contains(where: { $0.hasPrefix(query) }) { return 3 }
            let identities = [name] + alternatives
            if identities.contains(where: { $0.contains(query) }) { return 4 }
            if identities.contains(where: { fuzzy(query, within: $0) }) { return 5 }
            return metadata.contains(query) ? 6 : nil
        }

        private func fuzzy(_ query: String, within value: String) -> Bool {
            var suffix = value[...]
            for letter in query where letter != " " && letter != "-" {
                guard let index = suffix.firstIndex(of: letter) else { return false }
                suffix = suffix[index...].dropFirst()
            }
            return true
        }
    }
}

private extension MarkdownAction {
    var completionAliases: String {
        if let level = Self.headings.firstIndex(of: self) {
            return "h\(level + 1) heading \(level + 1)"
        }
        let keywords: [Self: String] = [
            .paragraph: "text normal", .bulletList: "bullet unordered list", .taskList: "todo task check list",
            .orderedList: "numbered ordered list", .quote: "blockquote quote", .divider: "divider rule separator",
            .mathBlock: "math equation latex", .codeBlock: "code block", .table: "table",
            .mermaid: "mermaid diagram flowchart", .whiteboard: "whiteboard canvas drawing tldraw",
            .date: "date today", .time: "time clock", .datetime: "datetime timestamp"
        ]
        return keywords[self] ?? rawValue
    }
}
