import SwiftUI

extension EnvironmentValues {
    @Entry var tabletSheetIDs: Binding<Set<UUID>>?
}

/// Track the lifetime of the presented content. A sheet's binding can clear
/// before its keyboard has left the screen, including during swipe dismissal.
private struct WorkspaceSheet: ViewModifier {
    @Environment(\.tabletSheetIDs) private var sheets
    @State private var id = UUID()

    func body(content: Content) -> some View {
        content
            .onAppear { sheets?.wrappedValue.insert(id) }
            .onDisappear { sheets?.wrappedValue.remove(id) }
    }
}

extension View {
    func workspaceSheet() -> some View { modifier(WorkspaceSheet()) }
}

struct TabletWorkspace<Detail: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var layout = TabletLayout(width: 0)
    let covered: Bool
    @ViewBuilder let detail: () -> Detail

    private var keyboardEdges: Edge.Set { covered ? .bottom : [] }

    private var stage: TabletLayout.Stage {
        let preferred = TabletLayout.Stage(model.columns)
        return model.editor?.inspector == true ? layout.inspecting(from: preferred) : preferred
    }

    var body: some View {
        HStack(spacing: 0) {
            TabletColumns(stage: stage, layout: layout, keyboardEdges: keyboardEdges, detail: detail)
            if let editor = model.editor, editor.inspector {
                NoteInspector(editor: editor, inSplitView: true)
                    .id(editor.id)
                    .ignoresSafeArea(.keyboard, edges: keyboardEdges)
                    .frame(width: layout.inspectorWidth(replacing: TabletLayout.Stage(model.columns)))
                    .overlay(alignment: .leading) { Divider().ignoresSafeArea() }
                    .transition(.move(edge: .trailing))
            }
        }
        .animation(reduced ? nil : .smooth(duration: 0.24), value: model.editor?.inspector == true)
        .ignoresSafeArea(.keyboard, edges: keyboardEdges)
        .onGeometryChange(for: TabletLayout.self) { [textSize] proxy in
            TabletLayout(width: proxy.size.width, accessibilityText: textSize.isAccessibilitySize)
        } action: { next in
            if layout.width == 0 || model.columns == layout.initial.visibility {
                model.columns = next.initial.visibility
            }
            layout = next
        }
        .onChange(of: model.collectionChoice) {
            guard layout.width > 0 else { return }
            guard stage == .editor || (layout.returnsToList && stage == .library) else { return }
            model.chooseLayout(.notes, compact: false)
        }
    }
}

extension TabletLayout.Stage {
    init(_ value: NavigationSplitViewVisibility) {
        if value == .detailOnly { self = .editor } else { self = value == .all ? .library : .notes }
    }

    var visibility: NavigationSplitViewVisibility {
        switch self {
        case .editor: .detailOnly
        case .notes: .doubleColumn
        case .library: .all
        }
    }
}
