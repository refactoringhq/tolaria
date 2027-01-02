import SwiftUI

private let libraryActionSize: CGFloat = 54

private struct KeyboardClearance: GeometryEffect {
    var inset: CGFloat
    let destination: CGFloat

    var animatableData: CGFloat {
        get { inset }
        set { inset = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        let lift = TabletKeyboardSpace.libraryLift(at: inset, toward: destination, barHeight: size.height)
        return ProjectionTransform(CGAffineTransform(translationX: 0, y: -lift))
    }
}

struct CompactLibraryActions: ToolbarContent {
    let model: Workspace

    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            Button(tr("noteList.mobileSearchPlaceholder"), phosphor: "magnifying-glass") {
                model.presented = .search
            }
            .accessibilityIdentifier("library.search")
            Button(tr("command.note.newNote"), phosphor: "note-pencil") { model.create() }
                .accessibilityIdentifier("library.compose")
                .motionProbe(.compose)
        }
    }
}

struct LibraryBar: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.editorKeyboardInset) private var keyboardInset
    @Environment(\.dynamicTypeSize) private var textSize
    @FocusState private var focused: Bool
    @State private var suppressTap = false
    @Binding var filtering: Bool
    @Binding var query: String
    let selection: SelectionBar?
    var startup: StartupSession?
    var tablet = false
    var beginSearch: (() -> Void)?

    private var composeSize: CGFloat { tablet ? 48 : libraryActionSize }
    private var phone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    private var bottomSpacing: CGFloat {
        // The enclosing safeAreaInset already clears the home indicator.
        phone && !filtering && selection == nil && keyboardInset == 0 ? 0 : 8
    }

    var body: some View {
        HStack(spacing: tablet ? 10 : 12) {
            if let selection {
                VStack(spacing: 6) {
                    selection.move
                    HStack(spacing: tablet ? 10 : 12) { selection }
                }
            } else if filtering {
                filter
            } else {
                search
                if tablet || !model.browsingTrash { compose }
            }
        }
        .padding(.horizontal, tablet ? 15 : 18)
        .padding(.top, 8)
        .padding(.bottom, bottomSpacing)
        .opacity(model.presented == .search ? 0 : 1)
        .allowsHitTesting(model.presented != .search)
        .background {
            let surface = Color(uiColor: .systemBackground)
            Group {
                if textSize.isAccessibilitySize {
                    surface
                } else {
                    LinearGradient(colors: [.clear, surface.opacity(0.94)], startPoint: .top, endPoint: .bottom)
                }
            }
            .ignoresSafeArea(edges: .bottom)
            .allowsHitTesting(false)
        }
        .animation(reduced ? nil : .snappy(duration: 0.24), value: filtering)
        .modifier(KeyboardClearance(inset: keyboardInset, destination: keyboardInset))
    }

    private var search: some View {
        Button {
            if let beginSearch { return beginSearch() }
            if let startup {
                if model.startup === startup {
                    startup.preview.enqueue(.search)
                } else if model.startup == nil, model.startupFailure == nil {
                    model.presented = .search
                }
            } else {
                model.presented = .search
            }
        } label: {
            HStack(spacing: 9) {
                PhosphorMark("magnifying-glass")
                Text(tr(phone ? "mobile.native.quickFind" : "noteList.mobileSearchPlaceholder")).lineLimit(1)
            }
            .foregroundStyle(.libraryDetail)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: tablet ? 48 : 52, alignment: .leading)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .librarySurface()
        .accessibilityIdentifier("library.search")
        .welcomeTarget(.find)
    }

    private var compose: some View {
        Button {
            if suppressTap {
                suppressTap = false
                return
            }
            if let startup {
                if model.startup === startup {
                    startup.preview.enqueue(.create)
                } else if model.startup == nil, model.startupFailure == nil {
                    model.create()
                }
            } else {
                model.create()
            }
        } label: {
            PhosphorMark("note-pencil", size: tablet ? 23 : 25)
                .foregroundStyle(.white)
                .frame(width: composeSize, height: composeSize)
                .contentShape(Circle())
                .motionProbe(.compose)
                .librarySurface(accent: true)
        }
        .buttonStyle(.plain)
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame in
            if startup == nil, frame.width > 0 { model.composeAnchor = frame }
        }
        .simultaneousGesture(
            LongPressGesture(minimumDuration: 0.35).onEnded { _ in
                guard startup == nil else { return }
                suppressTap = true
                model.createMenuOpen = true
            }
        )
        .sensoryFeedback(.impact(flexibility: .soft), trigger: model.createMenuOpen) { _, open in open }
        .accessibilityAction(named: tr("mobile.native.createMenu")) {
            guard startup == nil else { return }
            model.createMenuOpen = true
        }
        .accessibilityLabel(tr("command.note.newNote"))
        .accessibilityIdentifier("library.compose")
        .welcomeTarget(.capture)
        .keyboardShortcut(startup == nil ? nil : KeyboardShortcut("n"))
    }

    @ViewBuilder private var filter: some View {
        HStack(spacing: 8) {
            PhosphorMark(beginSearch == nil ? "funnel" : "magnifying-glass")
                .foregroundStyle(.libraryDetail).allowsHitTesting(false)
            TextField(tr(beginSearch == nil ? "mobile.native.filter" : "mobile.native.searchTrash"), text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.done)
                .focused($focused)
                .onAppear { focused = true }
                .accessibilityIdentifier("library.filterField")
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 52)
        .background {
            // Let TextField handle insertion and selection. Its surrounding
            // padding should also bring back the keyboard after Return.
            Color.clear.contentShape(Capsule())
                .onTapGesture { focused = true }
                .accessibilityHidden(true)
        }
        .librarySurface()
        SearchCancelButton {
            query = ""
            filtering = false
        }
        .accessibilityIdentifier("library.clearFilter")
    }
}

/// Keep the field usable in narrow columns, even at accessibility text sizes.
struct SearchCancelButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            PhosphorMark("x", size: 20)
                .frame(width: 52, height: 52)
                .contentShape(Circle())
        }
        .accessibilityLabel(tr("common.cancel"))
        .buttonStyle(.plain)
        .librarySurface()
    }
}

/// The move command sits above the other actions so their hit areas stay put.
struct SelectionBar: View {
    @Environment(Workspace.self) private var model
    @Binding var moving: SelectionMove?
    let request: ListAdmission?
    let restoring: Bool
    let finish: @MainActor () -> Void
    let apply: (VaultBulkAction) -> Void
    let confirmation: NoteDeletionDialog
    let delete: () -> Void

    @ViewBuilder var move: some View {
        if let request { SelectionMoveButton(request: request, moving: $moving) }
    }

    var body: some View {
        HStack(spacing: 0) {
            if model.scope == .inbox {
                control(.organize, title: "noteList.bulk.organize") { apply(.organize) }
                Divider().frame(height: 22)
            }
            SelectionFavoriteButton(request: request, finish: finish)
            Divider().frame(height: 22)
            if restoring {
                control(.restore, title: "noteList.bulk.unarchive") { apply(.restore) }
            } else {
                control(.archive, title: "noteList.bulk.archive") { apply(.archive) }
            }
        }
        .disabled(request == nil || !model.canOrganizeSelection)
        .librarySurface()

        Button(role: .destructive, action: delete) {
            PhosphorMark(SwipeChoice.delete.symbol, size: 23)
                .frame(width: libraryActionSize, height: libraryActionSize)
                .contentShape(Circle())
        }
        .buttonStyle(.borderless)
        .tint(.red)
        .librarySurface()
        .accessibilityLabel(tr("mobile.native.moveToTrash"))
        .disabled(request == nil || !model.canOrganizeSelection)
        .modifier(confirmation)
    }

    private func control(_ choice: SwipeChoice, title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            PhosphorMark(choice.symbol, size: 23)
                .frame(maxWidth: .infinity, minHeight: libraryActionSize)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(tr(title))
    }
}

extension View {
    @ViewBuilder func librarySurface(accent: Bool = false) -> some View {
        if #available(iOS 26, *) {
            glassEffect(accent ? .regular.tint(.accentColor).interactive() : .regular.interactive(), in: .capsule)
        } else if accent {
            background {
                Capsule()
                    .fill(Color.accentColor)
                    .overlay { Capsule().strokeBorder(.quaternary, lineWidth: 0.5) }
                    .shadow(color: .black.opacity(0.11), radius: 8, y: 4)
            }
        } else {
            background(Color(uiColor: .secondarySystemBackground), in: Capsule())
        }
    }
}
