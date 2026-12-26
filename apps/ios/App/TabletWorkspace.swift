import SwiftUI

struct TabletWorkspace<Detail: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @State private var inspectorWidth: CGFloat = 0
    @State private var layout = TabletLayout(width: 0)
    @ViewBuilder let detail: () -> Detail

    private var stage: TabletLayout.Stage {
        let preferred = TabletLayout.Stage(model.columns)
        return model.editor?.inspector == true ? layout.inspecting(from: preferred) : preferred
    }

    var body: some View {
        TabletColumns(stage: stage, detail: detail)
        .animation(nil, value: model.editor?.inspector == true)
        .inspector(isPresented: inspector) {
            if let editor = model.editor {
                NoteInspector(editor: editor)
                    .inspectorColumnWidth(min: 320, ideal: 390, max: 430)
                    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { inspectorWidth = $0 }
                    .simultaneousGesture(dismissInspector)
            }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
            let previous = layout
            layout = TabletLayout(width: width)
            if previous.width == 0 || model.columns == previous.initial.visibility {
                model.columns = layout.initial.visibility
            }
        }
        .onChange(of: model.collectionChoice) {
            guard layout.width > 0 else { return }
            guard stage == .editor || (layout.initial == .notes && stage == .library) else { return }
            model.chooseLayout(.notes, compact: false)
        }
    }

    private var dismissInspector: some Gesture {
        DragGesture(minimumDistance: 20).onEnded { value in
            let gesture = PanelGesture(start: value.startLocation.x, width: inspectorWidth,
                                       rtl: direction == .rightToLeft)
            if gesture.closesInspector(horizontal: value.translation.width, vertical: value.translation.height) {
                model.editor?.inspector = false
            }
        }
    }

    private var inspector: Binding<Bool> {
        Binding(get: { model.editor?.inspector == true }, set: { model.editor?.inspector = $0 })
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
