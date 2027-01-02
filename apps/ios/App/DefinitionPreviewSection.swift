import SwiftUI

/// Serialize expensive sorts within a single editor. Superseded requests can stop before scanning the vault.
private actor DefinitionSampler {
    func results(_ draft: ViewDraft, notes: [Note]) throws -> SavedViewSample? {
        try Task.checkCancellation()
        return try SavedViewSample(draft, notes: notes)
    }

    func count(_ draft: TypeDraft, in library: Library, definitions: [TypeDefinition]) throws -> Int {
        try Task.checkCancellation()
        return try TypeDraftSample.count(draft, in: library, definitions: definitions)
    }
}

/// Own one search for the full draft. A nested group changes the result of the entire view.
@MainActor @Observable
final class SavedViewMatches {
    struct Query: Equatable {
        let filters: RuleGroup
        let sort: String
        let revision: UUID
    }

    private(set) var sample: SavedViewSample?
    private(set) var loading = false
    private let sampler = DefinitionSampler()

    func refresh(_ draft: ViewDraft, notes: [Note]) async {
        guard !Task.isCancelled else { return }
        sample = nil
        loading = draft.filters.valid
        guard loading else { return }
        try? await Task.sleep(for: .milliseconds(160))
        guard !Task.isCancelled else { return }
        let result = try? await sampler.results(draft, notes: notes)
        guard !Task.isCancelled else { return }
        sample = result
        loading = false
    }
}

struct FilterPreviewSection: View {
    let matches: SavedViewMatches

    var body: some View {
        if matches.loading || matches.sample != nil {
            Section(tr("mobile.native.preview")) {
                VStack(alignment: .leading, spacing: 9) {
                    if let sample = matches.sample {
                        results(sample)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).accessibilityLabel(tr("mobile.native.preview"))
                    }
                }
                .font(.subheadline)
                .padding(.vertical, 3)
                .listRowBackground(Color.accentColor.opacity(0.08))
            }
        }
    }

    @ViewBuilder private func results(_ sample: SavedViewSample) -> some View {
        if sample.notes.isEmpty {
            Label(tr("noteList.empty.noMatching"), phosphor: "funnel-simple")
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("view.preview.empty")
        } else {
            PreviewCount(count: sample.count)
                .accessibilityIdentifier("view.preview.count")
            ForEach(sample.notes) { note in
                HStack(spacing: 10) {
                    NoteIcon(value: note.noteIcon, fallbackType: note.type)
                    Text(verbatim: note.title).lineLimit(2)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("view.preview.note")
            }
        }
    }
}

private struct PreviewCount: View {
    let count: Int

    var body: some View {
        LabeledContent(tr("noteList.title.notes")) {
            Text(count, format: .number).monospacedDigit()
        }
        .font(.subheadline.weight(.medium))
        .accessibilityElement(children: .combine)
    }
}

struct TypePreviewSection: View {
    @Environment(Workspace.self) private var model
    @State private var members: Int?
    @State private var sampler = DefinitionSampler()
    let draft: TypeDraft

    private struct Membership: Equatable {
        let name: String
        let label: String
        let revision: UUID
    }

    var body: some View {
        let sample = TypeDraftSample(draft)
        let input = Membership(name: draft.name, label: draft.label, revision: model.libraryRevision)
        Section(tr("mobile.native.preview")) {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 10) {
                    let icon = draft.icon.isEmpty ? TypeBadge.fallback(for: draft.normalized) : draft.icon
                    TypeBadge(name: draft.normalized, icon: icon, color: draft.color).accessibilityHidden(true)
                    Text(verbatim: sample.label)
                        .font(.body.weight(.medium))
                        .lineLimit(2)
                        .accessibilityIdentifier("type.preview.label")
                    if !draft.visible { PhosphorMark("eye-slash").foregroundStyle(.secondary) }
                }
                if draft.renaming {
                    Text(verbatim: draft.initialName + " → " + draft.normalized).foregroundStyle(.secondary)
                }
                if let members { PreviewCount(count: members) }
                if !sample.template.isEmpty {
                    Text(verbatim: sample.template).lineLimit(3).accessibilityIdentifier("type.preview.template")
                }
                ForEach(sample.fields) { field in
                    fieldRow(field)
                }
                if sample.additional > 0 {
                    Text(verbatim: "+" + sample.additional.formatted()).foregroundStyle(.secondary)
                }
            }
            .font(.subheadline)
            .padding(.vertical, 3)
            .listRowBackground(Color.accentColor.opacity(0.08))
        }
        .task(id: input) { await countMembers() }
    }

    private func fieldRow(_ field: TypeField) -> some View {
        let links = field.links.prefix(3).compactMap(InspectorLink.init).map(\.display)
        let value = links.isEmpty ? field.value : links.joined(separator: ", ")
        return LabeledContent {
            Text(verbatim: value).lineLimit(2)
        } label: {
            Label(field.key, phosphor: field.kind == .relationship ? "link" : "text-align-left").lineLimit(2)
        }
    }

    private func countMembers() async {
        guard !Task.isCancelled else { return }
        members = nil
        try? await Task.sleep(for: .milliseconds(160))
        guard !Task.isCancelled else { return }
        let definitions = Array(model.definitions.values)
        let count = try? await sampler.count(draft, in: model.library, definitions: definitions)
        if !Task.isCancelled { members = count }
    }
}
