import SwiftUI

extension EnvironmentValues {
    @Entry var tabletSidebarWidth: CGFloat?
    @Entry var tabletSidebarExposed = false
    @Entry var tabletEditorWidth: CGFloat?
    @Entry var tabletListVisible = true
    @Entry var tabletListMoving = false
    @Entry var editorKeyboardInset: CGFloat = 0
    @Entry var tabletColumnSpace = TabletColumnSpace.full
}

/// Use the same height for both columns, including while the keyboard rotates.
enum TabletColumnSpace {
    case full, inlineTitle, toolbar

    static func layout(height: CGFloat, accessibility: Bool) -> Self {
        guard accessibility, height < 370 else { return .full }
        // Below 290 points the navigation bar, day heading and bottom controls can cover the first title.
        return height < 290 ? .toolbar : .inlineTitle
    }
}

struct TabletColumns<Detail: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var travel = TabletTravel()
    @State private var preferredListWidth: Double?
    @State private var resizing: TabletListResize?
    @State private var proposedListWidth: Double?
    @State private var rotation = TabletKeyboardRotation()
    @GestureState private var dragging = false
    let stage: TabletLayout.Stage
    let layout: TabletLayout
    let keyboardEdges: Edge.Set
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        GeometryReader { proxy in
            let space = keyboardSpace(proxy)
            let height = space.map { CGFloat(rotation.height(in: $0)) }
            let slide = TabletSlide(width: proxy.size.width, layout: layout, stage: travel.destination ?? stage,
                                    preferred: proposedListWidth ?? preferredListWidth)
            let rest = slide.position(stage)
            let current = travel.position ?? rest
            let visible = slide.leading(at: current)
            HStack(spacing: 0) {
                // The separator gives both navigation stacks a bottom edge
                // inside the keyboard safe area. Otherwise their toolbars
                // extend to the window edge while the lists resize.
                VStack(spacing: 0) {
                    leading(slide, current: current)
                        .environment(\.editorKeyboardInset, reduced ? 0 : rotation.openingInset(in: space))
                    Divider()
                }
                .frame(width: visible, alignment: .leading)
                .clipped()
                .overlay { if travel.position != nil { Color.clear.contentShape(Rectangle()) } }
                NavigationStack {
                    // Each native stack applies keyboard insets again inside its own hosting view.
                    detail()
                        .ignoresSafeArea(.keyboard, edges: keyboardEdges)
                        .environment(\.tabletEditorWidth, max(0, proxy.size.width - slide.leading(at: rest)))
                        .toolbar {
                            ToolbarItem(placement: .topBarLeading) {
                                toggle(stage == .editor ? .notes : .editor, id: "tablet.toggleList")
                            }
                        }
                }
                .frame(width: max(0, proxy.size.width - visible))
                // Keep the editor stack just inside the column so its hosting
                // view cannot expand to the window edge between keyboard frames.
                .padding(.bottom, space == nil ? 0 : 1)
            }
            .environment(\.tabletColumnSpace, .layout(height: height ?? proxy.size.height,
                                                     accessibility: layout.accessibilityText))
            .frame(maxHeight: height)
            .onChange(of: space) { old, next in rotation.update(from: old, to: next) }
            .task(id: rotation.reserved) {
                // Undocking or disconnecting during rotation can cancel the
                // incoming frame. Never leave a permanent gap in that case.
                guard rotation.reserved != nil else { return }
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
                rotation = TabletKeyboardRotation()
            }
            .overlay(alignment: .leading) {
                if model.editor?.inspector != true || canResize(slide) {
                    divider(slide)
                        .offset(x: signed(max(0, visible - 11)))
                }
            }
            .onChange(of: proxy.size.width) { cancelDrag() }
            .onChange(of: layout.accessibilityText) { cancelDrag() }
            .onChange(of: model.layoutRequest) { cancelDrag() }
            .onChange(of: model.editor?.inspector == true) { cancelDrag() }
            .onChange(of: dragging) {
                if !dragging, travel.tracking { settle(stage, on: resizing?.slide ?? slide) }
                if !dragging { cancelResize() }
            }
        }
    }

    private func keyboardSpace(_ proxy: GeometryProxy) -> TabletKeyboardSpace? {
        guard keyboardEdges.isEmpty, model.editor?.focused == true else { return nil }
        let insets = proxy.safeAreaInsets
        return TabletKeyboardSpace(width: proxy.size.width, height: proxy.size.height,
                                   top: insets.top, bottom: insets.bottom)
    }

    private func leading(_ slide: TabletSlide, current: CGFloat) -> some View {
        let sidebarVisible = stage == .library
        let listVisible = stage == .notes || (sidebarVisible && slide.canFitBoth)
        return HStack(spacing: 0) {
            NavigationStack {
                Sidebar(inSplitView: true)
                    .environment(\.tabletSidebarWidth, slide.sidebar)
                    .modifier(PaneExposure(position: current, after: slide.list))
                    .ignoresSafeArea(.keyboard, edges: keyboardEdges)
                    .modifier(SidebarExposure(exposure: current - slide.list))
            }
            .frame(width: slide.sidebar)
            .overlay(alignment: .trailing) { Divider().ignoresSafeArea() }
            .accessibilityHidden(!sidebarVisible)
            .allowsHitTesting(sidebarVisible)
            NavigationStack {
                LibraryPane(tablet: true)
                    .modifier(PaneExposure(position: current, before: slide.canFitBoth ? .infinity : slide.extent))
                    .ignoresSafeArea(.keyboard, edges: keyboardEdges)
                    .environment(\.tabletListVisible, listVisible)
                    .environment(\.tabletListMoving, travel.position != nil)
                    .toolbar {
                        if !sidebarVisible {
                            ToolbarItem(placement: .topBarLeading) {
                                toggle(.library, id: "tablet.toggleSidebar")
                            }
                        }
                    }
            }
            .frame(width: slide.list)
            // Reveal the sidebar underneath the list. Keeping the sidebar at its
            // final origin keeps the toolbar's accessibility targets on screen.
            .background(Color(uiColor: .systemBackground).ignoresSafeArea())
            .offset(x: signed(current - slide.extent))
            .accessibilityHidden(!listVisible)
            .allowsHitTesting(listVisible)
        }
        .frame(width: slide.extent)
    }

    private func signed(_ translation: CGFloat) -> CGFloat {
        direction == .rightToLeft ? -translation : translation
    }

    private func toggle(_ target: TabletLayout.Stage, id: String) -> some View {
        Button {
            model.chooseLayout(target, compact: false)
        } label: {
            PhosphorMark(id == "tablet.toggleList" ? "columns" : "sidebar-simple")
                .foregroundStyle(Color.primary)
                .toolbarHitArea()
        }
        .accessibilityLabel(tr(target.label))
        .accessibilityIdentifier(id)
    }

    private func divider(_ slide: TabletSlide) -> some View {
        ZStack {
            if stage != .editor || travel.position != nil {
                Rectangle().fill(Color(uiColor: .separator)).frame(width: 0.5).ignoresSafeArea()
            }
            Capsule()
                .fill(travel.position == nil ? Color.secondary.opacity(0.35) : Color.accentColor)
                .frame(width: 4, height: 36)
        }
        .frame(width: 22)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
        .gesture(pan(slide))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(tr(canResize(slide) ? "mobile.native.resizeList" : "menu.view"))
        .accessibilityValue(canResize(slide) ? widthLabel(slide) : tr(stage.label))
        .accessibilityIdentifier("tablet.divider")
        .accessibilityAdjustableAction { adjustment in
            if canResize(slide) {
                preferredListWidth = TabletListResize(slide: slide).width(at: adjustment == .increment ? 20 : -20)
            } else {
                settle(travel.adjust(on: slide, from: stage, increment: adjustment == .increment), on: slide)
            }
        }
    }

    private func widthLabel(_ slide: TabletSlide) -> String {
        tr("mobile.native.listWidth").replacingOccurrences(of: "{width}", with: Int(slide.list).formatted())
    }

    private func canResize(_ slide: TabletSlide) -> Bool {
        !layout.accessibilityText && (stage == .notes || (stage == .library && slide.canFitBoth))
    }

    private func cancelDrag() {
        cancelResize()
        travel.cancel()
    }

    private func cancelResize() {
        resizing = nil
        proposedListWidth = nil
    }

    private func moveDivider(_ translation: CGFloat, on slide: TabletSlide) {
        guard canResize(slide), resizing != nil || travel.position == nil else {
            travel.drag(on: slide, from: stage, translation: translation)
            return
        }
        let start = resizing ?? TabletListResize(slide: slide)
        resizing = start
        proposedListWidth = start.update(&travel, at: translation, from: stage, locked: model.editor?.inspector == true)
    }

    private func pan(_ slide: TabletSlide) -> some Gesture {
        DragGesture(minimumDistance: 8, coordinateSpace: .global)
            .updating($dragging) { _, value, _ in value = true }
            .onChanged { movement in
                let delta = movement.translation
                guard travel.tracking || abs(delta.width) > abs(delta.height) * 1.4 else { return }
                moveDivider(signed(delta.width), on: slide)
            }
            .onEnded { movement in
                let original = resizing?.slide ?? slide
                defer { cancelResize() }
                guard travel.tracking, let position = travel.position else {
                    if let proposedListWidth { preferredListWidth = proposedListWidth }
                    return
                }
                let current = proposedListWidth.map { original.resized(to: $0, from: stage) } ?? slide
                let target = current.settle(at: position, velocity: movement.velocity.width,
                                            rtl: direction == .rightToLeft)
                settle(target, on: original)
            }
    }

    private func settle(_ target: TabletLayout.Stage, on slide: TabletSlide) {
        let request = model.layoutRequest
        var next = travel
        let token = next.settle(on: slide, target: target)
        let snap = Animation.timingCurve(0.2, 0.76, 0.28, 1, duration: 0.22)
        withAnimation(reduced ? nil : snap, completionCriteria: .removed) {
            travel = next
        } completion: {
            if let result = travel.complete(token, ifCurrent: model.layoutRequest == request) {
                model.columns = result.visibility
            }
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

/// Expose the hide-sidebar button only while the sidebar is uncovered,
/// keeping it grouped inside the sidebar's single trailing toolbar item.
private struct SidebarExposure: ViewModifier, Animatable {
    var exposure: CGFloat

    var animatableData: CGFloat {
        get { exposure }
        set { exposure = newValue }
    }

    func body(content: Content) -> some View {
        content.environment(\.tabletSidebarExposed, exposure > 0)
    }
}

/// A clipped NavigationStack still exposes UIKit controls to accessibility.
/// Follow the divider through the animation so bars stay visible until the
/// last edge is covered. Keeping both stacks mounted preserves scroll positions.
private struct PaneExposure: ViewModifier, Animatable {
    var position: CGFloat
    var after: CGFloat = 0
    var before: CGFloat = .infinity

    var animatableData: CGFloat {
        get { position }
        set { position = newValue }
    }

    func body(content: Content) -> some View {
        content.background { PaneAccessibility(visible: position > after && position < before) }
    }
}

private struct PaneAccessibility: UIViewControllerRepresentable {
    let visible: Bool

    func makeUIViewController(context: Context) -> Anchor {
        Anchor()
    }

    func updateUIViewController(_ controller: Anchor, context: Context) {
        controller.setVisible(visible)
    }

    final class Anchor: UIViewController {
        private var visible = true

        override func didMove(toParent parent: UIViewController?) {
            super.didMove(toParent: parent)
            setVisible(visible)
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            setVisible(visible)
        }

        func setVisible(_ value: Bool) {
            visible = value
            guard let navigation = navigationController else { return }
            // UIKit and SwiftUI expose the bars and the rows independently.
            // Hiding the entire controller also prevents row visibility updates.
            navigation.topViewController?.viewIfLoaded?.accessibilityElementsHidden = !value
            navigation.navigationBar.alpha = value ? 1 : 0
        }
    }
}
