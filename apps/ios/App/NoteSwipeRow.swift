import SwiftUI

struct NoteSwipeRow: View {
    @Environment(Workspace.self) private var model
    @Environment(\.layoutDirection) private var direction
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var phase
    let note: Note
    let tablet: Bool
    let selecting: Bool
    let swipes: NoteSwipeState
    let openNote: () -> Void
    let select: () -> Void
    let perform: (SwipeChoice) -> Void
    @State private var width: CGFloat = 0
    @State private var drag: CGFloat?
    @State private var crossed = false
    @State private var performed = false
    @State private var releaseWidth: CGFloat?

    private var receipt: UUID? { swipes.receipt(for: note) }
    private var confirming: Bool { receipt != nil }
    private var open: Bool { swipes.revealed == note.path }
    private var swipe: NoteSwipe { NoteSwipe(width: width, rtl: direction == .rightToLeft, open: open) }
    private var armed: Bool { drag.map(swipe.armed) ?? false }
    private var interactive: Bool { !selecting && !confirming }
    private var distance: CGFloat {
        guard !selecting else { return 0 }
        return confirming ? releaseWidth ?? width : swipe.reveal(drag ?? 0)
    }
    private var highlighted: Bool { tablet && !selecting && model.displayedEditor?.note.id == note.id }
    private var primary: SwipeChoice {
        if model.scope == .inbox { return .organize }
        return model.pendingRows.state(of: note).archived ? .restore : .archive
    }
    private var favorite: SwipeChoice { model.pendingRows.state(of: note).favorite ? .unfavorite : .favorite }

    var body: some View {
        if model.replacingDraft?.editor.note.path == note.path {
            label.allowsHitTesting(false).accessibilityHidden(true)
        } else {
            swipeRow
        }
    }

    private var swipeRow: some View {
        content
            .overlay(alignment: .trailing) {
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
            .allowsHitTesting(interactive)
            .accessibilityHidden(confirming)
            .sensoryFeedback(.selection, trigger: crossed) { _, current in current }
            .sensoryFeedback(.impact(weight: .light), trigger: performed)
    }

    private var label: some View {
        NoteRow(note: note, tablet: tablet, display: model.displayedFields(for: note),
                draft: highlighted ? model.displayedEditor : nil)
            .padding(.horizontal, tablet ? 16 : 20)
            .padding(.vertical, 14)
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
                .offset(x: direction == .rightToLeft ? distance : -distance)
                .contentShape(Rectangle())
        }
        .buttonStyle(NotePressStyle(selecting: selecting) {
            if interactive && drag == nil && swipes.revealed == nil { select() }
        })
        .accessibilityRemoveTraits(selecting ? .isButton : [])
        .accessibilityAddTraits(highlighted ? .isSelected : [])
        .accessibilityIdentifier("note." + note.path)
        .accessibilityActions {
            if !selecting {
                Button(tr(primary.title)) { choose(primary) }
                Button(tr(favorite.title)) { choose(favorite) }
                Button(tr(SwipeChoice.delete.title), role: .destructive) { choose(.delete) }
            }
        }
    }

    private var actions: some View {
        NoteSwipeTray(favorite: favorite, primary: primary, single: armed || confirming, perform: choose)
            .frame(width: armed || confirming ? distance : max(swipe.tray, distance))
            .frame(width: distance, alignment: .leading)
            .clipped()
            .allowsHitTesting(open && drag == nil)
            .accessibilityHidden(!open || drag != nil)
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
        if swipe.armed(translation) { crossed = true }
    }

    private func end(_ translation: CGFloat, cancelled: Bool) {
        guard interactive && drag != nil else { return }
        let result = swipe.finish(translation, cancelled: cancelled)
        if result == .apply {
            choose(primary)
        } else {
            settle {
                drag = nil
                crossed = false
                swipes.revealed = result == .reveal ? note.path : nil
            }
        }
    }

    private func choose(_ choice: SwipeChoice) {
        guard interactive else { return }
        performed.toggle()
        if choice == primary {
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
    var revealed: String?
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
