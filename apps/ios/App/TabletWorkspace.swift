import SwiftUI

struct TabletWorkspace<Detail: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @State private var inspectorWidth: CGFloat = 0
    @State private var prior: TabletLayout.Stage?
    @State private var layout = TabletLayout(width: 0)
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        @Bindable var workspace = model
        NavigationSplitView(columnVisibility: $workspace.columns) {
            Sidebar(inSplitView: true)
                .navigationSplitViewColumnWidth(min: 238, ideal: 260, max: 320)
        } content: {
            NoteList(tablet: true)
                .navigationSplitViewColumnWidth(min: 300, ideal: 340, max: 450)
        } detail: {
            NavigationStack { detail() }
        }
        .navigationSplitViewStyle(.balanced)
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
            if let prior {
                model.columns = layout.inspecting(from: prior).visibility
            } else if previous.width == 0 || model.columns == previous.initial.visibility {
                model.columns = layout.initial.visibility
            }
        }
        .onChange(of: model.scope) {
            guard layout.width > 0, layout.initial == .notes, model.columns == .all else { return }
            withAnimation { model.columns = .doubleColumn }
        }
        .onChange(of: model.editor?.inspector == true, initial: true) { _, shown in
            if shown {
                let current = TabletLayout.Stage(model.columns)
                prior = current
                apply(layout.inspecting(from: current).visibility)
            } else if let previous = prior {
                apply(previous.visibility)
                prior = nil
            }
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

    private func apply(_ columns: NavigationSplitViewVisibility) {
        guard model.columns != columns else { return }
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) { model.columns = columns }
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
