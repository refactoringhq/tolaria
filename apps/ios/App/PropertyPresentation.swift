import SwiftUI

extension PresentationDetent {
    // Keep the first task visible above the sheet and the first properties within reach.
    @MainActor static var inspectorPreview: Self {
        UIDevice.current.userInterfaceIdiom == .phone ? .fraction(0.5) : .medium
    }
}

struct PropertyPresentation: ViewModifier {
    @Environment(Workspace.self) private var model
    @State private var navigation = InspectorNavigation()
    @Environment(\.horizontalSizeClass) private var width
    @Bindable var editor: EditorSession
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var selectedDetent: PresentationDetent?

    private var detent: Binding<PresentationDetent> {
        Binding(get: { selectedDetent ?? (textSize.isAccessibilitySize ? .large : .inspectorPreview) },
                set: { selectedDetent = $0 })
    }

    func body(content: Content) -> some View {
        if width == .compact || UIDevice.current.userInterfaceIdiom == .phone {
            content.sheet(isPresented: $editor.inspector, onDismiss: dismissed, content: {
                NoteInspector(editor: editor, detent: detent, sheetNavigation: navigation)
                    .id(editor.id)
                    .overlay(alignment: .bottom) { UndoNotice() }
                    .presentationDetents([.inspectorPreview, .large], selection: detent)
                    .presentationDragIndicator(.visible)
                    .presentationBackground(Color(uiColor: .systemGroupedBackground))
                    .presentationBackgroundInteraction(.enabled(upThrough: .inspectorPreview))
            })
        } else {
            content
        }
    }

    private func dismissed() {
        selectedDetent = nil
        navigation.finish(in: model, editor: editor, split: false)
    }
}

@MainActor
extension InspectorNavigation {
    func source(in model: Workspace, editor: EditorSession, split: Bool) -> Source? {
        guard model.editor === editor, let vault = model.active, model.presented == nil,
              model.readRequest == nil, !model.listRequests.hasPendingNavigation,
              split || model.pages.last == .editor else { return nil }
        return Source(vault: vault.id, editor: editor.id, collection: model.collectionChoice)
    }

    func finish(in model: Workspace, editor: EditorSession, split: Bool) {
        let current = editor.inspector ? nil : source(in: model, editor: editor, split: split)
        guard let visit = dismissed(from: current, in: model.library) else { return }
        switch visit.action {
        case .linked: model.open(visit.note, linked: true)
        case .neighborhood: model.showNeighborhood(visit.note.path, split: split)
        }
    }
}
