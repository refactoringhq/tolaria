import SwiftUI

extension EnvironmentValues {
    @Entry var tabletResizing = false
    @Entry var tabletListVisible = true
}

struct TabletColumns<Detail: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var offset: CGFloat?
    @GestureState private var dragging = false
    let stage: TabletLayout.Stage
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        GeometryReader { proxy in
            let slide = TabletSlide(width: proxy.size.width)
            let current = offset ?? slide.position(stage)
            let visible = slide.leading(at: current)
            HStack(spacing: 0) {
                leading(slide, current: current)
                    .frame(width: visible, alignment: .leading)
                    .clipped()
                NavigationStack {
                    detail()
                        .environment(\.tabletResizing, dragging)
                        .toolbar {
                            ToolbarItem(placement: .topBarLeading) {
                                toggle(stage == .editor ? .notes : .editor, id: "tablet.toggleList")
                            }
                        }
                }
                .frame(width: max(0, proxy.size.width - visible))
            }
            .overlay(alignment: .leading) {
                if model.editor?.inspector != true {
                    divider(slide)
                        .offset(x: signed(max(0, visible - 11)))
                }
            }
            .onChange(of: proxy.size.width) { offset = nil }
            .onChange(of: stage) { offset = nil }
            .onChange(of: dragging) {
                if !dragging, offset != nil { settle(stage) }
            }
        }
    }

    private func leading(_ slide: TabletSlide, current: CGFloat) -> some View {
        let sidebarVisible = stage == .library
        let listVisible = stage == .notes || (sidebarVisible && slide.canFitBoth)
        return HStack(spacing: 0) {
            NavigationStack {
                Sidebar(inSplitView: true)
                    .toolbar {
                        ToolbarItem(placement: .bottomBar) {
                            toggle(.notes, id: "tablet.hideSidebar")
                        }
                    }
            }
            .frame(width: slide.sidebar)
            .overlay(alignment: .trailing) { Divider().ignoresSafeArea() }
            .accessibilityHidden(!sidebarVisible)
            .allowsHitTesting(sidebarVisible && offset == nil)
            NavigationStack {
                NoteList(tablet: true)
                    .environment(\.tabletListVisible, listVisible)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) {
                            toggle(sidebarVisible ? .notes : .library, id: "tablet.toggleSidebar")
                        }
                    }
            }
            .frame(width: slide.list)
            .accessibilityHidden(!listVisible)
            .allowsHitTesting(listVisible && offset == nil)
        }
        .frame(width: slide.extent)
        .offset(x: signed(current - slide.extent))
    }

    private func signed(_ translation: CGFloat) -> CGFloat {
        direction == .rightToLeft ? -translation : translation
    }

    private func toggle(_ target: TabletLayout.Stage, id: String) -> some View {
        Button(tr(target.label), systemImage: target == .library ? "rectangle.split.3x1" : "sidebar.leading") {
            model.chooseLayout(target, compact: false)
        }
        .accessibilityIdentifier(id)
    }

    private func divider(_ slide: TabletSlide) -> some View {
        ZStack {
            if stage != .editor || offset != nil {
                Rectangle().fill(Color(uiColor: .separator)).frame(width: 0.5).ignoresSafeArea()
            }
            Capsule()
                .fill(offset == nil ? Color.secondary.opacity(0.35) : Color.accentColor)
                .frame(width: 4, height: 36)
        }
        .frame(width: 22)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
        .gesture(pan(slide))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(tr("menu.view"))
        .accessibilityValue(tr(stage.label))
        .accessibilityIdentifier("tablet.divider")
        .accessibilityAdjustableAction { adjustment in
            let delta: CGFloat = adjustment == .increment ? 300 : -300
            let end = slide.position(start: slide.position(stage), translation: delta, rtl: false)
            settle(slide.settle(at: end, velocity: 0, rtl: false))
        }
    }

    private func pan(_ slide: TabletSlide) -> some Gesture {
        DragGesture(minimumDistance: 8, coordinateSpace: .global)
            .updating($dragging) { _, value, _ in value = true }
            .onChanged { movement in
                let travel = movement.translation
                guard offset != nil || abs(travel.width) > abs(travel.height) * 1.4 else { return }
                offset = slide.position(start: slide.position(stage), translation: signed(travel.width), rtl: false)
            }
            .onEnded { movement in
                guard let offset else { return }
                settle(slide.settle(at: offset, velocity: movement.velocity.width, rtl: direction == .rightToLeft))
            }
    }

    private func settle(_ target: TabletLayout.Stage) {
        withAnimation(reduced ? nil : .smooth(duration: 0.22)) {
            model.columns = target.visibility
            offset = nil
        }
    }
}

private extension TabletLayout.Stage {
    var label: String {
        switch self {
        case .editor: "command.view.editorOnly"
        case .notes: "command.view.editorNoteList"
        case .library: "command.view.fullLayout"
        }
    }
}
