import SwiftUI

struct NoteSwipeRow: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var phase
    @Environment(\.horizontalSizeClass) private var sizeClass
    let note: Note
    let tablet: Bool
    let selecting: Bool
    let swipes: NoteSwipeState
    let canMoveFavorite: Bool
    let openNote: () -> Void
    let select: (() -> Void)?
    let perform: (SwipeChoice) -> Void
    @State private var width: CGFloat = 0
    @State private var drag: CGFloat?
    @State private var crossed = false
    @State private var performed = false
    @State private var releaseWidth: CGFloat?
    @State private var applied: SwipeChoice?
    @State private var previewing = false

    private var receipt: UUID? { swipes.receipt(for: note) }
    private var confirming: Bool { receipt != nil }
    private var open: Bool { swipes.revealed?.path == note.path }
    // Keep gestures consistent when the iPad window collapses to one column.
    private var tabletSwipes: Bool { UIDevice.current.userInterfaceIdiom == .pad }
    private var swipe: NoteSwipe { geometry(drag ?? 0) }
    private var leading: Bool { swipe.edge == .leading }
    private var armed: Bool { drag.map(swipe.armed) ?? false }
    private var interactive: Bool { !selecting && !confirming && !previewing }
    private var distance: CGFloat {
        guard !selecting else { return 0 }
        return confirming ? releaseWidth ?? width : swipe.reveal(drag ?? 0)
    }
    private var highlighted: Bool { tablet && !selecting && model.displayedEditor?.note.id == note.id }
    private var primary: SwipeChoice {
        // A pending write may already have flipped the flag during the confirmation animation.
        if confirming, let applied { return applied }
        return swipe.trailingAction(inbox: model.scope == .inbox, archived: model.pendingRows.state(of: note).archived)
    }
    private var organized: Bool { model.pendingRows.state(of: note).organized }
    private var favorite: SwipeChoice { model.pendingRows.state(of: note).favorite ? .unfavorite : .favorite }

    var body: some View {
        if model.replacingDraft?.editor.note.path == note.path {
            label.allowsHitTesting(false).accessibilityHidden(true)
        } else if tablet && sizeClass == .regular {
            swipeRow.popover(isPresented: $previewing) { preview(regular: true) }
        } else {
            // Present directly. Adapting a row popover into a resizable sheet
            // repeatedly invalidates UIKit's anchor layout on compact phones.
            swipeRow.sheet(isPresented: $previewing) {
                preview(regular: false)
                    .presentationDetents([.fraction(0.7), .large])
                    .presentationDragIndicator(.visible)
            }
        }
    }

    private func preview(regular: Bool) -> some View {
        NoteActionPreview(note: note, tablet: regular, canMoveFavorite: canMoveFavorite,
                          open: openNote, select: select) {
            perform(.delete)
        }
    }

    private var swipeRow: some View {
        content
            .overlay(alignment: leading ? .leading : .trailing) {
                if distance > 0 { actions }
            }
            .clipped()
            .background {
                NoteSwipePan(allowed: accepts, changed: move, ended: end)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { newWidth in
                width = newWidth
                reset()
            }
            .onChange(of: selecting) { reset() }
            .onChange(of: phase) { if phase != .active { reset() } }
            .onChange(of: receipt, initial: true) { _, value in
                if let value { expand(value) }
            }
            .onDisappear {
                reset()
                if let receipt { swipes.finish(receipt) }
            }
            // Keep the row and its loaded preview mounted while List takes over taps.
            .allowsHitTesting(!selecting && !confirming)
            .accessibilityHidden(confirming)
            .sensoryFeedback(.selection, trigger: crossed) { _, current in current }
            .sensoryFeedback(.impact(weight: .light), trigger: performed)
    }

    private var label: some View {
        NoteRow(note: note, tablet: tablet, display: model.displayedFields(for: note),
                draft: highlighted ? model.displayedEditor : nil)
            .padding(.horizontal, tablet ? 15 : 20)
            .padding(.vertical, tablet ? 11 : 10)
            .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: 13)
                    .fill(Color.accentColor.opacity(highlighted ? 0.11 : 0))
                    .padding(.horizontal, 7)
            }
            .motionProbe(selecting ? .selectedRow : .row)
    }

    private var content: some View {
        Button(action: tap) {
            label
                .offset(x: (direction == .rightToLeft) == leading ? -distance : distance)
                .contentShape(Rectangle())
        }
        .buttonStyle(NotePressStyle(selecting: selecting) {
            if interactive && drag == nil && swipes.revealed == nil { previewing = true }
        })
        .defersVaultChange(while: previewing)
        .sensoryFeedback(.selection, trigger: previewing) { _, shown in shown }
        .accessibilityRemoveTraits(selecting ? .isButton : [])
        .accessibilityAddTraits(highlighted ? .isSelected : [])
        .accessibilityIdentifier("note." + note.path)
        .accessibilityActions {
            if !selecting {
                Button(tr(primary.title)) { choose(primary) }
                Button(tr(favorite.title)) { choose(favorite) }
                if tabletSwipes {
                    Button(tr(organized ? "command.note.markUnorganized" : "command.note.markOrganized"),
                           action: toggleInbox)
                }
                if let select, model.canOrganizeSelection {
                    Button(tr("mobile.native.selectNote"), action: select)
                }
                Button(tr("editor.toolbar.moreActions")) { previewing = true }
                Button(tr(SwipeChoice.delete.title), role: .destructive) { choose(.delete) }
            }
        }
    }

    private var actions: some View {
        Group {
            if tabletSwipes {
                TabletNoteSwipeTray(primary: leading ? favorite : primary, organized: organized,
                                    single: armed || confirming, perform: choose, file: toggleInbox)
            } else {
                NoteSwipeTray(favorite: favorite, primary: primary, single: armed || confirming, perform: choose)
            }
        }
            .frame(width: armed || confirming ? distance : max(swipe.tray, distance))
            .frame(width: distance, alignment: leading ? .trailing : .leading)
            .clipped()
            .allowsHitTesting(open && drag == nil)
            .accessibilityHidden(!open || drag != nil)
    }

    private func toggleInbox() {
        guard interactive else { return }
        performed.toggle()
        settle { reset() }
        model.state.telemetry.capture(.swipe(.organize))
        model.flag(note, "_organized", enabled: !organized)
    }

    // An open tray owns its closing drag, even if it crosses back over the opposite edge.
    private func geometry(_ translation: CGFloat) -> NoteSwipe {
        let rtl = direction == .rightToLeft
        let edge = open ? swipes.revealed?.edge : nil
        let current = edge ?? NoteSwipe.edge(for: translation, rtl: rtl, tablet: tabletSwipes)
        return NoteSwipe(width: width, rtl: rtl, open: open, edge: current, tablet: tabletSwipes)
    }

    private func tap() {
        guard interactive && drag == nil else { return }
        if swipes.revealed != nil {
            settle { swipes.revealed = nil }
        } else {
            openNote()
        }
    }

    private func accepts(_ velocity: CGPoint) -> Bool {
        guard !confirming && phase == .active else { return false }
        // Even a drag toward the empty edge must cancel List's pending row tap.
        return abs(velocity.x) > abs(velocity.y) * 1.25
    }

    private func move(_ translation: CGFloat) {
        guard interactive else { return }
        if drag == nil && !open { swipes.revealed = nil }
        drag = translation
        if geometry(translation).armed(translation) { crossed = true }
    }

    private func end(_ translation: CGFloat, cancelled: Bool) {
        guard interactive && drag != nil else { return }
        let gesture = geometry(translation)
        let result = gesture.finish(translation, cancelled: cancelled)
        if result == .apply {
            choose(gesture.edge == .leading ? favorite : primary)
        } else {
            settle {
                drag = nil
                crossed = false
                swipes.revealed = result == .reveal ? (note.path, gesture.edge) : nil
            }
        }
    }

    private func choose(_ choice: SwipeChoice) {
        guard interactive else { return }
        performed.toggle()
        if choice == primary {
            applied = choice
            releaseWidth = distance
            reset()
            perform(choice)
        } else {
            settle {
                reset()
                perform(choice)
            }
        }
    }

    private func expand(_ identifier: UUID) {
        // Only the row expansion controls the hold. A list refresh or Undo animation
        // can finish at a different time from the moving edge of the confirmation.
        withAnimation(reduced ? nil : .easeOut(duration: 0.14), completionCriteria: .removed) {
            releaseWidth = nil
        } completion: {
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(150))
                swipes.finish(identifier)
            }
        }
    }

    private func reset() {
        drag = nil
        crossed = false
        if open { swipes.revealed = nil }
    }

    private func settle(_ changes: () -> Void) {
        withAnimation(reduced ? nil : .snappy(duration: 0.21, extraBounce: 0), changes)
    }
}

/// Leave a purely visual slot while the workspace submits the change immediately.
@MainActor @Observable
final class NoteSwipeState {
    var revealed: (path: String, edge: NoteSwipe.Edge)?
    private var receipts: [SwipeReceipt] = []

    func reset() {
        if revealed != nil { revealed = nil }
        if !receipts.isEmpty { receipts.removeAll() }
    }

    func receipt(for note: Note) -> UUID? {
        receipts.first { $0.note.path == note.path }?.id
    }

    func display(_ days: [NoteDay]) -> [NoteDay] {
        receipts.reversed().reduce(days) { $1.display(in: $0) }
    }

    func confirm(_ note: Note, in days: [NoteDay]) {
        guard let receipt = SwipeReceipt(note: note, days: days) else { return }
        receipts.append(receipt)
    }

    func finish(_ identifier: UUID) {
        receipts.removeAll { $0.id == identifier }
    }
}
